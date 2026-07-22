"""Persistence helpers for research sessions."""

from __future__ import annotations

import json
import uuid
from datetime import UTC, datetime

from sqlalchemy import or_
from sqlmodel import Session, col, func, select

from app.models import ResearchSession, User


def _session_title(query: str, max_len: int = 120) -> str:
    text = query.strip().replace("\n", " ")
    if len(text) <= max_len:
        return text
    return text[: max_len - 1] + "…"


def upsert_research_session(
    db: Session,
    *,
    owner_id: uuid.UUID,
    session_id: uuid.UUID,
    query: str,
    final_answer: str,
    citations: list[dict],
    turn_count: int,
    plan_findings: str = "",
    turns: list[dict] | None = None,
) -> ResearchSession:
    existing = db.get(ResearchSession, session_id)
    now = datetime.now(UTC)
    payload_turns = turns or [
        {
            "query": query,
            "final_answer": final_answer,
            "turn_count": turn_count,
            "num_citations": len(citations),
        }
    ]

    if existing is None:
        record = ResearchSession(
            id=session_id,
            owner_id=owner_id,
            title=_session_title(query),
            turns_json=json.dumps(payload_turns, ensure_ascii=False),
            final_answer=final_answer,
            citations_json=json.dumps(citations, ensure_ascii=False),
            turn_count=turn_count,
            plan_findings=plan_findings or None,
            created_at=now,
            updated_at=now,
        )
        db.add(record)
    else:
        if existing.owner_id != owner_id:
            raise PermissionError("Session belongs to another user")
        existing.turns_json = json.dumps(payload_turns, ensure_ascii=False)
        existing.final_answer = final_answer
        existing.citations_json = json.dumps(citations, ensure_ascii=False)
        existing.turn_count = turn_count
        existing.plan_findings = plan_findings or None
        existing.updated_at = now
        record = existing

    db.commit()
    db.refresh(record)
    return record


def list_research_sessions(
    db: Session,
    *,
    owner_id: uuid.UUID,
    is_superuser: bool,
    skip: int = 0,
    limit: int = 20,
    q: str | None = None,
) -> tuple[list[ResearchSession], int]:
    filters = []
    if not is_superuser:
        filters.append(ResearchSession.owner_id == owner_id)
    if q:
        pattern = f"%{q.strip()}%"
        filters.append(
            or_(
                ResearchSession.title.ilike(pattern),
                ResearchSession.final_answer.ilike(pattern),
            )
        )

    count_stmt = select(func.count()).select_from(ResearchSession)
    list_stmt = select(ResearchSession).order_by(col(ResearchSession.updated_at).desc())
    for clause in filters:
        count_stmt = count_stmt.where(clause)
        list_stmt = list_stmt.where(clause)

    count = db.exec(count_stmt).one()
    sessions = list(db.exec(list_stmt.offset(skip).limit(limit)).all())
    return sessions, count


def get_research_session(
    db: Session,
    *,
    session_id: uuid.UUID,
    owner_id: uuid.UUID,
    is_superuser: bool,
) -> ResearchSession | None:
    record = db.get(ResearchSession, session_id)
    if record is None:
        return None
    if not is_superuser and record.owner_id != owner_id:
        return None
    return record


def delete_research_session(
    db: Session,
    *,
    session_id: uuid.UUID,
    owner_id: uuid.UUID,
    is_superuser: bool,
) -> bool:
    record = get_research_session(
        db,
        session_id=session_id,
        owner_id=owner_id,
        is_superuser=is_superuser,
    )
    if record is None:
        return False
    db.delete(record)
    db.commit()
    return True


def update_research_session_title(
    db: Session,
    *,
    session_id: uuid.UUID,
    owner_id: uuid.UUID,
    is_superuser: bool,
    title: str,
) -> ResearchSession | None:
    record = get_research_session(
        db,
        session_id=session_id,
        owner_id=owner_id,
        is_superuser=is_superuser,
    )
    if record is None:
        return None
    record.title = title.strip()[:255]
    record.updated_at = datetime.now(UTC)
    db.add(record)
    db.commit()
    db.refresh(record)
    return record
