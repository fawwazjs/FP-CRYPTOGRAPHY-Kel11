"""Core blockchain data structures and full cryptographic chain validation engine.

This module is completely independent of the database and HTTP layer so that
both the live ledger and the isolated Attack Simulation Playground execute the
exact same SHA-256 recalculation and ECDSA verification routines.
"""

from __future__ import annotations

import re
from datetime import datetime, timezone
from typing import Any

from app.core.ecc import load_public_key_pem
from app.core.ecdsa import verify_canonical_signature
from app.core.hashing import compute_block_hash, compute_transaction_hash


GENESIS_PREVIOUS_HASH = "0" * 64
HEX_64_RE = re.compile(r"^[0-9a-f]{64}$")


def utc_now_iso() -> str:
    """Return canonical UTC ISO-8601 timestamp string."""
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def create_genesis_block_data(timestamp: str | None = None) -> dict[str, Any]:
    """Construct the Genesis Block (index 0) with deterministic SHA-256 hash."""
    ts = timestamp or utc_now_iso()
    canonical, block_hash = compute_block_hash(
        index=0,
        timestamp=ts,
        transactions=[],
        previous_hash=GENESIS_PREVIOUS_HASH,
    )
    return {
        "index": 0,
        "timestamp": ts,
        "transactions": [],
        "previous_hash": GENESIS_PREVIOUS_HASH,
        "block_hash": block_hash,
        "canonical_data": canonical,
    }


def create_block_data(
    *,
    index: int,
    transactions: list[dict[str, Any]],
    previous_hash: str,
    timestamp: str | None = None,
) -> dict[str, Any]:
    """Construct a new block linked to previous_hash and compute its SHA-256 hash."""
    if index < 1:
        raise ValueError("Non-genesis block index must be >= 1.")
    if not transactions:
        raise ValueError("Cannot create a non-genesis block without valid transactions.")
    ts = timestamp or utc_now_iso()
    canonical, block_hash = compute_block_hash(
        index=index,
        timestamp=ts,
        transactions=transactions,
        previous_hash=previous_hash,
    )
    return {
        "index": index,
        "timestamp": ts,
        "transactions": transactions,
        "previous_hash": previous_hash,
        "block_hash": block_hash,
        "canonical_data": canonical,
    }


def validate_transaction_record(
    tx: dict[str, Any],
    sender_public_key_pem: str | None,
) -> dict[str, Any]:
    """Perform full cryptographic validation of a transaction record.

    1. Canonicalizes `(sender, receiver, amount, timestamp, nonce)`.
    2. Recomputes SHA-256 hash and checks it against `transaction_hash`.
    3. Cryptographically verifies ECDSA-SHA256 signature with sender's public key.
    """
    tx_id = str(tx.get("transaction_id", tx.get("id", "")))
    stored_hash = str(tx.get("transaction_hash", ""))
    signature = tx.get("signature")

    try:
        canonical_data, recalculated_hash = compute_transaction_hash(
            sender=str(tx["sender"]),
            receiver=str(tx["receiver"]),
            amount=tx["amount"],
            timestamp=str(tx["timestamp"]),
            nonce=int(tx["nonce"]),
        )
    except (KeyError, ValueError, TypeError) as exc:
        return {
            "transaction_id": tx_id,
            "valid": False,
            "hash_valid": False,
            "signature_valid": False,
            "stored_hash": stored_hash,
            "recalculated_hash": None,
            "canonical_data": None,
            "signature_r": None,
            "signature_s": None,
            "reason": f"INVALID: Malformed transaction structure ({exc}).",
        }

    hash_valid = recalculated_hash == stored_hash

    if not sender_public_key_pem:
        return {
            "transaction_id": tx_id,
            "valid": False,
            "hash_valid": hash_valid,
            "signature_valid": False,
            "stored_hash": stored_hash,
            "recalculated_hash": recalculated_hash,
            "canonical_data": canonical_data,
            "signature_r": None,
            "signature_s": None,
            "reason": "INVALID: Sender public key not found for signature verification.",
        }

    try:
        public_key = load_public_key_pem(sender_public_key_pem)
    except ValueError as exc:
        return {
            "transaction_id": tx_id,
            "valid": False,
            "hash_valid": hash_valid,
            "signature_valid": False,
            "stored_hash": stored_hash,
            "recalculated_hash": recalculated_hash,
            "canonical_data": canonical_data,
            "signature_r": None,
            "signature_s": None,
            "reason": f"INVALID: Corrupted sender public key ({exc}).",
        }

    sig_result = verify_canonical_signature(public_key, canonical_data, signature)

    reasons: list[str] = []
    if not hash_valid:
        reasons.append(
            f"SHA-256 hash mismatch (stored={stored_hash[:16]}..., recalculated={recalculated_hash[:16]}...)"
        )
    if not sig_result.valid:
        reasons.append(sig_result.reason)

    is_valid = hash_valid and sig_result.valid
    final_reason = (
        "VALID: Transaction hash and ECDSA-SHA256 signature verified."
        if is_valid
        else " | ".join(reasons)
    )

    return {
        "transaction_id": tx_id,
        "valid": is_valid,
        "hash_valid": hash_valid,
        "signature_valid": sig_result.valid,
        "stored_hash": stored_hash,
        "recalculated_hash": recalculated_hash,
        "canonical_data": canonical_data,
        "signature_r": sig_result.signature_r,
        "signature_s": sig_result.signature_s,
        "reason": final_reason,
    }


