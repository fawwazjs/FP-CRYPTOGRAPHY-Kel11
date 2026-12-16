"""Pydantic schemas for Wallet Management (private keys are never exposed)."""

from __future__ import annotations

from datetime import datetime
from typing import Any

from pydantic import BaseModel, Field


class WalletCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=100, description="Unique wallet display name")
    passphrase: str | None = Field(
        default=None,
        min_length=4,
        max_length=128,
        description="Optional custom passphrase used to derive AES-256-GCM encryption key via PBKDF2",
    )


class WalletResponse(BaseModel):
    id: str
    name: str
    address: str
    curve: str
    public_key_pem: str
    public_key_hex: str
    public_key_compressed_hex: str
    public_key_x: str
    public_key_y: str
    uses_custom_passphrase: bool
    private_key_storage: str = "Encrypted at rest (PBKDF2-HMAC-SHA256 + AES-256-GCM) — never exposed"
    nonce_counter: int
    created_at: datetime


class PublicKeyResponse(BaseModel):
    wallet_id: str
    name: str
    address: str
    curve: str
    public_key_pem: str
    public_key_hex: str
    public_key_compressed_hex: str
    public_key_x: str
    public_key_y: str
    curve_parameters: dict[str, Any]
