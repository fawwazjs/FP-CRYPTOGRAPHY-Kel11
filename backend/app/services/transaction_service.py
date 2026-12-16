"""Transaction creation, ECDSA signing, and cryptographic verification service."""

from __future__ import annotations

from decimal import Decimal
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.blockchain import utc_now_iso, validate_transaction_record
from app.core.ecdsa import decode_der_signature_hex, sign_canonical_data
from app.core.hashing import compute_transaction_hash, derive_transaction_id
from app.core.i18n import localize_verification_reason
from app.core.serialization import build_transaction_payload, normalize_amount
from app.models.transaction import Transaction
from app.models.wallet import Wallet
from app.schemas.transaction import TransactionResponse, TransactionVerificationResponse
from app.services.wallet_service import unlock_private_key_for_signing


def transaction_to_canonical_dict(tx: Transaction) -> dict[str, Any]:
    """Convert Transaction ORM object to canonical dict used by core validator & block hasher."""
    return {
        "transaction_id": tx.id,
        "sender": tx.sender_wallet.address,
        "receiver": tx.receiver_wallet.address,
        "amount": tx.amount,
        "timestamp": tx.timestamp,
        "nonce": tx.nonce,
        "transaction_hash": tx.transaction_hash,
        "signature": tx.signature,
    }


def transaction_to_response(tx: Transaction) -> TransactionResponse:
    sig_r: str | None = None
    sig_s: str | None = None
    if tx.signature:
        try:
            sig_r, sig_s = decode_der_signature_hex(tx.signature)
        except ValueError:
            pass

    block_index: int | None = None
    if tx.block_link and tx.block_link.block:
        block_index = tx.block_link.block.block_index

    original_data = build_transaction_payload(
        sender=tx.sender_wallet.address,
        receiver=tx.receiver_wallet.address,
        amount=tx.amount,
        timestamp=tx.timestamp,
        nonce=tx.nonce,
    )

    return TransactionResponse(
        id=tx.id,
        sender_wallet_id=tx.sender_wallet_id,
        sender_name=tx.sender_wallet.name,
        sender_address=tx.sender_wallet.address,
        sender_public_key_pem=tx.sender_wallet.public_key_pem,
        sender_public_key_hex=tx.sender_wallet.public_key_hex,
        receiver_wallet_id=tx.receiver_wallet_id,
        receiver_name=tx.receiver_wallet.name,
        receiver_address=tx.receiver_wallet.address,
        amount=tx.amount,
        timestamp=tx.timestamp,
        nonce=tx.nonce,
        original_data=original_data,
        canonical_data=tx.canonical_data,
        transaction_hash=tx.transaction_hash,
        signature=tx.signature,
        signature_r=sig_r,
        signature_s=sig_s,
        status=tx.status,
        block_index=block_index,
        created_at=tx.created_at,
    )


