"""Unit tests for ECC key generation, public key serialization, and encrypted storage."""

import json
import pytest
from cryptography.hazmat.primitives.asymmetric import ec

from app.core.ecc import (
    CURVE_NAME,
    decrypt_private_key,
    encrypt_private_key,
    generate_ecc_keypair,
    get_curve_parameters,
    load_public_key_hex,
    load_public_key_pem,
)


def test_ecc_keypair_generation_and_curve():
    kp = generate_ecc_keypair()
    assert isinstance(kp.private_key, ec.EllipticCurvePrivateKey)
    assert isinstance(kp.private_key.curve, ec.SECP256R1)
    assert isinstance(kp.public_key, ec.EllipticCurvePublicKey)
    assert kp.wallet_address.startswith("ecc1")
    assert len(kp.wallet_address) == 44
    assert kp.public_key_x.startswith("0x") and len(kp.public_key_x) == 66
    assert kp.public_key_y.startswith("0x") and len(kp.public_key_y) == 66


def test_ecc_unique_keypairs_per_wallet():
    kp1 = generate_ecc_keypair()
    kp2 = generate_ecc_keypair()
    kp3 = generate_ecc_keypair()
    assert kp1.wallet_address != kp2.wallet_address != kp3.wallet_address
    assert kp1.public_key_hex != kp2.public_key_hex
    assert kp1.public_key_pem != kp3.public_key_pem


def test_ecc_public_key_serialization_roundtrip():
    kp = generate_ecc_keypair()
    loaded_pem = load_public_key_pem(kp.public_key_pem)
    loaded_hex = load_public_key_hex(kp.public_key_hex)
    loaded_comp = load_public_key_hex(kp.public_key_compressed_hex)

    orig_nums = kp.public_key.public_numbers()
    assert loaded_pem.public_numbers() == orig_nums
    assert loaded_hex.public_numbers() == orig_nums
    assert loaded_comp.public_numbers() == orig_nums


def test_ecc_private_key_encryption_and_decryption():
    kp = generate_ecc_keypair()
    passphrase = "test-vault-passphrase-strong-123"
    encrypted = encrypt_private_key(kp.private_key, passphrase, iterations=10_000)

    # Encrypted blob must not contain plaintext PEM markers or raw private scalar
    assert "PRIVATE KEY" not in encrypted
    envelope = json.loads(encrypted)
    assert envelope["cipher"] == "AES-256-GCM"
    assert envelope["kdf"] == "PBKDF2-HMAC-SHA256"
    assert envelope["curve"] == CURVE_NAME

    decrypted = decrypt_private_key(encrypted, passphrase)
    assert decrypted.public_key().public_numbers() == kp.public_key.public_numbers()

    with pytest.raises(ValueError):
        decrypt_private_key(encrypted, "wrong-passphrase")


def test_curve_parameters_on_curve():
    params = get_curve_parameters()
    p = int(params["p"], 16)
    a = int(params["a"], 16)
    b = int(params["b"], 16)
    gx = int(params["Gx"], 16)
    gy = int(params["Gy"], 16)
    # Verify generator G lies on y^2 = x^3 + ax + b (mod p)
    assert (gy * gy) % p == (pow(gx, 3, p) + a * gx + b) % p
