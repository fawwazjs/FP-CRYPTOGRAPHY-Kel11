"""Elliptic Curve Digital Signature Algorithm (ECDSA) signing and verification.

Uses `cryptography`'s ECDSA with SHA-256 over SECP256R1.
Note: `private_key.sign(canonical_bytes, ec.ECDSA(hashes.SHA256()))` hashes the
canonical message ONCE using SHA-256 internally before computing (r, s), avoiding
unintentional double hashing. Signatures are ASN.1 DER encoded and represented
as lowercase hexadecimal strings.
"""

from __future__ import annotations

from dataclasses import dataclass

from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.asymmetric.utils import decode_dss_signature


@dataclass(frozen=True)
class SignatureVerificationResult:
    valid: bool
    reason: str
    signature_r: str | None = None
    signature_s: str | None = None


def decode_der_signature_hex(signature_hex: str) -> tuple[str, str]:
    """Decode ASN.1 DER hex signature into its mathematical (r, s) scalars."""
    der_bytes = bytes.fromhex(signature_hex)
    r_int, s_int = decode_dss_signature(der_bytes)
    return f"0x{r_int:064x}", f"0x{s_int:064x}"


def sign_canonical_data(
    private_key: ec.EllipticCurvePrivateKey,
    canonical_data: str,
) -> str:
    """Sign canonical transaction data using ECDSA-SHA256 and return DER hex string."""
    if not isinstance(private_key.curve, ec.SECP256R1):
        raise ValueError("Only SECP256R1 private keys are supported.")
    signature_der = private_key.sign(
        canonical_data.encode("utf-8"),
        ec.ECDSA(hashes.SHA256()),
    )
    return signature_der.hex()


def verify_canonical_signature(
    public_key: ec.EllipticCurvePublicKey,
    canonical_data: str,
    signature_hex: str | None,
) -> SignatureVerificationResult:
    """Cryptographically verify an ECDSA-SHA256 DER hex signature against canonical data."""
    if not signature_hex:
        return SignatureVerificationResult(
            valid=False,
            reason="Transaction has no digital signature.",
        )

    try:
        der_bytes = bytes.fromhex(signature_hex)
        r_int, s_int = decode_dss_signature(der_bytes)
        r_hex = f"0x{r_int:064x}"
        s_hex = f"0x{s_int:064x}"
    except (ValueError, TypeError):
        return SignatureVerificationResult(
            valid=False,
            reason="Malformed signature: invalid hexadecimal or ASN.1 DER encoding.",
        )

    try:
        public_key.verify(
            der_bytes,
            canonical_data.encode("utf-8"),
            ec.ECDSA(hashes.SHA256()),
        )
        return SignatureVerificationResult(
            valid=True,
            reason="VALID: ECDSA-SHA256 signature matches transaction data and sender public key.",
            signature_r=r_hex,
            signature_s=s_hex,
        )
    except InvalidSignature:
        return SignatureVerificationResult(
            valid=False,
            reason="INVALID: ECDSA signature verification failed (data tampered, wrong signer, or forged signature).",
            signature_r=r_hex,
            signature_s=s_hex,
        )