def create_transaction(
    db: Session,
    *,
    sender_wallet_id: str,
    receiver_wallet_id: str,
    amount: Decimal | float | int | str,
    auto_sign: bool = False,
    passphrase: str | None = None,
) -> Transaction:
    """Create a new transaction with monotonic nonce and deterministic SHA-256 hash."""
    sender = db.get(Wallet, sender_wallet_id)
    if not sender:
        raise LookupError("Sender wallet not found.")
    receiver = db.get(Wallet, receiver_wallet_id)
    if not receiver:
        raise LookupError("Receiver wallet not found.")
    if sender.id == receiver.id:
        raise ValueError("Sender and receiver wallets must be different.")

    normalized_amount = normalize_amount(amount)
    timestamp = utc_now_iso()
    next_nonce = sender.nonce_counter + 1

    canonical_data, tx_hash = compute_transaction_hash(
        sender=sender.address,
        receiver=receiver.address,
        amount=normalized_amount,
        timestamp=timestamp,
        nonce=next_nonce,
    )
    tx_id = derive_transaction_id(tx_hash)

    # Guard against rare identical hash collision in same second
    if db.get(Transaction, tx_id):
        raise ValueError("Duplicate transaction detected (nonce/timestamp collision).")

    signature_hex: str | None = None
    status = "PENDING"
    if auto_sign:
        private_key = unlock_private_key_for_signing(sender, passphrase)
        signature_hex = sign_canonical_data(private_key, canonical_data)
        verification = validate_transaction_record(
            {
                "transaction_id": tx_id,
                "sender": sender.address,
                "receiver": receiver.address,
                "amount": normalized_amount,
                "timestamp": timestamp,
                "nonce": next_nonce,
                "transaction_hash": tx_hash,
                "signature": signature_hex,
            },
            sender.public_key_pem,
        )
        status = "VALID" if verification["valid"] else "INVALID"

    sender.nonce_counter = next_nonce
    tx = Transaction(
        id=tx_id,
        sender_wallet_id=sender.id,
        receiver_wallet_id=receiver.id,
        amount=normalized_amount,
        timestamp=timestamp,
        nonce=next_nonce,
        canonical_data=canonical_data,
        transaction_hash=tx_hash,
        signature=signature_hex,
        status=status,
    )
    db.add(tx)
    db.commit()
    db.refresh(tx)
    return tx


def sign_transaction(
    db: Session,
    transaction_id: str,
    passphrase: str | None = None,
) -> Transaction:
    """Sign an existing unmined transaction using sender's ECC private key."""
    tx = db.get(Transaction, transaction_id)
    if not tx:
        raise LookupError("Transaction not found.")
    if tx.status == "MINED" or tx.block_link is not None:
        raise ValueError("Cannot re-sign a transaction that has already been included in a block.")

    private_key = unlock_private_key_for_signing(tx.sender_wallet, passphrase)
    canonical_data, recalculated_hash = compute_transaction_hash(
        sender=tx.sender_wallet.address,
        receiver=tx.receiver_wallet.address,
        amount=tx.amount,
        timestamp=tx.timestamp,
        nonce=tx.nonce,
    )
    tx.canonical_data = canonical_data
    tx.transaction_hash = recalculated_hash
    tx.signature = sign_canonical_data(private_key, canonical_data)
    tx.status = "SIGNED"

    db.commit()
    db.refresh(tx)
    return tx


def verify_transaction(
    db: Session, transaction_id: str, lang: str = "id"
) -> TransactionVerificationResponse:
    """Cryptographically verify a transaction's SHA-256 hash and ECDSA signature."""
    tx = db.get(Transaction, transaction_id)
    if not tx:
        raise LookupError("Transaction not found.")

    tx_dict = transaction_to_canonical_dict(tx)
    result = validate_transaction_record(tx_dict, tx.sender_wallet.public_key_pem)

    # Update status unless already mined (keep MINED if valid, flag INVALID if corrupted)
    if result["valid"]:
        if tx.status != "MINED":
            tx.status = "VALID"
    else:
        if tx.status != "PENDING" or tx.signature is not None:
            tx.status = "INVALID"

    db.commit()
    db.refresh(tx)

    localized_reason = localize_verification_reason(
        result["valid"], result["hash_valid"], result["signature_valid"], lang
    )

    return TransactionVerificationResponse(
        transaction_id=tx.id,
        valid=result["valid"],
        status="VALID" if result["valid"] else "INVALID",
        hash_valid=result["hash_valid"],
        signature_valid=result["signature_valid"],
        stored_hash=result["stored_hash"],
        recalculated_hash=result["recalculated_hash"],
        canonical_data=result["canonical_data"],
        sender_public_key_pem=tx.sender_wallet.public_key_pem,
        signature=tx.signature,
        signature_r=result["signature_r"],
        signature_s=result["signature_s"],
        reason=localized_reason,
    )


def list_transactions(db: Session) -> list[Transaction]:
    return list(db.scalars(select(Transaction).order_by(Transaction.created_at.desc())).all())


def get_transaction_by_id(db: Session, transaction_id: str) -> Transaction | None:
    return db.get(Transaction, transaction_id)
