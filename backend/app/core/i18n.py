"""Bilingual (Indonesian / English) helper messages for backend API responses."""

from __future__ import annotations


def normalize_lang(lang: str | None) -> str:
    return "en" if (lang or "").lower().startswith("en") else "id"


SYSTEM_LIMITATIONS: dict[str, list[str]] = {
    "id": [
        "Simulasi blockchain lokal satu node (bukan jaringan peer-to-peer terdistribusi).",
        "Belum mengimplementasikan konsensus seperti Proof of Work (PoW), Proof of Stake (PoS), atau BFT.",
        "Belum menyelesaikan permasalahan double spending terdistribusi maupun serangan mayoritas (51%).",
        "Hash chaining SHA-256 mendeteksi manipulasi lokal tetapi bukan pengganti mekanisme konsensus.",
        "ECDSA memberikan autentikasi, nir-sangkal, dan integritas data — bukan enkripsi kerahasiaan isi transaksi.",
        "Dirancang khusus untuk demonstrasi akademik Kriptografi, bukan sistem blockchain produksi.",
    ],
    "en": [
        "Local single-node blockchain simulation (not a distributed P2P network).",
        "Does not implement Proof of Work (PoW), Proof of Stake (PoS), or BFT consensus.",
        "Does not prevent distributed double-spending or majority (51%) attacks.",
        "SHA-256 hash chaining detects tampering locally but is not a replacement for consensus.",
        "ECDSA provides transaction authentication, non-repudiation, and integrity—not payload confidentiality/encryption.",
        "Designed strictly for academic cryptography demonstration, not production cryptocurrency deployment.",
    ],
}

ATTACK_TITLES: dict[str, dict[str, str]] = {
    "id": {
        "fake_transaction": "Serangan 1 — Transaksi Palsu",
        "transaction_tampering": "Serangan 2 — Manipulasi Transaksi",
        "sender_impersonation": "Serangan 3 — Impersonasi Pengirim",
        "block_tampering": "Serangan 4 — Manipulasi Block",
        "chain_manipulation": "Serangan 5 — Manipulasi Rantai",
    },
    "en": {
        "fake_transaction": "Attack 1 — Fake Transaction",
        "transaction_tampering": "Attack 2 — Transaction Tampering",
        "sender_impersonation": "Attack 3 — Sender Impersonation",
        "block_tampering": "Attack 4 — Block Tampering",
        "chain_manipulation": "Attack 5 — Chain Manipulation",
    },
}


def localize_verification_reason(valid: bool, hash_valid: bool, sig_valid: bool, lang: str) -> str:
    code = normalize_lang(lang)
    if valid:
        return (
            "VALID: Hash SHA-256 transaksi dan tanda tangan digital ECDSA-SHA256 terverifikasi cocok dengan public key pengirim."
            if code == "id"
            else "VALID: Transaction hash and ECDSA-SHA256 signature verified."
        )
    parts: list[str] = []
    if not hash_valid:
        parts.append(
            "Ketidaksesuaian hash SHA-256 transaksi"
            if code == "id"
            else "SHA-256 transaction hash mismatch"
        )
    if not sig_valid:
        parts.append(
            "Verifikasi tanda tangan ECDSA gagal (data dimanipulasi, kunci salah, atau belum ditandatangani)"
            if code == "id"
            else "ECDSA signature verification failed (data tampered, wrong signer, or unsigned)"
        )
    prefix = "TIDAK VALID" if code == "id" else "INVALID"
    return f"{prefix}: {' | '.join(parts)}."