def validate_single_block(
    block: dict[str, Any],
    *,
    expected_index: int | None,
    expected_previous_hash: str | None,
    public_keys_by_address: dict[str, str],
) -> dict[str, Any]:
    """Validate one block across all 4 required checks:
    A. Block Hash Validation (recalculated SHA-256 vs stored block_hash)
    B. Previous Hash Validation (previous_hash vs prior block's stored block_hash)
    C. Transaction Signature Validation (ECDSA + hash on every tx in block)
    D. Block Structure Validation (schema, index sequence, hash format)
    """
    errors: list[str] = []

    # D. Block Structure Validation
    required_keys = {"index", "timestamp", "transactions", "previous_hash", "block_hash"}
    missing = required_keys - set(block.keys())
    structure_valid = True
    if missing:
        structure_valid = False
        errors.append(f"Missing required block fields: {sorted(missing)}")

    block_index = block.get("index")
    timestamp = block.get("timestamp")
    transactions = block.get("transactions")
    previous_hash = str(block.get("previous_hash", ""))
    stored_hash = str(block.get("block_hash", ""))

    if not isinstance(block_index, int) or block_index < 0:
        structure_valid = False
        errors.append("Block index must be a non-negative integer.")
    if expected_index is not None and block_index != expected_index:
        structure_valid = False
        errors.append(f"Expected block index {expected_index}, got {block_index}.")
    if not isinstance(timestamp, str) or not timestamp:
        structure_valid = False
        errors.append("Block timestamp must be a non-empty ISO-8601 string.")
    if not isinstance(transactions, list):
        structure_valid = False
        errors.append("Block transactions must be a list.")
        transactions = []
    if not HEX_64_RE.match(stored_hash):
        structure_valid = False
        errors.append("Stored block_hash is not a valid 64-character hex SHA-256 digest.")
    if not HEX_64_RE.match(previous_hash):
        structure_valid = False
        errors.append("Block previous_hash is not a valid 64-character hex SHA-256 digest.")

    # A. Block Hash Validation (recompute from actual block contents)
    recalculated_hash: str | None = None
    block_hash_valid = False
    try:
        _, recalculated_hash = compute_block_hash(
            index=int(block_index),
            timestamp=str(timestamp),
            transactions=transactions,
            previous_hash=previous_hash,
        )
        block_hash_valid = recalculated_hash == stored_hash
        if not block_hash_valid:
            errors.append(
                f"Block #{block_index} hash mismatch: stored={stored_hash[:16]}..., recalculated={recalculated_hash[:16]}..."
            )
    except (ValueError, TypeError, KeyError) as exc:
        errors.append(f"Failed to recalculate block hash: {exc}")

    # B. Previous Hash Validation
    previous_hash_valid = True
    if expected_previous_hash is not None:
        if previous_hash != expected_previous_hash:
            previous_hash_valid = False
            errors.append(
                f"Block #{block_index} previous_hash mismatch: expected={expected_previous_hash[:16]}..., found={previous_hash[:16]}..."
            )
    elif block_index == 0 and previous_hash != GENESIS_PREVIOUS_HASH:
        previous_hash_valid = False
        errors.append("Genesis block previous_hash must be 64 zeros.")

    # C. Transaction Signature Validation
    tx_results: list[dict[str, Any]] = []
    transactions_valid = True
    for tx in transactions:
        sender_addr = str(tx.get("sender", ""))
        pub_pem = public_keys_by_address.get(sender_addr)
        res = validate_transaction_record(tx, pub_pem)
        tx_results.append(res)
        if not res["valid"]:
            transactions_valid = False
            errors.append(
                f"Block #{block_index} transaction {res['transaction_id']}: {res['reason']}"
            )

    block_valid = structure_valid and block_hash_valid and previous_hash_valid and transactions_valid

    return {
        "index": block_index,
        "valid": block_valid,
        "status": "VALID" if block_valid else "INVALID",
        "checks": {
            "block_hash_valid": block_hash_valid,
            "previous_hash_valid": previous_hash_valid,
            "transactions_valid": transactions_valid,
            "structure_valid": structure_valid,
        },
        "stored_hash": stored_hash,
        "recalculated_hash": recalculated_hash,
        "previous_hash": previous_hash,
        "expected_previous_hash": expected_previous_hash,
        "transaction_validations": tx_results,
        "errors": errors,
    }


