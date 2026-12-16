"""Unit tests for ECDSA signing and verification."""

from app.core.ecc import generate_ecc_keypair
from app.core.ecdsa import (
    decode_der_signature_hex,
    sign_canonical_data,
    verify_canonical_signature,
)
from app.core.serialization import canonicalize_transaction


def test_ecdsa_sign_and_verify_valid():
    alice = generate_ecc_keypair()
    bob = generate_ecc_keypair()
    canonical = canonicalize_transaction(
        sender=alice.wallet_address,
        receiver=bob.wallet_address,
        amount=10,
        timestamp="2026-12-16T06:00:00Z",
        nonce=1,
    )
    sig_hex = sign_canonical_data(alice.private_key, canonical)
    r_hex, s_hex = decode_der_signature_hex(sig_hex)
    assert r_hex.startswith("0x") and s_hex.startswith("0x")

    result = verify_canonical_signature(alice.public_key, canonical, sig_hex)
    assert result.valid is True
    assert result.signature_r == r_hex
    assert result.signature_s == s_hex


def test_ecdsa_rejects_forged_signature():
    alice = generate_ecc_keypair()
    bob = generate_ecc_keypair()
    canonical = canonicalize_transaction(
        sender=alice.wallet_address,
        receiver=bob.wallet_address,
        amount=10,
        timestamp="2026-12-16T06:00:00Z",
        nonce=1,
    )
    sig_hex = sign_canonical_data(alice.private_key, canonical)
    # Flip last byte of signature
    tampered_sig = sig_hex[:-2] + ("00" if sig_hex[-2:] != "00" else "ff")
    result = verify_canonical_signature(alice.public_key, canonical, tampered_sig)
    assert result.valid is False

    # Completely malformed hex
    malformed = verify_canonical_signature(alice.public_key, canonical, "deadbeef")
    assert malformed.valid is False


def test_ecdsa_rejects_wrong_signer_impersonation():
    alice = generate_ecc_keypair()
    bob = generate_ecc_keypair()
    charlie = generate_ecc_keypair()

    canonical = canonicalize_transaction(
        sender=alice.wallet_address,
        receiver=bob.wallet_address,
        amount=25,
        timestamp="2026-12-16T06:05:00Z",
        nonce=1,
    )
    # Charlie signs a transaction claiming to be from Alice
    charlie_sig = sign_canonical_data(charlie.private_key, canonical)
    result = verify_canonical_signature(alice.public_key, canonical, charlie_sig)
    assert result.valid is False


def test_ecdsa_rejects_tampered_transaction_data():
    alice = generate_ecc_keypair()
    bob = generate_ecc_keypair()
    original = canonicalize_transaction(
        sender=alice.wallet_address,
        receiver=bob.wallet_address,
        amount=10,
        timestamp="2026-12-16T06:10:00Z",
        nonce=1,
    )
    sig_hex = sign_canonical_data(alice.private_key, original)

    modified = canonicalize_transaction(
        sender=alice.wallet_address,
        receiver=bob.wallet_address,
        amount=100,
        timestamp="2026-12-16T06:10:00Z",
        nonce=1,
    )
    result = verify_canonical_signature(alice.public_key, modified, sig_hex)
    assert result.valid is False
