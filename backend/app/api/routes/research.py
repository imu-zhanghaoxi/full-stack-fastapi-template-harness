"""Deep research API — sessions, streaming, and export."""

from __future__ import annotations

import asyncio
import json
import logging
import uuid
from urllib.parse import quote

import jwt
from fastapi import APIRouter, HTTPException, Query, WebSocket, WebSocketDisconnect, status
from fastapi.responses import Response
from jwt.exceptions import InvalidTokenError
from pydantic import BaseModel, ValidationError
from sqlmodel import Session

from app.api.deps import CurrentUser, SessionDep
from app.core import security
from app.core.config import settings
from app.core.db import engine
from app.models import (
    ResearchExportRequest,
    ResearchSession,
    ResearchSessionPublic,
    ResearchSessionUpdate,
    ResearchSessionsPublic,
    TokenPayload,
    User,
)
from app.research.core.loop import QueryParams, query_loop
from app.research.core.types import EventType, Message
from app.research.memory.extract import extract_memories
from app.research.memory.retrieval import find_relevant_memories, format_memories_for_prompt
from app.research.utils.docx_export import (
    DOCX_MEDIA_TYPE,
    markdown_to_docx_bytes,
    safe_docx_filename,
)
from app.research_session_store import (
    delete_research_session,
    get_research_session,
    list_research_sessions,
    update_research_session_title,
    upsert_research_session,
)
from app.services.research import research_service

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/research", tags=["research"])


class ResearchHealth(BaseModel):
    status: str
    model: str
    tools: list[str]
    hooks: list[str]
    memory_enabled: bool
    skills_enabled: bool


class ResearchConfig(BaseModel):
    memory_enabled: bool
    skills_enabled: bool
    skills_count: int


def _user_from_token(token: str) -> User:
    try:
        payload = jwt.decode(
            token, settings.SECRET_KEY, algorithms=[security.ALGORITHM]
        )
        token_data = TokenPayload(**payload)
    except InvalidTokenError, ValidationError:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Could not validate credentials",
        )
    with Session(engine) as session:
        user = session.get(User, token_data.sub)
        if not user:
            raise HTTPException(status_code=404, detail="User not found")
        if not user.is_active:
            raise HTTPException(status_code=400, detail="Inactive user")
        return user


def _session_to_public(record: ResearchSession) -> ResearchSessionPublic:
    return ResearchSessionPublic(
        id=record.id,
        owner_id=record.owner_id,
        title=record.title,
        final_answer=record.final_answer,
        turn_count=record.turn_count,
        plan_findings=record.plan_findings,
        citations=json.loads(record.citations_json or "[]"),
        turns=json.loads(record.turns_json or "[]"),
        created_at=record.created_at,
        updated_at=record.updated_at,
    )


async def _memory_content_for_query(query: str) -> str | None:
    runtime = research_service.runtime
    memory_store = research_service.memory_store
    if not runtime.get("memory_enabled") or memory_store is None:
        return None
    try:
        relevant = await find_relevant_memories(
            query,
            memory_store,
            max_memories=runtime["max_relevant_memories"],
        )
        return format_memories_for_prompt(relevant)
    except Exception as e:
        logger.warning("Memory retrieval failed: %s", e)
        return None


def _persist_session_turn(
    *,
    owner_id: uuid.UUID,
    session_id: str,
    query: str,
    final_answer: str,
    citations_list: list,
    turn_count: int,
    plan_findings: str,
    session_turns: list[dict],
) -> None:
    if not final_answer:
        return
    try:
        with Session(engine) as db:
            upsert_research_session(
                db,
                owner_id=owner_id,
                session_id=uuid.UUID(session_id),
                query=query,
                final_answer=final_answer,
                citations=citations_list,
                turn_count=turn_count,
                plan_findings=plan_findings,
                turns=session_turns,
            )
    except Exception as e:
        logger.warning("Failed to persist research session: %s", e)


@router.get("/health", response_model=ResearchHealth)
async def research_health(_current_user: CurrentUser) -> ResearchHealth:
    research_service.ensure_ready()
    assert research_service.model_config is not None
    assert research_service.tool_registry is not None
    assert research_service.hook_engine is not None
    runtime = research_service.runtime
    return ResearchHealth(
        status="ok",
        model=research_service.model_config.default_model,
        tools=[t.name for t in research_service.tool_registry.all_tools()],
        hooks=[h.name for h in research_service.hook_engine.stop_hooks],
        memory_enabled=bool(runtime.get("memory_enabled")),
        skills_enabled=bool(runtime.get("skills_enabled")),
    )


