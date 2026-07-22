import uuid

from fastapi.testclient import TestClient
from sqlmodel import Session

from app.core.config import settings
from tests.utils.research import create_random_research_session
from tests.utils.user import authentication_token_from_email, create_random_user


def test_list_research_sessions_empty(
    client: TestClient, normal_user_token_headers: dict[str, str]
) -> None:
    response = client.get(
        f"{settings.API_V1_STR}/research/sessions",
        headers=normal_user_token_headers,
    )
    assert response.status_code == 200
    content = response.json()
    assert content["count"] == 0
    assert content["data"] == []


def test_research_session_user_isolation(
    client: TestClient, db: Session
) -> None:
    owner = create_random_user(db)
    other_user = create_random_user(db)
    record = create_random_research_session(
        db,
        owner_id=owner.id,
        query="Private research query",
    )

    owner_headers = authentication_token_from_email(
        client=client, email=owner.email, db=db
    )
    other_headers = authentication_token_from_email(
        client=client, email=other_user.email, db=db
    )

    response = client.get(
        f"{settings.API_V1_STR}/research/sessions/{record.id}",
        headers=other_headers,
    )
    assert response.status_code == 404

    response = client.get(
        f"{settings.API_V1_STR}/research/sessions/{record.id}",
        headers=owner_headers,
    )
    assert response.status_code == 200
    content = response.json()
    assert content["id"] == str(record.id)
    assert content["title"] == "Private research query"
    assert content["owner_id"] == str(owner.id)


def test_list_research_sessions_only_shows_own(
    client: TestClient, db: Session
) -> None:
    owner = create_random_user(db)
    other_user = create_random_user(db)
    create_random_research_session(db, owner_id=owner.id, query="Owner session")
    create_random_research_session(db, owner_id=other_user.id, query="Other session")

    owner_headers = authentication_token_from_email(
        client=client, email=owner.email, db=db
    )
    response = client.get(
        f"{settings.API_V1_STR}/research/sessions",
        headers=owner_headers,
    )
    assert response.status_code == 200
    content = response.json()
    assert content["count"] == 1
    assert content["data"][0]["title"] == "Owner session"


def test_delete_research_session_forbidden_for_other_user(
    client: TestClient, db: Session
) -> None:
    owner = create_random_user(db)
    other_user = create_random_user(db)
    record = create_random_research_session(db, owner_id=owner.id)

    other_headers = authentication_token_from_email(
        client=client, email=other_user.email, db=db
    )
    response = client.delete(
        f"{settings.API_V1_STR}/research/sessions/{record.id}",
        headers=other_headers,
    )
    assert response.status_code == 404


def test_superuser_can_read_any_research_session(
    client: TestClient, db: Session, superuser_token_headers: dict[str, str]
) -> None:
    owner = create_random_user(db)
    record = create_random_research_session(db, owner_id=owner.id, query="Superuser view")

    response = client.get(
        f"{settings.API_V1_STR}/research/sessions/{record.id}",
        headers=superuser_token_headers,
    )
    assert response.status_code == 200
    assert response.json()["title"] == "Superuser view"


def test_research_config_endpoint(
    client: TestClient, normal_user_token_headers: dict[str, str]
) -> None:
    response = client.get(
        f"{settings.API_V1_STR}/research/config",
        headers=normal_user_token_headers,
    )
    assert response.status_code == 200
    content = response.json()
    assert "memory_enabled" in content
    assert "skills_enabled" in content
    assert "skills_count" in content


def test_export_docx_requires_markdown(
    client: TestClient, normal_user_token_headers: dict[str, str]
) -> None:
    response = client.post(
        f"{settings.API_V1_STR}/research/export/docx",
        headers=normal_user_token_headers,
        json={"markdown": "   "},
    )
    assert response.status_code == 400


def test_export_docx_not_installed_returns_501(
    client: TestClient, normal_user_token_headers: dict[str, str]
) -> None:
    response = client.post(
        f"{settings.API_V1_STR}/research/export/docx",
        headers=normal_user_token_headers,
        json={"markdown": "# Hello\n\nWorld"},
    )
    assert response.status_code in (200, 501)


def test_update_research_session_title(
    client: TestClient, db: Session
) -> None:
    owner = create_random_user(db)
    record = create_random_research_session(
        db, owner_id=owner.id, query="Original title query"
    )
    headers = authentication_token_from_email(
        client=client, email=owner.email, db=db
    )

    response = client.patch(
        f"{settings.API_V1_STR}/research/sessions/{record.id}",
        headers=headers,
        json={"title": "Renamed session"},
    )
    assert response.status_code == 200
    assert response.json()["title"] == "Renamed session"


def test_search_research_sessions(
    client: TestClient, db: Session
) -> None:
    owner = create_random_user(db)
    create_random_research_session(
        db,
        owner_id=owner.id,
        query="Python asyncio patterns",
        final_answer="Asyncio is a library for async IO.",
    )
    create_random_research_session(
        db,
        owner_id=owner.id,
        query="Rust ownership",
        final_answer="Ownership is Rust's memory model.",
    )
    headers = authentication_token_from_email(
        client=client, email=owner.email, db=db
    )

    response = client.get(
        f"{settings.API_V1_STR}/research/sessions?q=asyncio",
        headers=headers,
    )
    assert response.status_code == 200
    content = response.json()
    assert content["count"] == 1
    assert "asyncio" in content["data"][0]["title"].lower()
