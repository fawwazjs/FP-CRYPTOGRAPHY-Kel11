"""Attack Simulation Playground engine and Security Analysis service.

All attacks execute on a cloned, isolated simulation sandbox in memory so that
the primary SQLite blockchain is NEVER permanently corrupted. Every experiment
is verified using the exact same ECDSA and SHA-256 core engine and logged to
`attack_logs` for real-time Security Analysis statistics.
"""

from __future__ import annotations

import copy
import json
import threading
from datetime import datetime, timezone
from typing import Any

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.core.blockchain import (
    utc_now_iso,
    validate_chain,
    validate_single_block,
    validate_transaction_record,
)
from app.core.ecdsa import sign_canonical_data
from app.core.hashing import compute_transaction_hash, derive_transaction_id
from app.core.i18n import ATTACK_TITLES, normalize_lang
from app.core.serialization import normalize_amount
from app.models.attack_log import AttackLog
from app.models.transaction import Transaction
from app.models.wallet import Wallet
from app.schemas.blockchain import (
    AttackLogResponse,
    AttackSimulationResponse,
    SecurityStatisticsResponse,
)
from app.services.transaction_service import transaction_to_canonical_dict
from app.services.validation_service import load_chain_dicts, validate_full_blockchain
from app.services.wallet_service import (
    get_public_keys_by_address,
    get_wallet_by_name,
    list_wallets,
    unlock_private_key_for_signing,
)


