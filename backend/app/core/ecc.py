"""Elliptic Curve Cryptography (ECC) key generation and encrypted key storage.

Uses NIST P-256 (SECP256R1) exclusively via the audited Python `cryptography`
library. Private keys are generated using the OS CSPRNG and encrypted at rest
using PBKDF2-HMAC-SHA256 + AES-256-GCM.
"""

from __future__ import annotations

import base64
import hashlib
import json
import os
from dataclasses import dataclass
from typing import Any

from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.pbkdf2 import PBKDF2HMAC


CURVE_NAME = "SECP256R1"
CURVE_STANDARD_LABEL = "SECP256R1 (NIST P-256 / prime256v1)"

# Official NIST P-256 / SEC 2 domain parameters over F_p: y^2 = x^3 + ax + b (mod p)
SECP256R1_PARAMS: dict[str, Any] = {
    "name": CURVE_STANDARD_LABEL,
    "equation": "y^2 ≡ x^3 + ax + b (mod p)",
    "field_bits": 256,
    "p": "0xffffffff00000001000000000000000000000000ffffffffffffffffffffffff",
    "a": "0xffffffff00000001000000000000000000000000fffffffffffffffffffffffc",
    "b": "0x5ac635d8aa3a93e7b3ebbd55769886bc651d06b0cc53b0f63bce3c3e27d2604b",
    "Gx": "0x6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296",
    "Gy": "0x4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5",
    "n": "0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551",
    "h": 1,
    "security_level_bits": 128,
    "equivalent_rsa_bits": 3072,
}


@dataclass(frozen=True)
class GeneratedKeyPair:
    """In-memory ECC key pair container. Private key must NEVER be exposed via API."""

    private_key: ec.EllipticCurvePrivateKey
    public_key: ec.EllipticCurvePublicKey
    public_key_pem: str
    public_key_hex: str
    public_key_compressed_hex: str
    public_key_x: str
    public_key_y: str
    wallet_address: str


def derive_wallet_address(public_key_uncompressed_bytes: bytes) -> str:
    """Derive a deterministic wallet address from uncompressed ECC public key bytes."""
    digest = hashlib.sha256(public_key_uncompressed_bytes).hexdigest()
    return f"ecc1{digest[:40]}"


def extract_public_key_details(public_key: ec.EllipticCurvePublicKey) -> dict[str, str]:
    """Serialize public key into PEM, X9.62 uncompressed/compressed hex, and (x, y) point."""
    pem_bytes = public_key.public_bytes(
        encoding=serialization.Encoding.PEM,
        format=serialization.PublicFormat.SubjectPublicKeyInfo,
    )
    uncompressed_bytes = public_key.public_bytes(
        encoding=serialization.Encoding.X962,
        format=serialization.PublicFormat.UncompressedPoint,
    )
    compressed_bytes = public_key.public_bytes(
        encoding=serialization.Encoding.X962,
        format=serialization.PublicFormat.CompressedPoint,
    )
    numbers = public_key.public_numbers()
    return {
        "public_key_pem": pem_bytes.decode("utf-8"),
        "public_key_hex": uncompressed_bytes.hex(),
        "public_key_compressed_hex": compressed_bytes.hex(),
        "public_key_x": f"0x{numbers.x:064x}",
        "public_key_y": f"0x{numbers.y:064x}",
        "wallet_address": derive_wallet_address(uncompressed_bytes),
    }


def generate_ecc_keypair() -> GeneratedKeyPair:
    """Generate a new SECP256R1 ECC key pair (Q = dG) using CSPRNG."""
    private_key = ec.generate_private_key(ec.SECP256R1())
    public_key = private_key.public_key()
    details = extract_public_key_details(public_key)
    return GeneratedKeyPair(
        private_key=private_key,
        public_key=public_key,
        public_key_pem=details["public_key_pem"],
        public_key_hex=details["public_key_hex"],
        public_key_compressed_hex=details["public_key_compressed_hex"],
        public_key_x=details["public_key_x"],
        public_key_y=details["public_key_y"],
        wallet_address=details["wallet_address"],
    )