@router.get("/config", response_model=ResearchConfig)
async def research_config(_current_user: CurrentUser) -> ResearchConfig:
    research_service.ensure_ready()
    runtime = research_service.runtime
    return ResearchConfig(
        memory_enabled=bool(runtime.get("memory_enabled")),
        skills_enabled=bool(runtime.get("skills_enabled")),
        skills_count=int(runtime.get("skills_count", 0)),
    )


@router.get("/sessions", response_model=ResearchSessionsPublic)
def list_sessions(
    session: SessionDep,
    current_user: CurrentUser,
    skip: int = 0,
    limit: int = 20,
    q: str | None = None,
) -> ResearchSessionsPublic:
    records, count = list_research_sessions(
        session,
        owner_id=current_user.id,
        is_superuser=current_user.is_superuser,
        skip=skip,
        limit=limit,
        q=q,
    )
    return ResearchSessionsPublic(
        data=[_session_to_public(record) for record in records],
        count=count,
    )


@router.patch("/sessions/{session_id}", response_model=ResearchSessionPublic)
def update_session(
    session: SessionDep,
    current_user: CurrentUser,
    session_id: uuid.UUID,
    body: ResearchSessionUpdate,
) -> ResearchSessionPublic:
    record = update_research_session_title(
        session,
        session_id=session_id,
        owner_id=current_user.id,
        is_superuser=current_user.is_superuser,
        title=body.title,
    )
    if record is None:
        raise HTTPException(status_code=404, detail="Research session not found")
    return _session_to_public(record)


@router.get("/sessions/{session_id}", response_model=ResearchSessionPublic)
def read_session(
    session: SessionDep,
    current_user: CurrentUser,
    session_id: uuid.UUID,
) -> ResearchSessionPublic:
    record = get_research_session(
        session,
        session_id=session_id,
        owner_id=current_user.id,
        is_superuser=current_user.is_superuser,
    )
    if record is None:
        raise HTTPException(status_code=404, detail="Research session not found")
    return _session_to_public(record)


@router.delete("/sessions/{session_id}")
def remove_session(
    session: SessionDep,
    current_user: CurrentUser,
    session_id: uuid.UUID,
) -> dict[str, bool]:
    deleted = delete_research_session(
        session,
        session_id=session_id,
        owner_id=current_user.id,
        is_superuser=current_user.is_superuser,
    )
    if not deleted:
        raise HTTPException(status_code=404, detail="Research session not found")
    return {"ok": True}


