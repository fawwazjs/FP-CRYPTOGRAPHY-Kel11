"""Blockchain engine service: Genesis initialization, block creation, and explorer queries."""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.blockchain import (
    create_block_data,
    create_genesis_block_data,
    validate_transaction_record,
)
from app.models.block import Block, BlockTransaction
from app.models.transaction import Transaction
from app.schemas.blockchain import (
    BlockchainOverviewResponse,
    BlockResponse,
    BlockTransactionSummary,
    BlockValidationResponse,
    ChainValidationResponse,
)
from app.services.transaction_service import create_transaction, transaction_to_canonical_dict
from app.services.validation_service import validate_full_blockchain
from app.services.wallet_service import create_wallet, get_wallet_by_name


def block_to_response(block: Block, is_valid: bool = True) -> BlockResponse:
    ordered_links = sorted(block.block_transactions, key=lambda bt: bt.position)
    tx_summaries = [
        BlockTransactionSummary(
            transaction_id=bt.transaction.id,
            sender_wallet_id=bt.transaction.sender_wallet_id,
            sender_name=bt.transaction.sender_wallet.name,
            sender=bt.transaction.sender_wallet.address,
            receiver_wallet_id=bt.transaction.receiver_wallet_id,
            receiver_name=bt.transaction.receiver_wallet.name,
            receiver=bt.transaction.receiver_wallet.address,
            amount=bt.transaction.amount,
            timestamp=bt.transaction.timestamp,
            nonce=bt.transaction.nonce,
            transaction_hash=bt.transaction.transaction_hash,
            signature=bt.transaction.signature,
            status=bt.transaction.status,
        )
        for bt in ordered_links
    ]
    return BlockResponse(
        id=block.id,
        index=block.block_index,
        timestamp=block.timestamp,
        previous_hash=block.previous_hash,
        block_hash=block.block_hash,
        transaction_count=len(tx_summaries),
        transactions=tx_summaries,
        valid=is_valid,
        validation_status="VALID" if is_valid else "INVALID",
        created_at=block.created_at,
    )


def ensure_genesis_block(db: Session) -> Block:
    """Create Genesis Block (index 0) if the chain is empty."""
    genesis = db.scalar(select(Block).where(Block.block_index == 0))
    if genesis:
        return genesis

    genesis_data = create_genesis_block_data()
    block = Block(
        block_index=0,
        timestamp=genesis_data["timestamp"],
        previous_hash=genesis_data["previous_hash"],
        block_hash=genesis_data["block_hash"],
    )
    db.add(block)
    db.commit()
    db.refresh(block)
    return block


def mine_new_block(db: Session, transaction_ids: list[str] | None = None) -> Block:
    """Package cryptographically verified transactions into a new linked block.

    Every candidate transaction is re-verified with ECDSA + SHA-256 before
    inclusion. Unsigned or invalid transactions are strictly rejected.
    """
    ensure_genesis_block(db)

    if transaction_ids:
        candidates: list[Transaction] = []
        for tx_id in transaction_ids:
            tx = db.get(Transaction, tx_id)
            if not tx:
                raise LookupError(f"Transaction '{tx_id}' not found.")
            if tx.block_link is not None or tx.status == "MINED":
                raise ValueError(f"Transaction '{tx_id}' is already included in a block.")
            candidates.append(tx)
    else:
        all_unmined = list(
            db.scalars(
                select(Transaction)
                .where(Transaction.status.in_(["VALID", "SIGNED"]))
                .order_by(Transaction.created_at.asc())
            ).all()
        )
        candidates = [tx for tx in all_unmined if tx.block_link is None]

    if not candidates:
        raise ValueError(
            "No valid signed transactions available to mine. Sign and verify a transaction first."
        )

    # Mandatory cryptographic gate: reject any invalid/unsigned transaction
    canonical_txs = []
    for tx in candidates:
        if not tx.signature:
            raise ValueError(
                f"Transaction '{tx.id}' is unsigned and cannot be added to a block."
            )
        tx_dict = transaction_to_canonical_dict(tx)
        check = validate_transaction_record(tx_dict, tx.sender_wallet.public_key_pem)
        if not check["valid"]:
            tx.status = "INVALID"
            db.commit()
            raise ValueError(
                f"Transaction '{tx.id}' failed cryptographic verification and was rejected: {check['reason']}"
            )
        canonical_txs.append(tx_dict)

    latest_block = db.scalar(select(Block).order_by(Block.block_index.desc()))
    assert latest_block is not None

    block_data = create_block_data(
        index=latest_block.block_index + 1,
        transactions=canonical_txs,
        previous_hash=latest_block.block_hash,
    )

    # Atomic database transaction for block creation + tx linking
    try:
        new_block = Block(
            block_index=block_data["index"],
            timestamp=block_data["timestamp"],
            previous_hash=block_data["previous_hash"],
            block_hash=block_data["block_hash"],
        )
        db.add(new_block)
        db.flush()

        for pos, tx in enumerate(candidates):
            db.add(
                BlockTransaction(
                    block_id=new_block.id,
                    transaction_id=tx.id,
                    position=pos,
                )
            )
            tx.status = "MINED"

        db.commit()
        db.refresh(new_block)
        return new_block
    except Exception:
        db.rollback()
        raise


