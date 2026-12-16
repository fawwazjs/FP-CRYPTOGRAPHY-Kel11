"""Pydantic schemas for Blockchain, Validation, Attack Simulation, and Security Analysis."""

from __future__ import annotations

from datetime import datetime
from typing import Any

from pydantic import BaseModel, Field


class BlockTransactionSummary(BaseModel):
    transaction_id: str
    sender_wallet_id: str
    sender_name: str
    sender: str
    receiver_wallet_id: str
    receiver_name: str
    receiver: str
    amount: str
    timestamp: str
    nonce: int
    transaction_hash: str
    signature: str | None
    status: str


class BlockResponse(BaseModel):
    id: str
    index: int
    timestamp: str
    previous_hash: str
    block_hash: str
    transaction_count: int
    transactions: list[BlockTransactionSummary]
    valid: bool
    validation_status: str
    created_at: datetime


class MineBlockRequest(BaseModel):
    transaction_ids: list[str] | None = Field(
        default=None,
        description="Optional explicit list of transaction IDs to include. If omitted, mines all valid/signed unmined transactions.",
    )


class BlockValidationResponse(BaseModel):
    index: int | None
    valid: bool
    status: str
    checks: dict[str, bool]
    stored_hash: str
    recalculated_hash: str | None
    previous_hash: str
    expected_previous_hash: str | None
    transaction_validations: list[dict[str, Any]]
    errors: list[str]


class ChainValidationResponse(BaseModel):
    valid: bool
    status: str
    total_blocks: int
    valid_blocks: int
    invalid_blocks: int
    block_results: list[BlockValidationResponse]
    errors: list[str]


class BlockchainOverviewResponse(BaseModel):
    chain_length: int
    valid: bool
    status: str
    blocks: list[BlockResponse]
    validation: ChainValidationResponse


# --- Attack Simulation Schemas ---

class FakeTransactionAttackRequest(BaseModel):
    sender_wallet_id: str | None = None
    receiver_wallet_id: str | None = None
    amount: float = Field(default=50.0, gt=0)
    forged_signature: str | None = Field(
        default=None, description="Optional custom invalid signature hex; auto-forged if omitted."
    )


class TransactionTamperingAttackRequest(BaseModel):
    transaction_id: str | None = None
    tampered_amount: float = Field(default=100.0, gt=0)


class SenderImpersonationAttackRequest(BaseModel):
    victim_wallet_id: str | None = None
    attacker_wallet_id: str | None = None
    receiver_wallet_id: str | None = None
    amount: float = Field(default=75.0, gt=0)


class BlockTamperingAttackRequest(BaseModel):
    block_index: int | None = Field(default=None, ge=1)
    tampered_amount: float = Field(default=999.0, gt=0)


class ChainManipulationAttackRequest(BaseModel):
    block_index: int | None = Field(default=None, ge=1)
    fake_previous_hash: str | None = None


class AttackSimulationResponse(BaseModel):
    log_id: str
    attack_type: str
    attack_name: str
    description: str
    target_type: str
    target_id: str
    original_data: dict[str, Any]
    modified_data: dict[str, Any]
    original_hash: str | None
    recalculated_hash: str | None
    signature_status: str
    block_status: str
    blockchain_status: str
    expected_detection: bool
    detected: bool
    attack_result: str
    security_explanation: str
    validation_details: dict[str, Any]
    timestamp: datetime


class ResetSimulationRequest(BaseModel):
    clear_logs: bool = False


class AttackLogResponse(BaseModel):
    id: str
    attack_type: str
    attack_name: str
    target_type: str
    target_id: str
    description: str
    original_data: dict[str, Any]
    modified_data: dict[str, Any]
    original_hash: str | None
    recalculated_hash: str | None
    signature_status: str
    block_status: str
    blockchain_status: str
    expected_detection: bool
    detected: bool
    result: str
    timestamp: datetime


class SecurityStatisticsResponse(BaseModel):
    total_attack_simulations: int
    detected_attacks: int
    undetected_attacks: int
    attack_detection_rate: float
    total_transactions: int
    valid_transactions: int
    invalid_transactions: int
    pending_transactions: int
    total_blocks: int
    tampered_blocks_simulated: int
    blockchain_status: str
    blockchain_valid: bool
    attacks_by_type: list[dict[str, Any]]