def _derive_aes_key(passphrase: str, salt: bytes, iterations: int) -> bytes:
    """Derive a 256-bit symmetric key using PBKDF2-HMAC-SHA256."""
    kdf = PBKDF2HMAC(
        algorithm=hashes.SHA256(),
        length=32,
        salt=salt,
        iterations=iterations,
    )
    return kdf.derive(passphrase.encode("utf-8"))


def encrypt_private_key(
    private_key: ec.EllipticCurvePrivateKey,
    passphrase: str,
    iterations: int = 200_000,
) -> str:
    """Encrypt an ECC private key (PKCS#8 DER) with PBKDF2-HMAC-SHA256 + AES-256-GCM."""
    if not passphrase:
        raise ValueError("Passphrase for private key encryption must not be empty.")

    der_bytes = private_key.private_bytes(
        encoding=serialization.Encoding.DER,
        format=serialization.PrivateFormat.PKCS8,
        encryption_algorithm=serialization.NoEncryption(),
    )
    salt = os.urandom(16)
    nonce = os.urandom(12)
    aes_key = _derive_aes_key(passphrase, salt, iterations)
    aesgcm = AESGCM(aes_key)
    aad = CURVE_NAME.encode("utf-8")
    ciphertext = aesgcm.encrypt(nonce, der_bytes, aad)

    envelope = {
        "v": 1,
        "curve": CURVE_NAME,
        "kdf": "PBKDF2-HMAC-SHA256",
        "iterations": iterations,
        "cipher": "AES-256-GCM",
        "salt": base64.b64encode(salt).decode("ascii"),
        "nonce": base64.b64encode(nonce).decode("ascii"),
        "ciphertext": base64.b64encode(ciphertext).decode("ascii"),
    }
    return json.dumps(envelope, sort_keys=True, separators=(",", ":"))


def decrypt_private_key(
    encrypted_blob: str,
    passphrase: str,
) -> ec.EllipticCurvePrivateKey:
    """Decrypt an AES-256-GCM encrypted ECC private key strictly in memory."""
    try:
        envelope = json.loads(encrypted_blob)
        salt = base64.b64decode(envelope["salt"])
        nonce = base64.b64decode(envelope["nonce"])
        ciphertext = base64.b64decode(envelope["ciphertext"])
        iterations = int(envelope["iterations"])
        curve = str(envelope.get("curve", CURVE_NAME))
    except (KeyError, ValueError, TypeError, json.JSONDecodeError) as exc:
        raise ValueError("Corrupted encrypted private key envelope.") from exc

    aes_key = _derive_aes_key(passphrase, salt, iterations)
    aesgcm = AESGCM(aes_key)
    try:
        der_bytes = aesgcm.decrypt(nonce, ciphertext, curve.encode("utf-8"))
    except InvalidTag as exc:
        raise ValueError("Invalid passphrase or corrupted encrypted private key.") from exc

    private_key = serialization.load_der_private_key(der_bytes, password=None)
    if not isinstance(private_key, ec.EllipticCurvePrivateKey) or not isinstance(
        private_key.curve, ec.SECP256R1
    ):
        raise ValueError("Loaded key is not a valid SECP256R1 ECC private key.")
    return private_key


def load_public_key_pem(pem_str: str) -> ec.EllipticCurvePublicKey:
    """Load and validate a SECP256R1 public key from PEM encoding."""
    pub = serialization.load_pem_public_key(pem_str.encode("utf-8"))
    if not isinstance(pub, ec.EllipticCurvePublicKey) or not isinstance(pub.curve, ec.SECP256R1):
        raise ValueError("Public key is not a valid SECP256R1 ECC public key.")
    return pub


def load_public_key_hex(hex_str: str) -> ec.EllipticCurvePublicKey:
    """Load a SECP256R1 public key from X9.62 encoded hex bytes (uncompressed or compressed)."""
    raw = bytes.fromhex(hex_str)
    return ec.EllipticCurvePublicKey.from_encoded_point(ec.SECP256R1(), raw)


def get_curve_parameters() -> dict[str, Any]:
    """Return NIST P-256 domain parameters for display and documentation."""
    return dict(SECP256R1_PARAMS)
