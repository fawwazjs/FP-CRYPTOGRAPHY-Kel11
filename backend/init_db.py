"""Initialize SQLite database tables and seed Genesis Block + Alice, Bob, Charlie demo wallets."""

from __future__ import annotations

from app.database import Base, SessionLocal, engine
from app.services.blockchain_service import seed_initial_demo_data


def init_database() -> None:
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        seed_initial_demo_data(db)
        print("Database initialized: Genesis Block, Alice/Bob/Charlie wallets, and demo blocks ready.")
    finally:
        db.close()


if __name__ == "__main__":
    init_database()