class SimulationSandbox:
    """Thread-safe isolated sandbox holding the currently active attack simulation."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self.active: bool = False
        self.attack_type: str | None = None
        self.attack_name: str | None = None
        self.target_tx: dict[str, Any] | None = None
        self.target_tx_public_key_pem: str | None = None
        self.target_block_index: int | None = None
        self.simulated_chain: list[dict[str, Any]] | None = None
        self.public_keys_by_address: dict[str, str] = {}
        self.last_result: dict[str, Any] | None = None

    def set_state(
        self,
        *,
        attack_type: str,
        attack_name: str,
        target_tx: dict[str, Any] | None,
        target_tx_public_key_pem: str | None,
        target_block_index: int | None,
        simulated_chain: list[dict[str, Any]],
        public_keys_by_address: dict[str, str],
        last_result: dict[str, Any],
    ) -> None:
        with self._lock:
            self.active = True
            self.attack_type = attack_type
            self.attack_name = attack_name
            self.target_tx = copy.deepcopy(target_tx) if target_tx else None
            self.target_tx_public_key_pem = target_tx_public_key_pem
            self.target_block_index = target_block_index
            self.simulated_chain = copy.deepcopy(simulated_chain)
            self.public_keys_by_address = dict(public_keys_by_address)
            self.last_result = copy.deepcopy(last_result)

    def reset(self) -> None:
        with self._lock:
            self.active = False
            self.attack_type = None
            self.attack_name = None
            self.target_tx = None
            self.target_tx_public_key_pem = None
            self.target_block_index = None
            self.simulated_chain = None
            self.public_keys_by_address = {}
            self.last_result = None

    def snapshot(self) -> dict[str, Any]:
        with self._lock:
            return {
                "active": self.active,
                "attack_type": self.attack_type,
                "attack_name": self.attack_name,
                "target_tx": copy.deepcopy(self.target_tx),
                "target_tx_public_key_pem": self.target_tx_public_key_pem,
                "target_block_index": self.target_block_index,
                "simulated_chain": copy.deepcopy(self.simulated_chain),
                "public_keys_by_address": dict(self.public_keys_by_address),
                "last_result": copy.deepcopy(self.last_result),
            }


sandbox = SimulationSandbox()


def _resolve_wallets_pair(
    db: Session,
    sender_id: str | None,
    receiver_id: str | None,
) -> tuple[Wallet, Wallet]:
    wallets = list_wallets(db)
    if len(wallets) < 2:
        raise ValueError("At least two wallets are required to run this simulation.")

    sender = db.get(Wallet, sender_id) if sender_id else (get_wallet_by_name(db, "Alice") or wallets[0])
    if not sender:
        raise LookupError("Selected sender wallet not found.")

    if receiver_id:
        receiver = db.get(Wallet, receiver_id)
        if not receiver:
            raise LookupError("Selected receiver wallet not found.")
    else:
        receiver = get_wallet_by_name(db, "Bob")
        if not receiver or receiver.id == sender.id:
            receiver = next((w for w in wallets if w.id != sender.id), None)
        if not receiver:
            raise ValueError("Could not resolve a distinct receiver wallet.")

    if sender.id == receiver.id:
        raise ValueError("Sender and receiver must be distinct wallets.")
    return sender, receiver


def _persist_attack_log(
    db: Session,
    *,
    attack_type: str,
    attack_name: str,
    target_type: str,
    target_id: str,
    description: str,
    original_data: dict[str, Any],
    modified_data: dict[str, Any],
    original_hash: str | None,
    recalculated_hash: str | None,
    signature_status: str,
    block_status: str,
    blockchain_status: str,
    expected_detection: bool,
    detected: bool,
    result: str,
) -> AttackLog:
    log = AttackLog(
        attack_type=attack_type,
        attack_name=attack_name,
        target_type=target_type,
        target_id=target_id,
        description=description,
        original_data=json.dumps(original_data, sort_keys=True),
        modified_data=json.dumps(modified_data, sort_keys=True),
        original_hash=original_hash,
        recalculated_hash=recalculated_hash,
        signature_status=signature_status,
        block_status=block_status,
        blockchain_status=blockchain_status,
        expected_detection=expected_detection,
        detected=detected,
        result=result,
        timestamp=datetime.now(timezone.utc),
    )
    db.add(log)
    db.commit()
    db.refresh(log)
    return log


def simulate_fake_transaction(
    db: Session,
    *,
    sender_wallet_id: str | None = None,
    receiver_wallet_id: str | None = None,
    amount: float = 50.0,
    forged_signature: str | None = None,
    lang: str = "id",
) -> AttackSimulationResponse:
    """Attack 1 — Fake Transaction: forged/invalid ECDSA signature claiming to be from Alice."""
    code = normalize_lang(lang)
    sender, receiver = _resolve_wallets_pair(db, sender_wallet_id, receiver_wallet_id)
    normalized_amount = normalize_amount(amount)
    timestamp = utc_now_iso()
    nonce = sender.nonce_counter + 1

    canonical, tx_hash = compute_transaction_hash(
        sender=sender.address,
        receiver=receiver.address,
        amount=normalized_amount,
        timestamp=timestamp,
        nonce=nonce,
    )
    tx_id = derive_transaction_id(tx_hash)

    # Create a structurally valid ASN.1 DER signature from random invalid r/s or user input
    if forged_signature:
        fake_sig = forged_signature.strip()
    else:
        # Valid DER structure with forged 32-byte r and s scalars so ECDSA math runs and rejects it
        fake_sig = (
            "3044"
            "0220" + "11" * 32
            + "0220" + "22" * 32
        )

    fake_tx = {
        "transaction_id": tx_id,
        "sender": sender.address,
        "sender_name": sender.name,
        "receiver": receiver.address,
        "receiver_name": receiver.name,
        "amount": normalized_amount,
        "timestamp": timestamp,
        "nonce": nonce,
        "transaction_hash": tx_hash,
        "signature": fake_sig,
    }

    verification = validate_transaction_record(fake_tx, sender.public_key_pem)
    chain_copy = load_chain_dicts(db)
    pub_map = get_public_keys_by_address(db)
    chain_val = validate_chain(chain_copy, pub_map)

    sig_status = "VALID" if verification["signature_valid"] else "INVALID"
    detected = not verification["valid"]

    original_data = {
        "claim": f"Expected valid transaction signed by {sender.name}'s SECP256R1 private key",
        "sender": sender.name,
        "sender_address": sender.address,
        "receiver": receiver.name,
        "amount": normalized_amount,
        "nonce": nonce,
        "signature_source": f"Legitimate {sender.name} Private Key (required)",
    }
    modified_data = {
        "sender": sender.name,
        "sender_address": sender.address,
        "receiver": receiver.name,
        "amount": normalized_amount,
        "nonce": nonce,
        "forged_signature": fake_sig,
        "signature_source": "Forged / Arbitrary DER Signature (no private key)",
    }

    if code == "id":
        desc = "Transaksi palsu dikirim dengan tanda tangan digital ECDSA yang tidak valid."
        attack_result = (
            "TERDETEKSI & DITOLAK: Tanda tangan ECDSA palsu gagal lolos verifikasi kriptografi terhadap public key pengirim."
            if detected
            else "TIDAK TERDETEKSI: Verifikasi secara tak terduga berhasil."
        )
        explanation = (
            "Penyerang membuat transaksi fiktif yang mengaku berasal dari pengirim lalu melampirkan tanda tangan DER "
            "palsu tanpa memiliki skalar private key d. Karena memecahkan Q = dG (ECDLP) tidak layak secara komputasi, "
            "penyerang mustahil menghasilkan pasangan (r, s) valid yang memenuhi persamaan verifikasi ECDSA u1·G + u2·Q = R. "
            "Transaksi ditolak sebelum dapat masuk ke dalam block mana pun."
        )
    else:
        desc = "Forged transaction submitted with an invalid ECDSA signature."
        attack_result = (
            "DETECTED & REJECTED: Forged ECDSA signature failed cryptographic verification against sender's public key."
            if detected
            else "UNDETECTED: Verification unexpectedly succeeded."
        )
        explanation = (
            "An attacker fabricated a transaction claiming to originate from the sender and attached a forged "
            "DER signature without possessing the sender's private scalar d. Because solving Q = dG (ECDLP) is "
            "computationally infeasible, the attacker cannot produce a valid (r, s) pair satisfying the ECDSA "
            "verification equation u1*G + u2*Q = R. The transaction is rejected before it can enter any block."
        )

    log = _persist_attack_log(
        db,
        attack_type="fake_transaction",
        attack_name=ATTACK_TITLES[code]["fake_transaction"],
        target_type="transaction",
        target_id=tx_id,
        description=desc,
        original_data=original_data,
        modified_data=modified_data,
        original_hash=tx_hash,
        recalculated_hash=verification["recalculated_hash"],
        signature_status=sig_status,
        block_status="NOT_INCLUDED",
        blockchain_status=chain_val["status"],
        expected_detection=True,
        detected=detected,
        result=attack_result,
    )

    response = AttackSimulationResponse(
        log_id=log.id,
        attack_type=log.attack_type,
        attack_name=log.attack_name,
        description=log.description,
        target_type=log.target_type,
        target_id=log.target_id,
        original_data=original_data,
        modified_data=modified_data,
        original_hash=tx_hash,
        recalculated_hash=verification["recalculated_hash"],
        signature_status=sig_status,
        block_status="NOT_INCLUDED",
        blockchain_status=chain_val["status"],
        expected_detection=True,
        detected=detected,
        attack_result=attack_result,
        security_explanation=explanation,
        validation_details={"transaction_verification": verification, "chain_validation": chain_val},
        timestamp=log.timestamp,
    )

    sandbox.set_state(
        attack_type=log.attack_type,
        attack_name=log.attack_name,
        target_tx=fake_tx,
        target_tx_public_key_pem=sender.public_key_pem,
        target_block_index=None,
        simulated_chain=chain_copy,
        public_keys_by_address=pub_map,
        last_result=response.model_dump(mode="json"),
    )
    return response


def simulate_transaction_tampering(
    db: Session,
    *,
    transaction_id: str | None = None,
    tampered_amount: float = 100.0,
    lang: str = "id",
) -> AttackSimulationResponse:
    """Attack 2 — Transaction Tampering: modify amount on a valid signed tx after signing."""
    code = normalize_lang(lang)
    tx: Transaction | None = None
    if transaction_id:
        tx = db.get(Transaction, transaction_id)
        if not tx:
            raise LookupError(f"Transaction '{transaction_id}' not found.")
    else:
        tx = db.scalar(
            select(Transaction)
            .where(Transaction.signature.is_not(None))
            .order_by(Transaction.created_at.asc())
        )
        if not tx:
            raise ValueError("No signed transaction available to tamper with. Create and sign one first.")

    if not tx.signature:
        raise ValueError("Target transaction must be signed before tampering simulation.")

    new_amount = normalize_amount(tampered_amount)
    if new_amount == tx.amount:
        new_amount = normalize_amount(float(tx.amount) + 90.0)

    orig_dict = transaction_to_canonical_dict(tx)
    tampered_dict = copy.deepcopy(orig_dict)
    tampered_dict["amount"] = new_amount

    verification = validate_transaction_record(tampered_dict, tx.sender_wallet.public_key_pem)

    # Also reflect tampering inside a cloned blockchain if the transaction was mined
    chain_copy = load_chain_dicts(db)
    pub_map = get_public_keys_by_address(db)
    target_block_idx: int | None = None
    block_status = "NOT_MINED"

    for blk in chain_copy:
        for btx in blk["transactions"]:
            if btx["transaction_id"] == tx.id:
                btx["amount"] = new_amount
                target_block_idx = blk["index"]

    chain_val = validate_chain(chain_copy, pub_map)
    if target_block_idx is not None:
        blk_res = next(r for r in chain_val["block_results"] if r["index"] == target_block_idx)
        block_status = blk_res["status"]

    sig_status = "VALID" if verification["signature_valid"] else "INVALID"
    detected = (not verification["signature_valid"]) and (not verification["hash_valid"])

    original_data = {
        "transaction_id": tx.id,
        "sender": tx.sender_wallet.name,
        "receiver": tx.receiver_wallet.name,
        "amount": tx.amount,
        "nonce": tx.nonce,
        "timestamp": tx.timestamp,
        "canonical_data": tx.canonical_data,
    }
    modified_data = {
        "transaction_id": tx.id,
        "sender": tx.sender_wallet.name,
        "receiver": tx.receiver_wallet.name,
        "amount": new_amount,
        "nonce": tx.nonce,
        "timestamp": tx.timestamp,
        "canonical_data": verification["canonical_data"],
    }

    if code == "id":
        desc = f"Mengubah jumlah transaksi dari {tx.amount} menjadi {new_amount} setelah penandatanganan ECDSA."
        attack_result = (
            f"TERDETEKSI & DITOLAK: Perubahan jumlah ({tx.amount} → {new_amount}) mengubah digest SHA-256 dan menggagalkan verifikasi tanda tangan ECDSA."
            if detected
            else "TIDAK TERDETEKSI: Transaksi yang dimanipulasi lolos verifikasi."
        )
        explanation = (
            "Meskipun penyerang berhasil mengubah angka jumlah transaksi pada payload simulasi, fungsi hash SHA-256 "
            "memiliki efek avalanche sehingga menghasilkan digest 256-bit yang sama sekali berbeda. Saat ECDSA "
            "memverifikasi tanda tangan asli terhadap payload kanonis yang sudah diubah memakai public key pengirim, "
            "verifikasi gagal secara deterministik. Manipulasi byte tidak menembus keamanan kriptografi."
        )
    else:
        desc = f"Modified transaction amount from {tx.amount} to {new_amount} after ECDSA signing."
        attack_result = (
            f"DETECTED & REJECTED: Modifying amount ({tx.amount} → {new_amount}) changed the SHA-256 digest and invalidated the ECDSA signature."
            if detected
            else "UNDETECTED: Tampered transaction passed verification."
        )
        explanation = (
            "Although the attacker successfully altered the transaction amount in the simulated payload, "
            "SHA-256 exhibits the avalanche effect—producing a completely different 256-bit digest. When ECDSA "
            "verifies the original signature against the modified canonical payload using the sender's public key, "
            "verification deterministically fails. Manipulation of bytes does NOT bypass cryptographic security."
        )

    log = _persist_attack_log(
        db,
        attack_type="transaction_tampering",
        attack_name=ATTACK_TITLES[code]["transaction_tampering"],
        target_type="transaction",
        target_id=tx.id,
        description=desc,
        original_data=original_data,
        modified_data=modified_data,
        original_hash=tx.transaction_hash,
        recalculated_hash=verification["recalculated_hash"],
        signature_status=sig_status,
        block_status=block_status,
        blockchain_status=chain_val["status"],
        expected_detection=True,
        detected=detected,
        result=attack_result,
    )

    response = AttackSimulationResponse(
        log_id=log.id,
        attack_type=log.attack_type,
        attack_name=log.attack_name,
        description=log.description,
        target_type=log.target_type,
        target_id=log.target_id,
        original_data=original_data,
        modified_data=modified_data,
        original_hash=tx.transaction_hash,
        recalculated_hash=verification["recalculated_hash"],
        signature_status=sig_status,
        block_status=block_status,
        blockchain_status=chain_val["status"],
        expected_detection=True,
        detected=detected,
        attack_result=attack_result,
        security_explanation=explanation,
        validation_details={"transaction_verification": verification, "chain_validation": chain_val},
        timestamp=log.timestamp,
    )

    sandbox.set_state(
        attack_type=log.attack_type,
        attack_name=log.attack_name,
        target_tx=tampered_dict,
        target_tx_public_key_pem=tx.sender_wallet.public_key_pem,
        target_block_index=target_block_idx,
        simulated_chain=chain_copy,
        public_keys_by_address=pub_map,
        last_result=response.model_dump(mode="json"),
    )
    return response


def simulate_sender_impersonation(
    db: Session,
    *,
    victim_wallet_id: str | None = None,
    attacker_wallet_id: str | None = None,
    receiver_wallet_id: str | None = None,
    amount: float = 75.0,
    lang: str = "id",
) -> AttackSimulationResponse:
    """Attack 3 — Sender Impersonation: claim sender is Alice, sign with Charlie's private key."""
    code = normalize_lang(lang)
    wallets = list_wallets(db)
    if len(wallets) < 3:
        raise ValueError("At least three wallets (e.g., Alice, Bob, Charlie) are needed for impersonation simulation.")

    victim = db.get(Wallet, victim_wallet_id) if victim_wallet_id else (get_wallet_by_name(db, "Alice") or wallets[0])
    if not victim:
        raise LookupError("Victim wallet not found.")

    if attacker_wallet_id:
        attacker = db.get(Wallet, attacker_wallet_id)
        if not attacker:
            raise LookupError("Attacker wallet not found.")
    else:
        attacker = get_wallet_by_name(db, "Charlie")
        if not attacker or attacker.id == victim.id:
            attacker = next(w for w in wallets if w.id != victim.id)

    if receiver_wallet_id:
        receiver = db.get(Wallet, receiver_wallet_id)
        if not receiver:
            raise LookupError("Receiver wallet not found.")
    else:
        receiver = get_wallet_by_name(db, "Bob")
        if not receiver or receiver.id in {victim.id, attacker.id}:
            receiver = next((w for w in wallets if w.id not in {victim.id, attacker.id}), attacker)

    if victim.id == attacker.id:
        raise ValueError("Victim and attacker wallets must be different.")
    if attacker.uses_custom_passphrase:
        raise ValueError("Choose a demo wallet without custom passphrase as the simulated attacker.")

    normalized_amount = normalize_amount(amount)
    timestamp = utc_now_iso()
    nonce = victim.nonce_counter + 1

    canonical, tx_hash = compute_transaction_hash(
        sender=victim.address,
        receiver=receiver.address,
        amount=normalized_amount,
        timestamp=timestamp,
        nonce=nonce,
    )
    tx_id = derive_transaction_id(tx_hash)

    # Attacker signs using THEIR OWN private key while claiming sender == victim
    attacker_pk = unlock_private_key_for_signing(attacker)
    impersonated_sig = sign_canonical_data(attacker_pk, canonical)

    impersonated_tx = {
        "transaction_id": tx_id,
        "sender": victim.address,
        "receiver": receiver.address,
        "amount": normalized_amount,
        "timestamp": timestamp,
        "nonce": nonce,
        "transaction_hash": tx_hash,
        "signature": impersonated_sig,
    }

    # Verify using VICTIM's public key (as protocol mandates for claimed sender)
    verification = validate_transaction_record(impersonated_tx, victim.public_key_pem)
    chain_copy = load_chain_dicts(db)
    pub_map = get_public_keys_by_address(db)
    chain_val = validate_chain(chain_copy, pub_map)

    sig_status = "VALID" if verification["signature_valid"] else "INVALID"
    detected = not verification["signature_valid"]

    original_data = {
        "claimed_sender": victim.name,
        "claimed_sender_address": victim.address,
        "expected_signing_key": f"{victim.name}'s ECC Private Key",
        "verification_public_key": f"{victim.name}'s ECC Public Key (Q = d_victim * G)",
        "receiver": receiver.name,
        "amount": normalized_amount,
    }
    modified_data = {
        "claimed_sender": victim.name,
        "actual_signer": attacker.name,
        "actual_signing_key": f"{attacker.name}'s ECC Private Key (d_attacker ≠ d_victim)",
        "receiver": receiver.name,
        "amount": normalized_amount,
        "signature_der_hex": impersonated_sig,
    }

    if code == "id":
        desc = f"{attacker.name} mencoba menyamar sebagai {victim.name} menggunakan private key milik {attacker.name}."
        attack_result = (
            f"TERDETEKSI & DITOLAK: Tanda tangan yang dibuat oleh private key {attacker.name} gagal diverifikasi menggunakan public key {victim.name}."
            if detected
            else "TIDAK TERDETEKSI: Tanda tangan impersonasi secara tak terduga lolos."
        )
        explanation = (
            f"Meskipun {attacker.name} menghasilkan tanda tangan ECDSA yang sah secara format, tanda tangan tersebut dibuat "
            f"memakai skalar private key d_{attacker.name}. Karena transaksi mengklaim {victim.name} sebagai pengirim, "
            f"verifikator wajib memeriksa memakai public key Q_{victim.name} = d_{victim.name}·G. Karena Q_{victim.name} ≠ Q_{attacker.name}, "
            f"autentikasi ECDSA langsung membuktikan penyamaran identitas dan menolak transaksi."
        )
    else:
        desc = f"{attacker.name} attempted to impersonate {victim.name} using {attacker.name}'s private key."
        attack_result = (
            f"DETECTED & REJECTED: Signature produced by {attacker.name}'s private key failed verification under {victim.name}'s public key."
            if detected
            else "UNDETECTED: Impersonated signature unexpectedly passed."
        )
        explanation = (
            f"Even though {attacker.name} created a mathematically well-formed ECDSA signature, it was generated "
            f"using {attacker.name}'s private scalar d_attacker. Because the transaction claims {victim.name} as "
            f"sender, the verifier checks it strictly against {victim.name}'s public key Q_victim = d_victim * G. "
            f"Since Q_victim ≠ Q_attacker, ECDSA authentication proves impersonation and rejects the transaction."
        )

    log = _persist_attack_log(
        db,
        attack_type="sender_impersonation",
        attack_name=ATTACK_TITLES[code]["sender_impersonation"],
        target_type="transaction",
        target_id=tx_id,
        description=desc,
        original_data=original_data,
        modified_data=modified_data,
        original_hash=tx_hash,
        recalculated_hash=verification["recalculated_hash"],
        signature_status=sig_status,
        block_status="NOT_INCLUDED",
        blockchain_status=chain_val["status"],
        expected_detection=True,
        detected=detected,
        result=attack_result,
    )

    response = AttackSimulationResponse(
        log_id=log.id,
        attack_type=log.attack_type,
        attack_name=log.attack_name,
        description=log.description,
        target_type=log.target_type,
        target_id=log.target_id,
        original_data=original_data,
        modified_data=modified_data,
        original_hash=tx_hash,
        recalculated_hash=verification["recalculated_hash"],
        signature_status=sig_status,
        block_status="NOT_INCLUDED",
        blockchain_status=chain_val["status"],
        expected_detection=True,
        detected=detected,
        attack_result=attack_result,
        security_explanation=explanation,
        validation_details={"transaction_verification": verification, "chain_validation": chain_val},
        timestamp=log.timestamp,
    )

    sandbox.set_state(
        attack_type=log.attack_type,
        attack_name=log.attack_name,
        target_tx=impersonated_tx,
        target_tx_public_key_pem=victim.public_key_pem,
        target_block_index=None,
        simulated_chain=chain_copy,
        public_keys_by_address=pub_map,
        last_result=response.model_dump(mode="json"),
    )
    return response