def validate_chain(
    blocks: list[dict[str, Any]],
    public_keys_by_address: dict[str, str],
) -> dict[str, Any]:
    """Run full cryptographic validation across the entire blockchain."""
    if not blocks:
        return {
            "valid": False,
            "status": "INVALID",
            "total_blocks": 0,
            "valid_blocks": 0,
            "invalid_blocks": 0,
            "block_results": [],
            "errors": ["Blockchain is empty (missing Genesis Block)."],
        }

    ordered = sorted(blocks, key=lambda b: b.get("index", -1))
    block_results: list[dict[str, Any]] = []
    all_errors: list[str] = []

    for pos, block in enumerate(ordered):
        expected_prev = (
            GENESIS_PREVIOUS_HASH
            if pos == 0
            else str(ordered[pos - 1].get("block_hash", ""))
        )
        result = validate_single_block(
            block,
            expected_index=pos,
            expected_previous_hash=expected_prev,
            public_keys_by_address=public_keys_by_address,
        )
        # Also detect downstream break if previous block's recalculated hash differs
        if pos > 0 and block_results[pos - 1]["recalculated_hash"]:
            prev_recalc = block_results[pos - 1]["recalculated_hash"]
            if block.get("previous_hash") != prev_recalc and result["checks"]["previous_hash_valid"]:
                result["checks"]["previous_hash_valid"] = False
                result["valid"] = False
                result["status"] = "INVALID"
                msg = (
                    f"Block #{block.get('index')} broken link: previous_hash does not match "
                    f"recalculated hash of Block #{pos - 1}."
                )
                result["errors"].append(msg)

        block_results.append(result)
        all_errors.extend(result["errors"])

    valid_count = sum(1 for r in block_results if r["valid"])
    invalid_count = len(block_results) - valid_count
    chain_valid = invalid_count == 0

    return {
        "valid": chain_valid,
        "status": "VALID" if chain_valid else "INVALID",
        "total_blocks": len(block_results),
        "valid_blocks": valid_count,
        "invalid_blocks": invalid_count,
        "block_results": block_results,
        "errors": all_errors,
    }
