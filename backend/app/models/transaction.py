"""Transaction ORM model."""

from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import DateTime, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


class Transaction(Base):
    __tablename__ = "transactions"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    sender_wallet_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("wallets.id"), nullable=False, index=True
    )
    receiver_wallet_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("wallets.id"), nullable=False, index=True
    )
    amount: Mapped[str] = mapped_column(String(40), nullable=False)
    timestamp: Mapped[str] = mapped_column(String(40), nullable=False)
    nonce: Mapped[int] = mapped_column(Integer, nullable=False)
    canonical_data: Mapped[str] = mapped_column(Text, nullable=False)
    transaction_hash: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    signature: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="PENDING", index=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=lambda: datetime.now(timezone.utc),
    )

    sender_wallet = relationship("Wallet", foreign_keys=[sender_wallet_id], lazy="joined")
    receiver_wallet = relationship("Wallet", foreign_keys=[receiver_wallet_id], lazy="joined")
    block_link = relationship("BlockTransaction", back_populates="transaction", uselist=False, lazy="joined")