def simulate_block_tampering(
    db: Session,
    *,
    block_index: int | None = None,
    tampered_amount: float = 999.0,
    lang: str = "id",
) -> AttackSimulationResponse:
    """Attack 4 — Block Tampering: alter transaction payload inside an existing block."""
    code = normalize_lang(lang)
    chain_copy = load_chain_dicts(db)
    pub_map = get_public_keys_by_address(db)

    non_genesis = [b for b in chain_copy if b["index"] >= 1 and len(b["transactions"]) > 0]
    if not non_genesis:
        raise ValueError("No mined non-genesis blocks with transactions available to tamper with.")

    if block_index is not None:
        target = next((b for b in non_genesis if b["index"] == block_index), None)
        if not target:
            raise LookupError(f"Block #{block_index} with transactions not found.")
    else:
        target = non_genesis[0]

    original_block_snapshot = copy.deepcopy(target)
    original_tx = copy.deepcopy(target["transactions"][0])
    new_amount = normalize_amount(tampered_amount)
    if new_amount == original_tx["amount"]:
        new_amount = normalize_amount(float(original_tx["amount"]) + 500.0)

    # Mutate transaction data inside the cloned block WITHOUT changing stored block_hash
    target["transactions"][0]["amount"] = new_amount

    chain_val = validate_chain(chain_copy, pub_map)
    blk_res = next(r for r in chain_val["block_results"] if r["index"] == target["index"])
    tx_res = blk_res["transaction_validations"][0]

    sig_status = "VALID" if tx_res["signature_valid"] else "INVALID"
    block_status = blk_res["status"]
    blockchain_status = chain_val["status"]
    detected = (not blk_res["checks"]["block_hash_valid"]) and (not chain_val["valid"])

    original_data = {
        "block_index": original_block_snapshot["index"],
        "stored_block_hash": original_block_snapshot["block_hash"],
        "previous_hash": original_block_snapshot["previous_hash"],
        "transaction_id": original_tx["transaction_id"],
        "transaction_amount": original_tx["amount"],
    }
    modified_data = {
        "block_index": target["index"],
        "stored_block_hash": target["block_hash"],
        "recalculated_block_hash": blk_res["recalculated_hash"],
        "previous_hash": target["previous_hash"],
        "transaction_id": original_tx["transaction_id"],
        "transaction_amount": new_amount,
    }

    if code == "id":
        desc = f"Mengubah jumlah transaksi {original_tx['transaction_id']} di dalam Block #{target['index']} dari {original_tx['amount']} menjadi {new_amount}."
        attack_result = (
            f"TERDETEKSI & DITANDAI: Ketidaksesuaian hash pada Block #{target['index']}! Hash SHA-256 hasil hitung ulang berbeda dengan block_hash tersimpan, dan tanda tangan ECDSA transaksi gagal."
            if detected
            else "TIDAK TERDETEKSI: Manipulasi block tidak tertangkap."
        )
        explanation = (
            f"Mengubah jumlah transaksi di dalam Block #{target['index']} ({original_tx['amount']} → {new_amount}) "
            "langsung memutus dua lapisan perlindungan kriptografi sekaligus: (1) penghitungan ulang SHA-256 atas "
            "BlockData tidak lagi cocok dengan block_hash tersimpan (serta memutus keterkaitan ke block berikutnya), "
            "dan (2) tanda tangan ECDSA transaksi di dalamnya gagal diverifikasi dengan public key pengirim."
        )
    else:
        desc = f"Altered transaction {original_tx['transaction_id']} amount inside Block #{target['index']} from {original_tx['amount']} to {new_amount}."
        attack_result = (
            f"DETECTED & FLAGGED: Block #{target['index']} hash mismatch! Recalculated SHA-256 differs from stored block_hash, and transaction ECDSA signature failed."
            if detected
            else "UNDETECTED: Block tampering was not caught."
        )
        explanation = (
            f"Modifying a transaction amount inside Block #{target['index']} ({original_tx['amount']} → {new_amount}) "
            "breaks two independent layers of cryptographic protection simultaneously: (1) SHA-256 recalculation of "
            "BlockData no longer matches the stored block_hash (and breaks linkage to any subsequent block), and "
            "(2) the embedded transaction's ECDSA signature fails verification against the sender's public key."
        )

    log = _persist_attack_log(
        db,
        attack_type="block_tampering",
        attack_name=ATTACK_TITLES[code]["block_tampering"],
        target_type="block",
        target_id=f"block_{target['index']}",
        description=desc,
        original_data=original_data,
        modified_data=modified_data,
        original_hash=original_block_snapshot["block_hash"],
        recalculated_hash=blk_res["recalculated_hash"],
        signature_status=sig_status,
        block_status=block_status,
        blockchain_status=blockchain_status,
        expected_detection=True,
        detected=detected,
        result=attack_result,
    )

    response = AttackSimulationResponse(
        log_id=log.id,
        attack_type=log.attack_type,
        attack_name=log.attack_name,
        description=log.description,
        target_type=log.target_type,
        target_id=log.target_id,
        original_data=original_data,
        modified_data=modified_data,
        original_hash=original_block_snapshot["block_hash"],
        recalculated_hash=blk_res["recalculated_hash"],
        signature_status=sig_status,
        block_status=block_status,
        blockchain_status=blockchain_status,
        expected_detection=True,
        detected=detected,
        attack_result=attack_result,
        security_explanation=explanation,
        validation_details={"block_validation": blk_res, "chain_validation": chain_val},
        timestamp=log.timestamp,
    )

    sender_pem = pub_map.get(target["transactions"][0]["sender"])
    sandbox.set_state(
        attack_type=log.attack_type,
        attack_name=log.attack_name,
        target_tx=target["transactions"][0],
        target_tx_public_key_pem=sender_pem,
        target_block_index=target["index"],
        simulated_chain=chain_copy,
        public_keys_by_address=pub_map,
        last_result=response.model_dump(mode="json"),
    )
    return response


