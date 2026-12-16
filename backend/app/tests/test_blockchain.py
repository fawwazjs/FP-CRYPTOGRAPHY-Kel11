"""Unit tests for Blockchain Core engine and full chain validation."""

import copy

import pytest

from app.core.blockchain import (
    GENESIS_PREVIOUS_HASH,
    create_block_data,
    create_genesis_block_data,
    validate_chain,
    validate_transaction_record,
)
from app.core.ecc import generate_ecc_keypair
from app.core.ecdsa import sign_canonical_data
from app.core.hashing import compute_transaction_hash, derive_transaction_id


def _make_signed_tx(sender_kp, receiver_kp, amount, nonce, timestamp="2026-12-16T06:00:00Z"):
    canonical, tx_hash = compute_transaction_hash(
        sender=sender_kp.wallet_address,
        receiver=receiver_kp.wallet_address,
        amount=amount,
        timestamp=timestamp,
        nonce=nonce,
    )
    sig = sign_canonical_data(sender_kp.private_key, canonical)
    return {
        "transaction_id": derive_transaction_id(tx_hash),
        "sender": sender_kp.wallet_address,
        "receiver": receiver_kp.wallet_address,
        "amount": str(amount),
        "timestamp": timestamp,
        "nonce": nonce,
        "transaction_hash": tx_hash,
        "signature": sig,
    }


def test_genesis_and_valid_chain():
    alice = generate_ecc_keypair()
    bob = generate_ecc_keypair()
    pub_map = {
        alice.wallet_address: alice.public_key_pem,
        bob.wallet_address: bob.public_key_pem,
    }

    genesis = create_genesis_block_data("2026-12-16T06:00:00Z")
    assert genesis["index"] == 0
    assert genesis["previous_hash"] == GENESIS_PREVIOUS_HASH

    tx1 = _make_signed_tx(alice, bob, 10, nonce=1, timestamp="2026-12-16T06:01:00Z")
    block1 = create_block_data(
        index=1,
        transactions=[tx1],
        previous_hash=genesis["block_hash"],
        timestamp="2026-12-16T06:02:00Z",
    )

    tx2 = _make_signed_tx(bob, alice, 5, nonce=1, timestamp="2026-12-16T06:03:00Z")
    block2 = create_block_data(
        index=2,
        transactions=[tx2],
        previous_hash=block1["block_hash"],
        timestamp="2026-12-16T06:04:00Z",
    )

    report = validate_chain([genesis, block1, block2], pub_map)
    assert report["valid"] is True
    assert report["status"] == "VALID"
    assert report["total_blocks"] == 3
    assert report["valid_blocks"] == 3
    assert report["errors"] == []


def test_block_tampering_detected():
    alice = generate_ecc_keypair()
    bob = generate_ecc_keypair()
    pub_map = {
        alice.wallet_address: alice.public_key_pem,
        bob.wallet_address: bob.public_key_pem,
    }

    genesis = create_genesis_block_data("2026-12-16T06:00:00Z")
    tx1 = _make_signed_tx(alice, bob, 10, nonce=1, timestamp="2026-12-16T06:01:00Z")
    block1 = create_block_data(
        index=1,
        transactions=[tx1],
        previous_hash=genesis["block_hash"],
        timestamp="2026-12-16T06:02:00Z",
    )

    tampered = copy.deepcopy(block1)
    tampered["transactions"][0]["amount"] = "100"

    report = validate_chain([genesis, tampered], pub_map)
    assert report["valid"] is False
    assert report["block_results"][1]["checks"]["block_hash_valid"] is False
    assert report["block_results"][1]["checks"]["transactions_valid"] is False
    assert report["block_results"][1]["stored_hash"] != report["block_results"][1]["recalculated_hash"]


def test_previous_hash_chain_manipulation_detected():
    alice = generate_ecc_keypair()
    bob = generate_ecc_keypair()
    pub_map = {
        alice.wallet_address: alice.public_key_pem,
        bob.wallet_address: bob.public_key_pem,
    }

    genesis = create_genesis_block_data("2026-12-16T06:00:00Z")
    tx1 = _make_signed_tx(alice, bob, 10, nonce=1, timestamp="2026-12-16T06:01:00Z")
    block1 = create_block_data(
        index=1,
        transactions=[tx1],
        previous_hash=genesis["block_hash"],
        timestamp="2026-12-16T06:02:00Z",
    )
    tx2 = _make_signed_tx(bob, alice, 3, nonce=1, timestamp="2026-12-16T06:03:00Z")
    block2 = create_block_data(
        index=2,
        transactions=[tx2],
        previous_hash=block1["block_hash"],
        timestamp="2026-12-16T06:04:00Z",
    )

    tampered_block2 = copy.deepcopy(block2)
    tampered_block2["previous_hash"] = "f" * 64

    report = validate_chain([genesis, block1, tampered_block2], pub_map)
    assert report["valid"] is False
    assert report["block_results"][2]["checks"]["previous_hash_valid"] is False
    assert report["block_results"][2]["checks"]["block_hash_valid"] is False


def test_invalid_transaction_rejected():
    alice = generate_ecc_keypair()
    bob = generate_ecc_keypair()
    tx = _make_signed_tx(alice, bob, 10, nonce=1)
    tx["amount"] = "999"
    res = validate_transaction_record(tx, alice.public_key_pem)
    assert res["valid"] is False
    assert res["hash_valid"] is False
    assert res["signature_valid"] is False

    with pytest.raises(ValueError):
        create_block_data(index=1, transactions=[], previous_hash=GENESIS_PREVIOUS_HASH)
