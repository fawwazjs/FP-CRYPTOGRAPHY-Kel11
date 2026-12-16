"""SHA-256 cryptographic hashing utilities for transactions and blocks."""

from __future__ import annotations

import hashlib
from decimal import Decimal
from typing import Any

from app.core.serialization import canonicalize_block, canonicalize_transaction


def sha256_hex(data: str | bytes) -> str:
    """Compute SHA-256 digest and return 64-character lowercase hexadecimal string."""
    raw = data.encode("utf-8") if isinstance(data, str) else data
    return hashlib.sha256(raw).hexdigest()


def compute_transaction_hash(
    *,
    sender: str,
    receiver: str,
    amount: int | float | str | Decimal,
    timestamp: str,
    nonce: int,
) -> tuple[str, str]:
    """Compute canonical JSON and SHA-256 hash of a transaction.

    Returns:
        (canonical_json, transaction_hash_hex)
    """
    canonical = canonicalize_transaction(
        sender=sender,
        receiver=receiver,
        amount=amount,
        timestamp=timestamp,
        nonce=nonce,
    )
    return canonical, sha256_hex(canonical)


def derive_transaction_id(transaction_hash: str) -> str:
    """Deterministically derive a readable transaction identifier from its SHA-256 hash."""
    return f"tx_{transaction_hash[:16]}"


def compute_block_hash(
    *,
    index: int,
    timestamp: str,
    transactions: list[dict[str, Any]],
    previous_hash: str,
) -> tuple[str, str]:
    """Compute canonical JSON and SHA-256 hash of a block.

    Returns:
        (canonical_block_json, block_hash_hex)
    """
    canonical = canonicalize_block(
        index=index,
        timestamp=timestamp,
        transactions=transactions,
        previous_hash=previous_hash,
    )
    return canonical, sha256_hex(canonical)
