"""Canonical deterministic serialization for transactions and blocks.

Ensures that signing, hashing, and verification always operate on an identical,
byte-for-byte deterministic representation regardless of key insertion order
or floating-point formatting differences.
"""

from __future__ import annotations

import json
from decimal import Decimal, InvalidOperation
from typing import Any


def normalize_amount(amount: int | float | str | Decimal) -> str:
    """Normalize numeric transaction amount to a canonical decimal string.

    Examples:
        10 -> "10"
        10.0 -> "10"
        10.50 -> "10.5"
        0.000100 -> "0.0001"
    """
    try:
        dec = Decimal(str(amount))
    except (InvalidOperation, ValueError) as exc:
        raise ValueError(f"Invalid amount value: {amount!r}") from exc

    if not dec.is_finite():
        raise ValueError("Amount must be a finite number.")
    if dec <= 0:
        raise ValueError("Amount must be greater than zero.")

    # Quantize to max 8 decimal places, strip trailing zeros without scientific notation
    quantized = dec.quantize(Decimal("0.00000001"))
    normalized = quantized.normalize()
    text = format(normalized, "f")
    if "." in text:
        text = text.rstrip("0").rstrip(".")
    return text


def canonicalize_json(payload: dict[str, Any]) -> str:
    """Produce compact, sorted-key, UTF-8 deterministic JSON."""
    return json.dumps(payload, sort_keys=True, separators=(",", ":"), ensure_ascii=False)


def build_transaction_payload(
    *,
    sender: str,
    receiver: str,
    amount: int | float | str | Decimal,
    timestamp: str,
    nonce: int,
) -> dict[str, Any]:
    """Construct the canonical pre-signature transaction dictionary.

    Signature and transaction_hash are deliberately excluded so that the
    signed message covers only the immutable transaction intent.
    """
    if not sender or not receiver:
        raise ValueError("Sender and receiver must be non-empty.")
    if not isinstance(nonce, int) or nonce < 1:
        raise ValueError("Nonce must be a positive integer.")
    if not timestamp:
        raise ValueError("Timestamp must be non-empty.")

    return {
        "amount": normalize_amount(amount),
        "nonce": nonce,
        "receiver": receiver,
        "sender": sender,
        "timestamp": timestamp,
    }


def canonicalize_transaction(
    *,
    sender: str,
    receiver: str,
    amount: int | float | str | Decimal,
    timestamp: str,
    nonce: int,
) -> str:
    """Return canonical JSON string for a transaction prior to signing."""
    payload = build_transaction_payload(
        sender=sender,
        receiver=receiver,
        amount=amount,
        timestamp=timestamp,
        nonce=nonce,
    )
    return canonicalize_json(payload)


def build_block_transaction_entry(tx: dict[str, Any]) -> dict[str, Any]:
    """Canonical representation of a signed transaction embedded inside a block."""
    return {
        "amount": normalize_amount(tx["amount"]),
        "nonce": int(tx["nonce"]),
        "receiver": str(tx["receiver"]),
        "sender": str(tx["sender"]),
        "signature": str(tx["signature"]),
        "timestamp": str(tx["timestamp"]),
        "transaction_hash": str(tx["transaction_hash"]),
        "transaction_id": str(tx["transaction_id"]),
    }


def canonicalize_block(
    *,
    index: int,
    timestamp: str,
    transactions: list[dict[str, Any]],
    previous_hash: str,
) -> str:
    """Return canonical JSON string for a block prior to SHA-256 hashing.

    The block_hash field is excluded; all header fields and complete canonical
    transaction records are included so any modification alters the block hash.
    """
    canonical_txs = [build_block_transaction_entry(tx) for tx in transactions]
    payload = {
        "index": int(index),
        "previous_hash": str(previous_hash),
        "timestamp": str(timestamp),
        "transactions": canonical_txs,
    }
    return canonicalize_json(payload)
