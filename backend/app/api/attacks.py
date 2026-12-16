"""Attack Simulation Playground, Security Analysis, Dashboard, and System REST APIs."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import delete
from sqlalchemy.orm import Session

from app.config import settings
from app.core.ecc import get_curve_parameters
from app.core.i18n import SYSTEM_LIMITATIONS, normalize_lang
from app.database import get_db
from app.models.attack_log import AttackLog
from app.models.block import Block, BlockTransaction
from app.models.transaction import Transaction
from app.models.wallet import Wallet
from app.schemas.blockchain import (
    AttackLogResponse,
    AttackSimulationResponse,
    BlockTamperingAttackRequest,
    ChainManipulationAttackRequest,
    FakeTransactionAttackRequest,
    ResetSimulationRequest,
    SecurityStatisticsResponse,
    SenderImpersonationAttackRequest,
    TransactionTamperingAttackRequest,
)
from app.services import (
    attack_service,
    blockchain_service,
    transaction_service,
    wallet_service,
)


router = APIRouter(tags=["Attacks & Security"])


@router.get("/api/attacks/simulation-state")
def get_simulation_state() -> dict[str, Any]:
    snap = attack_service.sandbox.snapshot()
    return {
        "active": snap["active"],
        "attack_type": snap["attack_type"],
        "attack_name": snap["attack_name"],
        "target_block_index": snap["target_block_index"],
        "last_result": snap["last_result"],
    }


@router.post("/api/attacks/fake-transaction", response_model=AttackSimulationResponse)
def attack_fake_transaction(
    payload: FakeTransactionAttackRequest | None = None,
    lang: str = "id",
    db: Session = Depends(get_db),
) -> AttackSimulationResponse:
    req = payload or FakeTransactionAttackRequest()
    try:
        return attack_service.simulate_fake_transaction(
            db,
            sender_wallet_id=req.sender_wallet_id,
            receiver_wallet_id=req.receiver_wallet_id,
            amount=req.amount,
            forged_signature=req.forged_signature,
            lang=lang,
        )
    except LookupError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


@router.post("/api/attacks/transaction-tampering", response_model=AttackSimulationResponse)
def attack_transaction_tampering(
    payload: TransactionTamperingAttackRequest | None = None,
    lang: str = "id",
    db: Session = Depends(get_db),
) -> AttackSimulationResponse:
    req = payload or TransactionTamperingAttackRequest()
    try:
        return attack_service.simulate_transaction_tampering(
            db,
            transaction_id=req.transaction_id,
            tampered_amount=req.tampered_amount,
            lang=lang,
        )
    except LookupError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


@router.post("/api/attacks/sender-impersonation", response_model=AttackSimulationResponse)
def attack_sender_impersonation(
    payload: SenderImpersonationAttackRequest | None = None,
    lang: str = "id",
    db: Session = Depends(get_db),
) -> AttackSimulationResponse:
    req = payload or SenderImpersonationAttackRequest()
    try:
        return attack_service.simulate_sender_impersonation(
            db,
            victim_wallet_id=req.victim_wallet_id,
            attacker_wallet_id=req.attacker_wallet_id,
            receiver_wallet_id=req.receiver_wallet_id,
            amount=req.amount,
            lang=lang,
        )
    except LookupError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


@router.post("/api/attacks/block-tampering", response_model=AttackSimulationResponse)
def attack_block_tampering(
    payload: BlockTamperingAttackRequest | None = None,
    lang: str = "id",
    db: Session = Depends(get_db),
) -> AttackSimulationResponse:
    req = payload or BlockTamperingAttackRequest()
    try:
        return attack_service.simulate_block_tampering(
            db,
            block_index=req.block_index,
            tampered_amount=req.tampered_amount,
            lang=lang,
        )
    except LookupError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


@router.post("/api/attacks/chain-manipulation", response_model=AttackSimulationResponse)
def attack_chain_manipulation(
    payload: ChainManipulationAttackRequest | None = None,
    lang: str = "id",
    db: Session = Depends(get_db),
) -> AttackSimulationResponse:
    req = payload or ChainManipulationAttackRequest()
    try:
        return attack_service.simulate_chain_manipulation(
            db,
            block_index=req.block_index,
            fake_previous_hash=req.fake_previous_hash,
            lang=lang,
        )
    except LookupError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


@router.post("/api/attacks/verify-transaction")
def verify_active_attack_transaction(db: Session = Depends(get_db)) -> dict[str, Any]:
    return attack_service.verify_sandbox_transaction(db)


@router.post("/api/attacks/verify-block")
def verify_active_attack_block(db: Session = Depends(get_db)) -> dict[str, Any]:
    return attack_service.verify_sandbox_block(db)


@router.post("/api/attacks/verify-blockchain")
def verify_active_attack_blockchain(db: Session = Depends(get_db)) -> dict[str, Any]:
    return attack_service.verify_sandbox_blockchain(db)


@router.post("/api/attacks/reset")
def reset_attack_simulation(
    payload: ResetSimulationRequest | None = None,
    lang: str = "id",
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    clear_logs = payload.clear_logs if payload else False
    return attack_service.reset_simulation(db, clear_logs=clear_logs, lang=lang)


@router.get("/api/security/statistics", response_model=SecurityStatisticsResponse)
def get_security_statistics(db: Session = Depends(get_db)) -> SecurityStatisticsResponse:
    return attack_service.get_security_statistics(db)


@router.get("/api/security/attack-history", response_model=list[AttackLogResponse])
def get_attack_history(limit: int = 100, db: Session = Depends(get_db)) -> list[AttackLogResponse]:
    return attack_service.get_attack_history(db, limit=limit)


@router.get("/api/dashboard")
def get_dashboard_overview(db: Session = Depends(get_db)) -> dict[str, Any]:
    """Aggregated real-time dashboard metrics backed strictly by live SQLite & crypto validation."""
    wallets = wallet_service.list_wallets(db)
    txs = transaction_service.list_transactions(db)
    blocks = blockchain_service.get_all_blocks(db)
    stats = attack_service.get_security_statistics(db)
    attacks = attack_service.get_attack_history(db, limit=8)

    tx_responses = [transaction_service.transaction_to_response(t).model_dump(mode="json") for t in txs[:8]]
    block_responses = [b.model_dump(mode="json") for b in blocks[-6:]][::-1]

    block_growth = [
        {
            "block": f"#{b.index}",
            "index": b.index,
            "transactions": b.transaction_count,
            "cumulative_txs": sum(x.transaction_count for x in blocks[: i + 1]),
        }
        for i, b in enumerate(blocks)
    ]

    status_counts = [
        {"name": "Mined", "value": sum(1 for t in txs if t.status == "MINED"), "color": "#4ebe96"},
        {"name": "Valid / Signed", "value": sum(1 for t in txs if t.status in {"VALID", "SIGNED"}), "color": "#479ffa"},
        {"name": "Pending", "value": sum(1 for t in txs if t.status == "PENDING"), "color": "#ffa16c"},
        {"name": "Invalid", "value": sum(1 for t in txs if t.status == "INVALID"), "color": "#ef4444"},
    ]

    return {
        "metrics": {
            "total_wallets": len(wallets),
            "total_transactions": len(txs),
            "total_blocks": len(blocks),
            "valid_transactions": stats.valid_transactions,
            "invalid_transactions": stats.invalid_transactions,
            "pending_transactions": stats.pending_transactions,
            "blockchain_status": stats.blockchain_status,
            "blockchain_valid": stats.blockchain_valid,
            "total_attacks": stats.total_attack_simulations,
            "detected_attacks": stats.detected_attacks,
            "attack_detection_rate": stats.attack_detection_rate,
        },
        "charts": {
            "block_growth": block_growth,
            "transaction_status": status_counts,
            "attacks_by_type": stats.attacks_by_type,
        },
        "recent_transactions": tx_responses,
        "recent_blocks": block_responses,
        "recent_attacks": [a.model_dump(mode="json") for a in attacks],
    }


@router.get("/api/system/info")
def get_system_info(lang: str = "id") -> dict[str, Any]:
    code = normalize_lang(lang)
    return {
        "app_name": settings.app_name,
        "version": settings.app_version,
        "language": code,
        "cryptography": {
            "curve": get_curve_parameters(),
            "signature_algorithm": (
                "ECDSA dengan SHA-256 (encoding ASN.1 DER)"
                if code == "id"
                else "ECDSA with SHA-256 (ASN.1 DER encoding)"
            ),
            "hashing_algorithm": "SHA-256 (FIPS 180-4)",
            "private_key_encryption": (
                f"PBKDF2-HMAC-SHA256 ({settings.pbkdf2_iterations} iterasi) + AES-256-GCM"
                if code == "id"
                else f"PBKDF2-HMAC-SHA256 ({settings.pbkdf2_iterations} iterations) + AES-256-GCM"
            ),
            "canonical_serialization": (
                "JSON UTF-8 ringkas deterministik dengan urutan kunci terurut"
                if code == "id"
                else "Deterministic sorted-key compact UTF-8 JSON"
            ),
        },
        "limitations": SYSTEM_LIMITATIONS[code],
    }


@router.post("/api/system/reset-demo")
def reset_demo_environment(lang: str = "id", db: Session = Depends(get_db)) -> dict[str, Any]:
    """Reset the SQLite database to a clean demo state (Genesis + Alice/Bob/Charlie + 2 valid blocks)."""
    code = normalize_lang(lang)
    attack_service.sandbox.reset()
    db.execute(delete(BlockTransaction))
    db.execute(delete(Transaction))
    db.execute(delete(Block))
    db.execute(delete(AttackLog))
    db.execute(delete(Wallet))
    db.commit()

    blockchain_service.seed_initial_demo_data(db)
    msg = (
        "Lingkungan demo berhasil direset ke Genesis Block + dompet Alice, Bob, Charlie + 2 block valid."
        if code == "id"
        else "Demo environment reset to Genesis Block + Alice, Bob, Charlie wallets + 2 valid blocks."
    )
    return {
        "reset": True,
        "message": msg,
    }
