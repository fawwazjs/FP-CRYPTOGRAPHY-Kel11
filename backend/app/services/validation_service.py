"""Blockchain and block validation service (always recalculates hashes & ECDSA signatures)."""

from __future__ import annotations

from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.blockchain import (
    GENESIS_PREVIOUS_HASH,
    validate_chain,
    validate_single_block,
)
from app.models.block import Block
from app.services.transaction_service import transaction_to_canonical_dict
from app.services.wallet_service import get_public_keys_by_address


def block_to_canonical_dict(block: Block) -> dict[str, Any]:
    """Convert Block ORM object + ordered transactions into canonical validator dictionary."""
    txs = [
        transaction_to_canonical_dict(bt.transaction)
        for bt in sorted(block.block_transactions, key=lambda x: x.position)
    ]
    return {
        "id": block.id,
        "index": block.block_index,
        "timestamp": block.timestamp,
        "previous_hash": block.previous_hash,
        "block_hash": block.block_hash,
        "transactions": txs,
    }


def load_chain_dicts(db: Session) -> list[dict[str, Any]]:
    blocks = list(db.scalars(select(Block).order_by(Block.block_index.asc())).unique().all())
    return [block_to_canonical_dict(b) for b in blocks]


def validate_full_blockchain(db: Session) -> dict[str, Any]:
    """Validate entire live blockchain from Genesis to tip by recalculating every hash and signature."""
    chain_dicts = load_chain_dicts(db)
    pub_map = get_public_keys_by_address(db)
    return validate_chain(chain_dicts, pub_map)


def validate_single_block_from_db(db: Session, block_identifier: str) -> dict[str, Any]:
    """Validate one block by UUID or integer block_index against its predecessor."""
    block: Block | None = None
    if block_identifier.isdigit():
        block = db.scalar(select(Block).where(Block.block_index == int(block_identifier)))
    if block is None:
        block = db.get(Block, block_identifier)
    if block is None:
        raise LookupError(f"Block '{block_identifier}' not found.")

    expected_prev = GENESIS_PREVIOUS_HASH
    if block.block_index > 0:
        prev_block = db.scalar(select(Block).where(Block.block_index == block.block_index - 1))
        expected_prev = prev_block.block_hash if prev_block else ""

    pub_map = get_public_keys_by_address(db)
    return validate_single_block(
        block_to_canonical_dict(block),
        expected_index=block.block_index,
        expected_previous_hash=expected_prev,
        public_keys_by_address=pub_map,
    )
