"""Transaction creation, ECDSA signing, and verification REST API endpoints."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.schemas.transaction import (
    TransactionCreate,
    TransactionResponse,
    TransactionSignRequest,
    TransactionVerificationResponse,
)
from app.services import transaction_service


router = APIRouter(prefix="/api/transactions", tags=["Transactions"])


@router.post("", response_model=TransactionResponse, status_code=status.HTTP_201_CREATED)
def create_transaction(
    payload: TransactionCreate, db: Session = Depends(get_db)
) -> TransactionResponse:
    try:
        tx = transaction_service.create_transaction(
            db,
            sender_wallet_id=payload.sender_wallet_id,
            receiver_wallet_id=payload.receiver_wallet_id,
            amount=payload.amount,
            auto_sign=payload.auto_sign,
            passphrase=payload.passphrase,
        )
        return transaction_service.transaction_to_response(tx)
    except LookupError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except PermissionError as exc:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


@router.get("", response_model=list[TransactionResponse])
def list_transactions(db: Session = Depends(get_db)) -> list[TransactionResponse]:
    txs = transaction_service.list_transactions(db)
    return [transaction_service.transaction_to_response(tx) for tx in txs]


@router.get("/{transaction_id}", response_model=TransactionResponse)
def get_transaction(transaction_id: str, db: Session = Depends(get_db)) -> TransactionResponse:
    tx = transaction_service.get_transaction_by_id(db, transaction_id)
    if not tx:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Transaction not found.")
    return transaction_service.transaction_to_response(tx)


@router.post("/{transaction_id}/sign", response_model=TransactionResponse)
def sign_transaction(
    transaction_id: str,
    payload: TransactionSignRequest | None = None,
    db: Session = Depends(get_db),
) -> TransactionResponse:
    try:
        tx = transaction_service.sign_transaction(
            db,
            transaction_id=transaction_id,
            passphrase=payload.passphrase if payload else None,
        )
        return transaction_service.transaction_to_response(tx)
    except LookupError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except PermissionError as exc:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


@router.post("/{transaction_id}/verify", response_model=TransactionVerificationResponse)
def verify_transaction(
    transaction_id: str, lang: str = "id", db: Session = Depends(get_db)
) -> TransactionVerificationResponse:
    try:
        return transaction_service.verify_transaction(db, transaction_id, lang=lang)
    except LookupError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