def get_all_blocks(db: Session) -> list[BlockResponse]:
    ensure_genesis_block(db)
    blocks = list(db.scalars(select(Block).order_by(Block.block_index.asc())).unique().all())
    validation = validate_full_blockchain(db)
    valid_by_index = {r["index"]: r["valid"] for r in validation["block_results"]}
    return [block_to_response(b, is_valid=valid_by_index.get(b.block_index, False)) for b in blocks]


def get_block_detail(db: Session, block_identifier: str) -> BlockResponse:
    block: Block | None = None
    if block_identifier.isdigit():
        block = db.scalar(select(Block).where(Block.block_index == int(block_identifier)))
    if block is None:
        block = db.get(Block, block_identifier)
    if block is None:
        raise LookupError(f"Block '{block_identifier}' not found.")

    validation = validate_full_blockchain(db)
    valid_by_index = {r["index"]: r["valid"] for r in validation["block_results"]}
    return block_to_response(block, is_valid=valid_by_index.get(block.block_index, False))


def get_blockchain_overview(db: Session) -> BlockchainOverviewResponse:
    ensure_genesis_block(db)
    validation_raw = validate_full_blockchain(db)
    valid_by_index = {r["index"]: r["valid"] for r in validation_raw["block_results"]}
    blocks = list(db.scalars(select(Block).order_by(Block.block_index.asc())).unique().all())
    block_responses = [
        block_to_response(b, is_valid=valid_by_index.get(b.block_index, False)) for b in blocks
    ]
    validation = ChainValidationResponse(
        valid=validation_raw["valid"],
        status=validation_raw["status"],
        total_blocks=validation_raw["total_blocks"],
        valid_blocks=validation_raw["valid_blocks"],
        invalid_blocks=validation_raw["invalid_blocks"],
        block_results=[BlockValidationResponse(**r) for r in validation_raw["block_results"]],
        errors=validation_raw["errors"],
    )
    return BlockchainOverviewResponse(
        chain_length=len(block_responses),
        valid=validation.valid,
        status=validation.status,
        blocks=block_responses,
        validation=validation,
    )


def seed_initial_demo_data(db: Session) -> None:
    """Seed Genesis Block, Alice/Bob/Charlie wallets, and 2 valid demo blocks on clean DB."""
    ensure_genesis_block(db)

    alice = get_wallet_by_name(db, "Alice") or create_wallet(db, "Alice")
    bob = get_wallet_by_name(db, "Bob") or create_wallet(db, "Bob")
    charlie = get_wallet_by_name(db, "Charlie") or create_wallet(db, "Charlie")

    block_count = len(list(db.scalars(select(Block)).unique().all()))
    if block_count == 1:
        tx1 = create_transaction(
            db,
            sender_wallet_id=alice.id,
            receiver_wallet_id=bob.id,
            amount="10",
            auto_sign=True,
        )
        mine_new_block(db, [tx1.id])

        tx2 = create_transaction(
            db,
            sender_wallet_id=bob.id,
            receiver_wallet_id=charlie.id,
            amount="4.5",
            auto_sign=True,
        )
        mine_new_block(db, [tx2.id])