def simulate_chain_manipulation(
    db: Session,
    *,
    block_index: int | None = None,
    fake_previous_hash: str | None = None,
    lang: str = "id",
) -> AttackSimulationResponse:
    """Attack 5 — Chain Manipulation: modify previous_hash on an existing block."""
    code = normalize_lang(lang)
    chain_copy = load_chain_dicts(db)
    pub_map = get_public_keys_by_address(db)

    non_genesis = [b for b in chain_copy if b["index"] >= 1]
    if not non_genesis:
        raise ValueError("At least one non-genesis block is required for chain manipulation simulation.")

    if block_index is not None:
        target = next((b for b in non_genesis if b["index"] == block_index), None)
        if not target:
            raise LookupError(f"Block #{block_index} not found.")
    else:
        target = non_genesis[-1]

    original_prev_hash = target["previous_hash"]
    original_block_hash = target["block_hash"]

    if fake_previous_hash and len(fake_previous_hash.strip()) == 64:
        tampered_prev = fake_previous_hash.strip().lower()
        if tampered_prev == original_prev_hash:
            tampered_prev = "f" * 64 if original_prev_hash != "f" * 64 else "a" * 64
    else:
        tampered_prev = "deadbeef" * 8

    target["previous_hash"] = tampered_prev

    chain_val = validate_chain(chain_copy, pub_map)
    blk_res = next(r for r in chain_val["block_results"] if r["index"] == target["index"])

    tx_all_valid = blk_res["checks"]["transactions_valid"]
    sig_status = "VALID" if tx_all_valid else "INVALID"
    block_status = blk_res["status"]
    blockchain_status = chain_val["status"]
    detected = (not blk_res["checks"]["previous_hash_valid"]) and (not chain_val["valid"])

    original_data = {
        "block_index": target["index"],
        "previous_hash": original_prev_hash,
        "stored_block_hash": original_block_hash,
    }
    modified_data = {
        "block_index": target["index"],
        "previous_hash": tampered_prev,
        "stored_block_hash": target["block_hash"],
        "recalculated_block_hash": blk_res["recalculated_hash"],
    }

    if code == "id":
        desc = f"Mengubah previous_hash pada Block #{target['index']} untuk memutus hubungan rantai hash."
        attack_result = (
            f"TERDETEKSI & DITANDAI: previous_hash pada Block #{target['index']} tidak lagi terhubung ke Block #{target['index'] - 1}, dan hitung ulang block_hash gagal."
            if detected
            else "TIDAK TERDETEKSI: Manipulasi rantai tidak terdeteksi."
        )
        explanation = (
            f"Setiap block terikat pada pendahulunya melalui SHA-256 hash chaining (previous_hash = block_hash Block #{target['index'] - 1}). "
            f"Walaupun transaksi di dalam Block #{target['index']} masih memiliki tanda tangan ECDSA yang valid, perubahan pada "
            f"previous_hash memutus tautan kriptografi ke Block #{target['index'] - 1} sekaligus menggagalkan block_hash SHA-256 "
            "Block itu sendiri. Hal ini membuktikan peran saling melengkapi antara ECDSA (autentikasi transaksi) dan SHA-256 chaining (integritas rantai)."
        )
    else:
        desc = f"Modified previous_hash of Block #{target['index']} to break chain linkage."
        attack_result = (
            f"DETECTED & FLAGGED: Block #{target['index']} previous_hash no longer links to Block #{target['index'] - 1}, and block_hash recalculation failed."
            if detected
            else "UNDETECTED: Chain manipulation was not detected."
        )
        explanation = (
            f"Each block commits to its predecessor via SHA-256 hash chaining (previous_hash = Block #{target['index'] - 1}'s block_hash). "
            f"Even though the transactions inside Block #{target['index']} still carry valid ECDSA signatures, altering "
            f"previous_hash breaks both the cryptographic link to Block #{target['index'] - 1} and Block #{target['index']}'s "
            "own SHA-256 block_hash. This demonstrates why ECDSA (transaction authenticity) and SHA-256 chaining (ledger integrity) are complementary."
        )

    log = _persist_attack_log(
        db,
        attack_type="chain_manipulation",
        attack_name=ATTACK_TITLES[code]["chain_manipulation"],
        target_type="block",
        target_id=f"block_{target['index']}",
        description=desc,
        original_data=original_data,
        modified_data=modified_data,
        original_hash=original_block_hash,
        recalculated_hash=blk_res["recalculated_hash"],
        signature_status=sig_status,
        block_status=block_status,
        blockchain_status=blockchain_status,
        expected_detection=True,
        detected=detected,
        result=attack_result,
    )

    response = AttackSimulationResponse(
        log_id=log.id,
        attack_type=log.attack_type,
        attack_name=log.attack_name,
        description=log.description,
        target_type=log.target_type,
        target_id=log.target_id,
        original_data=original_data,
        modified_data=modified_data,
        original_hash=original_block_hash,
        recalculated_hash=blk_res["recalculated_hash"],
        signature_status=sig_status,
        block_status=block_status,
        blockchain_status=blockchain_status,
        expected_detection=True,
        detected=detected,
        attack_result=attack_result,
        security_explanation=explanation,
        validation_details={"block_validation": blk_res, "chain_validation": chain_val},
        timestamp=log.timestamp,
    )

    sandbox.set_state(
        attack_type=log.attack_type,
        attack_name=log.attack_name,
        target_tx=target["transactions"][0] if target["transactions"] else None,
        target_tx_public_key_pem=(
            pub_map.get(target["transactions"][0]["sender"]) if target["transactions"] else None
        ),
        target_block_index=target["index"],
        simulated_chain=chain_copy,
        public_keys_by_address=pub_map,
        last_result=response.model_dump(mode="json"),
    )
    return response


