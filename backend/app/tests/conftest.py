"""Pytest fixtures providing an isolated SQLite database and FastAPI TestClient."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.database import Base, get_db
from app.main import app
from app.services import attack_service
from app.services.blockchain_service import seed_initial_demo_data


@pytest.fixture()
def client():
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
        future=True,
    )
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine, future=True)
    Base.metadata.create_all(bind=engine)

    # Seed initial demo wallets & genesis/demo blocks
    db = TestingSessionLocal()
    try:
        seed_initial_demo_data(db)
    finally:
        db.close()

    def override_get_db():
        session = TestingSessionLocal()
        try:
            yield session
        finally:
            session.close()

    app.dependency_overrides[get_db] = override_get_db
    attack_service.sandbox.reset()

    with TestClient(app) as test_client:
        yield test_client

    app.dependency_overrides.clear()
    attack_service.sandbox.reset()
    Base.metadata.drop_all(bind=engine)