@router.post(
    "/export/docx",
    response_class=Response,
    responses={
        200: {
            "content": {
                DOCX_MEDIA_TYPE: {
                    "schema": {"type": "string", "format": "binary"},
                }
            },
            "description": "DOCX file download",
        },
        501: {
            "description": "DOCX export not installed",
            "content": {
                "application/json": {
                    "schema": {"$ref": "#/components/schemas/HTTPValidationError"},
                }
            },
        },
    },
)
async def export_docx(
    body: ResearchExportRequest,
    _current_user: CurrentUser,
) -> Response:
    markdown = body.markdown.strip()
    if not markdown:
        raise HTTPException(status_code=400, detail="markdown is required")

    try:
        docx_bytes = markdown_to_docx_bytes(markdown)
    except ImportError:
        raise HTTPException(
            status_code=501,
            detail="DOCX export is not installed. Install with: uv sync --extra research-export",
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except RuntimeError as exc:
        raise HTTPException(status_code=500, detail=str(exc))

    filename = safe_docx_filename(body.title or "research-report")
    return Response(
        content=docx_bytes,
        media_type=DOCX_MEDIA_TYPE,
        headers={"Content-Disposition": f"attachment; filename*=UTF-8''{quote(filename)}"},
    )


@router.websocket("/ws")
async def research_websocket(
    websocket: WebSocket,
    token: str = Query(default=""),
) -> None:
    if not token:
        await websocket.close(code=4001, reason="Missing token")
        return

    try:
        user = _user_from_token(token)
    except HTTPException:
        await websocket.close(code=4001, reason="Invalid token")
        return

    research_service.ensure_ready()
    assert research_service.llm_client is not None
    assert research_service.tool_registry is not None
    assert research_service.hook_engine is not None
    assert research_service.rate_limiter is not None

    runtime = research_service.runtime
    await websocket.accept()
    logger.info("Research WebSocket connected for user %s", user.email)

    conversation_history: list[Message] = []
    session_turns: list[dict] = []
    session_id = str(uuid.uuid4())

    try:
        while True:
            raw = await websocket.receive_text()
            try:
                message = json.loads(raw)
            except json.JSONDecodeError:
                await websocket.send_json(
                    {"type": "error", "data": {"message": "Invalid JSON"}}
                )
                continue

            query = str(message.get("query", "")).strip()
            if not query:
                await websocket.send_json(
                    {"type": "error", "data": {"message": "Query is required"}}
                )
                continue

            if len(query) > runtime["max_query_length"]:
                await websocket.send_json(
                    {
                        "type": "error",
                        "data": {
                            "message": (
                                f"Query too long ({len(query)} chars). "
                                f"Maximum is {runtime['max_query_length']}."
                            ),
                        },
                    }
                )
                continue

            if message.get("new_chat"):
                conversation_history.clear()
                session_turns.clear()
                session_id = str(uuid.uuid4())

            memory_content = await _memory_content_for_query(query)
            system_prompt = research_service.context_builder.build_system_prompt(
                research_service.tool_registry.all_tools(),
                memory_content=memory_content,
            )
            params = QueryParams(
                query=query,
                system_prompt=system_prompt,
                tool_registry=research_service.tool_registry,
                llm_client=research_service.llm_client,
                history=list(conversation_history),
                max_turns=runtime["max_turns"],
                max_search=runtime["max_search"],
                max_fetch=runtime["max_fetch"],
                hook_engine=research_service.hook_engine,
                session_id=session_id,
                cache_dir=runtime["cache_dir"],
                compact_threshold_tokens=runtime["compact_threshold_tokens"],
                rate_limiter=research_service.rate_limiter,
            )

            final_answer = ""
            plan_findings = ""
            citations_list: list = []
            turn_count = 0
            gen = query_loop(params)
            sent_value: str | None = None

            try:
                while True:
                    event = await gen.asend(sent_value)
                    sent_value = None

                    if event.type == EventType.DONE:
                        event.data["session_id"] = session_id
                        final_answer = event.data.get("final_answer", "") or ""
                        plan_findings = event.data.get("plan_findings", "") or ""
                        citations_list = event.data.get("citations", []) or []
                        turn_count = int(event.data.get("turn_count", 0) or 0)

                    await websocket.send_json(event.to_dict())

                    if event.type == EventType.USER_QUESTION:
                        try:
                            raw_answer = await asyncio.wait_for(
                                websocket.receive_text(), timeout=120
                            )
                            answer_msg = json.loads(raw_answer)
                            sent_value = answer_msg.get("answer", "")
                        except asyncio.TimeoutError:
                            logger.warning("User question timed out")
                            sent_value = ""
                        except (WebSocketDisconnect, Exception) as e:
                            logger.warning("Error reading user answer: %s", e)
                            sent_value = ""
                            break

            except StopAsyncIteration:
                pass
            except Exception as e:
                logger.error("Query loop error: %s", e, exc_info=True)
                await websocket.send_json(
                    {"type": "error", "data": {"message": str(e)}}
                )
                continue

            if final_answer:
                session_turns.append(
                    {
                        "query": query,
                        "final_answer": final_answer,
                        "turn_count": turn_count,
                        "num_citations": len(citations_list),
                    }
                )
                _persist_session_turn(
                    owner_id=user.id,
                    session_id=session_id,
                    query=query,
                    final_answer=final_answer,
                    citations_list=citations_list,
                    turn_count=turn_count,
                    plan_findings=plan_findings,
                    session_turns=session_turns,
                )

            if runtime["memory_enabled"] and final_answer and research_service.memory_store:
                asyncio.create_task(
                    extract_memories(
                        query=query,
                        final_answer=final_answer,
                        plan_findings=plan_findings,
                        store=research_service.memory_store,
                    )
                )

            conversation_history.append(Message(role="user", content=query))
            if final_answer:
                conversation_history.append(
                    Message(role="assistant", content=final_answer)
                )

    except WebSocketDisconnect:
        logger.info("Research WebSocket disconnected for user %s", user.email)
    except Exception as e:
        logger.error("Research WebSocket error: %s", e, exc_info=True)
