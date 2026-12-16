"""Wallet management REST API endpoints."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.schemas.wallet import PublicKeyResponse, WalletCreate, WalletResponse
from app.services import wallet_service


router = APIRouter(prefix="/api/wallets", tags=["Wallets"])


@router.post("", response_model=WalletResponse, status_code=status.HTTP_201_CREATED)
def create_wallet(payload: WalletCreate, db: Session = Depends(get_db)) -> WalletResponse:
    try:
        wallet = wallet_service.create_wallet(db, name=payload.name, passphrase=payload.passphrase)
        return wallet_service.wallet_to_response(wallet)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


@router.get("", response_model=list[WalletResponse])
def list_wallets(db: Session = Depends(get_db)) -> list[WalletResponse]:
    wallets = wallet_service.list_wallets(db)
    return [wallet_service.wallet_to_response(w) for w in wallets]


@router.get("/{wallet_id}", response_model=WalletResponse)
def get_wallet(wallet_id: str, db: Session = Depends(get_db)) -> WalletResponse:
    wallet = wallet_service.get_wallet_by_id(db, wallet_id)
    if not wallet:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Wallet not found.")
    return wallet_service.wallet_to_response(wallet)


@router.get("/{wallet_id}/public-key", response_model=PublicKeyResponse)
def get_wallet_public_key(wallet_id: str, db: Session = Depends(get_db)) -> PublicKeyResponse:
    wallet = wallet_service.get_wallet_by_id(db, wallet_id)
    if not wallet:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Wallet not found.")
    return wallet_service.wallet_to_public_key_response(wallet)
