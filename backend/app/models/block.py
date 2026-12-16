"""Block and BlockTransaction ORM models."""

from __future__ import annotations

import uuid
from datetime import datetime, timezone

from sqlalchemy import DateTime, ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


class Block(Base):
    __tablename__ = "blocks"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    block_index: Mapped[int] = mapped_column(Integer, unique=True, nullable=False, index=True)
    timestamp: Mapped[str] = mapped_column(String(40), nullable=False)
    previous_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    block_hash: Mapped[str] = mapped_column(String(64), nullable=False, unique=True, index=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=lambda: datetime.now(timezone.utc),
    )

    block_transactions = relationship(
        "BlockTransaction",
        back_populates="block",
        order_by="BlockTransaction.position",
        cascade="all, delete-orphan",
        lazy="joined",
    )


class BlockTransaction(Base):
    __tablename__ = "block_transactions"

    block_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("blocks.id"), primary_key=True
    )
    transaction_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("transactions.id"), primary_key=True, unique=True
    )
    position: Mapped[int] = mapped_column(Integer, nullable=False, default=0)

    block = relationship("Block", back_populates="block_transactions")
    transaction = relationship("Transaction", back_populates="block_link", lazy="joined")