def verify_sandbox_transaction(db: Session) -> dict[str, Any]:
    """Re-run ECDSA + SHA-256 verification on the active simulation target transaction."""
    snap = sandbox.snapshot()
    if not snap["active"] or not snap["target_tx"]:
        return {
            "active": False,
            "status": "NO_ACTIVE_SIMULATION",
            "message": "No tampered transaction in active simulation. Run an attack first.",
        }
    res = validate_transaction_record(snap["target_tx"], snap["target_tx_public_key_pem"])
    return {"active": True, "attack_name": snap["attack_name"], "verification": res}


def verify_sandbox_block(db: Session) -> dict[str, Any]:
    """Re-run block validation on the active simulation block (or latest live block if clean)."""
    snap = sandbox.snapshot()
    if not snap["active"] or not snap["simulated_chain"]:
        chain = load_chain_dicts(db)
        pub_map = get_public_keys_by_address(db)
        latest = chain[-1]
        expected_prev = chain[-2]["block_hash"] if len(chain) > 1 else "0" * 64
        res = validate_single_block(
            latest,
            expected_index=latest["index"],
            expected_previous_hash=expected_prev,
            public_keys_by_address=pub_map,
        )
        return {"active": False, "source": "live_chain", "block_validation": res}

    chain = snap["simulated_chain"]
    idx = snap["target_block_index"] if snap["target_block_index"] is not None else chain[-1]["index"]
    target = next(b for b in chain if b["index"] == idx)
    expected_prev = chain[idx - 1]["block_hash"] if idx > 0 else "0" * 64
    res = validate_single_block(
        target,
        expected_index=idx,
        expected_previous_hash=expected_prev,
        public_keys_by_address=snap["public_keys_by_address"],
    )
    return {"active": True, "source": "simulation_sandbox", "attack_name": snap["attack_name"], "block_validation": res}


