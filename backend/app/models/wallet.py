"""Wallet ORM model storing public key details and AES-256-GCM encrypted private key."""

from __future__ import annotations

import uuid
from datetime import datetime, timezone

from sqlalchemy import Boolean, DateTime, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


class Wallet(Base):
    __tablename__ = "wallets"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    name: Mapped[str] = mapped_column(String(100), unique=True, nullable=False, index=True)
    address: Mapped[str] = mapped_column(String(64), unique=True, nullable=False, index=True)
    curve: Mapped[str] = mapped_column(String(32), nullable=False, default="SECP256R1")
    public_key_pem: Mapped[str] = mapped_column(Text, nullable=False)
    public_key_hex: Mapped[str] = mapped_column(Text, nullable=False)
    public_key_compressed_hex: Mapped[str] = mapped_column(String(128), nullable=False)
    public_key_x: Mapped[str] = mapped_column(String(80), nullable=False)
    public_key_y: Mapped[str] = mapped_column(String(80), nullable=False)
    encrypted_private_key: Mapped[str] = mapped_column(Text, nullable=False)
    uses_custom_passphrase: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    nonce_counter: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=lambda: datetime.now(timezone.utc),
    )
