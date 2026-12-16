"""Blockchain explorer, block creation, and full chain validation REST API endpoints."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.schemas.blockchain import (
    BlockchainOverviewResponse,
    BlockResponse,
    BlockValidationResponse,
    ChainValidationResponse,
    MineBlockRequest,
)
from app.services import blockchain_service, validation_service


router = APIRouter(prefix="/api/blockchain", tags=["Blockchain"])


@router.get("", response_model=BlockchainOverviewResponse)
def get_blockchain(db: Session = Depends(get_db)) -> BlockchainOverviewResponse:
    return blockchain_service.get_blockchain_overview(db)


@router.get("/blocks", response_model=list[BlockResponse])
def list_blocks(db: Session = Depends(get_db)) -> list[BlockResponse]:
    return blockchain_service.get_all_blocks(db)


@router.get("/blocks/{block_id}", response_model=BlockResponse)
def get_block(block_id: str, db: Session = Depends(get_db)) -> BlockResponse:
    try:
        return blockchain_service.get_block_detail(db, block_id)
    except LookupError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc


@router.post("/blocks/{block_id}/validate", response_model=BlockValidationResponse)
def validate_single_block(block_id: str, db: Session = Depends(get_db)) -> BlockValidationResponse:
    try:
        res = validation_service.validate_single_block_from_db(db, block_id)
        return BlockValidationResponse(**res)
    except LookupError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc


@router.post("/mine", response_model=BlockResponse, status_code=status.HTTP_201_CREATED)
def mine_block(
    payload: MineBlockRequest | None = None, db: Session = Depends(get_db)
) -> BlockResponse:
    try:
        tx_ids = payload.transaction_ids if payload else None
        new_block = blockchain_service.mine_new_block(db, transaction_ids=tx_ids)
        return blockchain_service.block_to_response(new_block, is_valid=True)
    except LookupError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


@router.post("/validate", response_model=ChainValidationResponse)
def validate_blockchain(db: Session = Depends(get_db)) -> ChainValidationResponse:
    raw = validation_service.validate_full_blockchain(db)
    return ChainValidationResponse(
        valid=raw["valid"],
        status=raw["status"],
        total_blocks=raw["total_blocks"],
        valid_blocks=raw["valid_blocks"],
        invalid_blocks=raw["invalid_blocks"],
        block_results=[BlockValidationResponse(**r) for r in raw["block_results"]],
        errors=raw["errors"],
    )
