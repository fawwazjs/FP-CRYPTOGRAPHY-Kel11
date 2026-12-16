"""Pydantic schemas for Transactions, ECDSA signing, and cryptographic verification."""

from __future__ import annotations

from datetime import datetime
from decimal import Decimal
from typing import Any

from pydantic import BaseModel, Field, field_validator


class TransactionCreate(BaseModel):
    sender_wallet_id: str = Field(..., min_length=1)
    receiver_wallet_id: str = Field(..., min_length=1)
    amount: Decimal = Field(..., gt=0)
    auto_sign: bool = Field(default=False, description="Sign and verify immediately after creation")
    passphrase: str | None = Field(
        default=None, description="Required if auto_sign=True and sender wallet uses a custom passphrase"
    )

    @field_validator("amount")
    @classmethod
    def validate_amount(cls, v: Decimal) -> Decimal:
        if not v.is_finite() or v <= 0:
            raise ValueError("Amount must be a finite positive number.")
        return v


class TransactionSignRequest(BaseModel):
    passphrase: str | None = Field(
        default=None, description="Required if sender wallet uses a custom passphrase"
    )


class TransactionResponse(BaseModel):
    id: str
    sender_wallet_id: str
    sender_name: str
    sender_address: str
    sender_public_key_pem: str
    sender_public_key_hex: str
    receiver_wallet_id: str
    receiver_name: str
    receiver_address: str
    amount: str
    timestamp: str
    nonce: int
    original_data: dict[str, Any]
    canonical_data: str
    transaction_hash: str
    signature: str | None
    signature_r: str | None
    signature_s: str | None
    status: str
    block_index: int | None
    created_at: datetime


class TransactionVerificationResponse(BaseModel):
    transaction_id: str
    valid: bool
    status: str
    hash_valid: bool
    signature_valid: bool
    stored_hash: str
    recalculated_hash: str | None
    canonical_data: str | None
    sender_public_key_pem: str
    signature: str | None
    signature_r: str | None
    signature_s: str | None
    reason: str
