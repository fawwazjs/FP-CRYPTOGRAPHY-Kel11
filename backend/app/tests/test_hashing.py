"""Unit tests for SHA-256 hashing and canonical serialization."""

import pytest

from app.core.hashing import compute_block_hash, compute_transaction_hash, sha256_hex
from app.core.serialization import normalize_amount


def test_sha256_determinism_and_avalanche():
    h1 = sha256_hex("hello blockchain")
    h2 = sha256_hex("hello blockchain")
    h3 = sha256_hex("hello blockchain!")
    assert h1 == h2
    assert len(h1) == 64
    assert h1 != h3


def test_canonical_amount_normalization():
    assert normalize_amount(10) == "10"
    assert normalize_amount(10.0) == "10"
    assert normalize_amount("10.0000") == "10"
    assert normalize_amount("10.50") == "10.5"
    with pytest.raises(ValueError):
        normalize_amount(0)
    with pytest.raises(ValueError):
        normalize_amount(-5)


def test_transaction_hash_consistency_across_formats():
    c1, h1 = compute_transaction_hash(
        sender="ecc1alice",
        receiver="ecc1bob",
        amount=10,
        timestamp="2026-12-16T06:00:00Z",
        nonce=1,
    )
    c2, h2 = compute_transaction_hash(
        sender="ecc1alice",
        receiver="ecc1bob",
        amount="10.00",
        timestamp="2026-12-16T06:00:00Z",
        nonce=1,
    )
    assert c1 == c2
    assert h1 == h2

    _, h3 = compute_transaction_hash(
        sender="ecc1alice",
        receiver="ecc1bob",
        amount=100,
        timestamp="2026-12-16T06:00:00Z",
        nonce=1,
    )
    assert h1 != h3


def test_block_hash_recalculation_consistency():
    tx = {
        "transaction_id": "tx_1234567890abcdef",
        "sender": "ecc1alice",
        "receiver": "ecc1bob",
        "amount": "10",
        "timestamp": "2026-12-16T06:00:00Z",
        "nonce": 1,
        "transaction_hash": "a" * 64,
        "signature": "3045" + "00" * 32,
    }
    _, b1 = compute_block_hash(
        index=1,
        timestamp="2026-12-16T06:01:00Z",
        transactions=[tx],
        previous_hash="0" * 64,
    )
    _, b2 = compute_block_hash(
        index=1,
        timestamp="2026-12-16T06:01:00Z",
        transactions=[dict(tx)],
        previous_hash="0" * 64,
    )
    assert b1 == b2

    tampered_tx = dict(tx, amount="100")
    _, b3 = compute_block_hash(
        index=1,
        timestamp="2026-12-16T06:01:00Z",
        transactions=[tampered_tx],
        previous_hash="0" * 64,
    )
    assert b1 != b3
