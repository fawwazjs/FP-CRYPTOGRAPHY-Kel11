"""AttackLog ORM model storing attack simulation experiments and detection outcomes."""

from __future__ import annotations

import uuid
from datetime import datetime, timezone

from sqlalchemy import Boolean, DateTime, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


class AttackLog(Base):
    __tablename__ = "attack_logs"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    attack_type: Mapped[str] = mapped_column(String(50), nullable=False, index=True)
    attack_name: Mapped[str] = mapped_column(String(120), nullable=False)
    target_type: Mapped[str] = mapped_column(String(32), nullable=False)
    target_id: Mapped[str] = mapped_column(String(64), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    original_data: Mapped[str] = mapped_column(Text, nullable=False)
    modified_data: Mapped[str] = mapped_column(Text, nullable=False)
    original_hash: Mapped[str | None] = mapped_column(String(64), nullable=True)
    recalculated_hash: Mapped[str | None] = mapped_column(String(64), nullable=True)
    signature_status: Mapped[str] = mapped_column(String(20), nullable=False)
    block_status: Mapped[str] = mapped_column(String(20), nullable=False)
    blockchain_status: Mapped[str] = mapped_column(String(20), nullable=False)
    expected_detection: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    detected: Mapped[bool] = mapped_column(Boolean, nullable=False)
    result: Mapped[str] = mapped_column(Text, nullable=False)
    timestamp: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=lambda: datetime.now(timezone.utc),
    )