def verify_sandbox_blockchain(db: Session) -> dict[str, Any]:
    """Re-run full chain validation on active simulation sandbox (or live chain if reset)."""
    snap = sandbox.snapshot()
    if not snap["active"] or not snap["simulated_chain"]:
        val = validate_full_blockchain(db)
        return {"active": False, "source": "live_chain", "chain_validation": val}

    val = validate_chain(snap["simulated_chain"], snap["public_keys_by_address"])
    return {"active": True, "source": "simulation_sandbox", "attack_name": snap["attack_name"], "chain_validation": val}


def reset_simulation(db: Session, clear_logs: bool = False, lang: str = "id") -> dict[str, Any]:
    """Clear active simulated tampering and confirm live blockchain integrity is intact."""
    code = normalize_lang(lang)
    sandbox.reset()
    if clear_logs:
        db.execute(delete(AttackLog))
        db.commit()
    live_validation = validate_full_blockchain(db)
    msg = (
        "Sandbox simulasi berhasil direset. Integritas blockchain utama terverifikasi utuh."
        if code == "id"
        else "Simulation sandbox reset cleanly. Primary blockchain state is verified and intact."
    )
    return {
        "reset": True,
        "logs_cleared": clear_logs,
        "live_blockchain_status": live_validation["status"],
        "live_blockchain_valid": live_validation["valid"],
        "message": msg,
    }


