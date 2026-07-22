import uuid

from sqlmodel import Session

from app.models import ResearchSession
from app.research_session_store import upsert_research_session


def create_random_research_session(
    db: Session,
    *,
    owner_id: uuid.UUID,
    query: str = "What is FastAPI?",
    final_answer: str = "FastAPI is a modern Python web framework.",
) -> ResearchSession:
    session_id = uuid.uuid4()
    return upsert_research_session(
        db,
        owner_id=owner_id,
        session_id=session_id,
        query=query,
        final_answer=final_answer,
        citations=[{"url": "https://example.com", "title": "Example"}],
        turn_count=1,
        plan_findings="",
        turns=[
            {
                "query": query,
                "final_answer": final_answer,
                "turn_count": 1,
                "num_citations": 1,
            }
        ],
    )