def get_attack_history(db: Session, limit: int = 100) -> list[AttackLogResponse]:
    logs = list(
        db.scalars(select(AttackLog).order_by(AttackLog.timestamp.desc()).limit(limit)).all()
    )
    return [
        AttackLogResponse(
            id=log.id,
            attack_type=log.attack_type,
            attack_name=log.attack_name,
            target_type=log.target_type,
            target_id=log.target_id,
            description=log.description,
            original_data=json.loads(log.original_data),
            modified_data=json.loads(log.modified_data),
            original_hash=log.original_hash,
            recalculated_hash=log.recalculated_hash,
            signature_status=log.signature_status,
            block_status=log.block_status,
            blockchain_status=log.blockchain_status,
            expected_detection=log.expected_detection,
            detected=log.detected,
            result=log.result,
            timestamp=log.timestamp,
        )
        for log in logs
    ]


def get_security_statistics(db: Session) -> SecurityStatisticsResponse:
    """Compute real-time Security Analysis metrics strictly from actual DB records."""
    logs = list(db.scalars(select(AttackLog)).all())
    comparable_logs = [l for l in logs if l.expected_detection is True]
    total_attacks = len(comparable_logs)
    detected_attacks = sum(1 for l in comparable_logs if l.detected)
    undetected_attacks = total_attacks - detected_attacks
    detection_rate = round((detected_attacks / total_attacks) * 100.0, 2) if total_attacks > 0 else 0.0

    txs = list(db.scalars(select(Transaction)).all())
    valid_txs = sum(1 for t in txs if t.status in {"VALID", "MINED", "SIGNED"})
    invalid_txs = sum(1 for t in txs if t.status == "INVALID")
    pending_txs = sum(1 for t in txs if t.status == "PENDING")

    chain_val = validate_full_blockchain(db)
    tampered_blocks_simulated = sum(
        1 for l in comparable_logs if l.attack_type in {"block_tampering", "chain_manipulation"}
    )

    type_labels = {
        "fake_transaction": "Fake Transaction",
        "transaction_tampering": "Transaction Tampering",
        "sender_impersonation": "Sender Impersonation",
        "block_tampering": "Block Tampering",
        "chain_manipulation": "Chain Manipulation",
    }
    by_type: list[dict[str, Any]] = []
    for key, label in type_labels.items():
        subset = [l for l in comparable_logs if l.attack_type == key]
        det = sum(1 for l in subset if l.detected)
        by_type.append(
            {
                "attack_type": key,
                "label": label,
                "total": len(subset),
                "detected": det,
                "rate": round((det / len(subset)) * 100.0, 2) if subset else 0.0,
            }
        )

    return SecurityStatisticsResponse(
        total_attack_simulations=total_attacks,
        detected_attacks=detected_attacks,
        undetected_attacks=undetected_attacks,
        attack_detection_rate=detection_rate,
        total_transactions=len(txs),
        valid_transactions=valid_txs,
        invalid_transactions=invalid_txs,
        pending_transactions=pending_txs,
        total_blocks=chain_val["total_blocks"],
        tampered_blocks_simulated=tampered_blocks_simulated,
        blockchain_status=chain_val["status"],
        blockchain_valid=chain_val["valid"],
        attacks_by_type=by_type,
    )
