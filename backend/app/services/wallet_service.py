"""Wallet management service with encrypted private key storage."""

from __future__ import annotations

from cryptography.hazmat.primitives.asymmetric import ec
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import settings
from app.core.ecc import (
    CURVE_NAME,
    decrypt_private_key,
    encrypt_private_key,
    generate_ecc_keypair,
    get_curve_parameters,
)
from app.models.wallet import Wallet
from app.schemas.wallet import PublicKeyResponse, WalletResponse


def wallet_to_response(wallet: Wallet) -> WalletResponse:
    """Serialize Wallet ORM model without ever exposing private key material."""
    return WalletResponse(
        id=wallet.id,
        name=wallet.name,
        address=wallet.address,
        curve=wallet.curve,
        public_key_pem=wallet.public_key_pem,
        public_key_hex=wallet.public_key_hex,
        public_key_compressed_hex=wallet.public_key_compressed_hex,
        public_key_x=wallet.public_key_x,
        public_key_y=wallet.public_key_y,
        uses_custom_passphrase=wallet.uses_custom_passphrase,
        nonce_counter=wallet.nonce_counter,
        created_at=wallet.created_at,
    )


def wallet_to_public_key_response(wallet: Wallet) -> PublicKeyResponse:
    return PublicKeyResponse(
        wallet_id=wallet.id,
        name=wallet.name,
        address=wallet.address,
        curve=wallet.curve,
        public_key_pem=wallet.public_key_pem,
        public_key_hex=wallet.public_key_hex,
        public_key_compressed_hex=wallet.public_key_compressed_hex,
        public_key_x=wallet.public_key_x,
        public_key_y=wallet.public_key_y,
        curve_parameters=get_curve_parameters(),
    )


def create_wallet(db: Session, name: str, passphrase: str | None = None) -> Wallet:
    """Generate a fresh SECP256R1 ECC key pair and store encrypted private key."""
    clean_name = name.strip()
    if not clean_name:
        raise ValueError("Wallet name must not be empty.")

    existing = db.scalar(select(Wallet).where(Wallet.name == clean_name))
    if existing:
        raise ValueError(f"Wallet with name '{clean_name}' already exists.")

    keypair = generate_ecc_keypair()
    secret = passphrase if passphrase else settings.get_vault_secret()
    encrypted_pk = encrypt_private_key(
        keypair.private_key,
        passphrase=secret,
        iterations=settings.pbkdf2_iterations,
    )

    wallet = Wallet(
        name=clean_name,
        address=keypair.wallet_address,
        curve=CURVE_NAME,
        public_key_pem=keypair.public_key_pem,
        public_key_hex=keypair.public_key_hex,
        public_key_compressed_hex=keypair.public_key_compressed_hex,
        public_key_x=keypair.public_key_x,
        public_key_y=keypair.public_key_y,
        encrypted_private_key=encrypted_pk,
        uses_custom_passphrase=bool(passphrase),
        nonce_counter=0,
    )
    db.add(wallet)
    db.commit()
    db.refresh(wallet)
    return wallet


def list_wallets(db: Session) -> list[Wallet]:
    return list(db.scalars(select(Wallet).order_by(Wallet.created_at.asc())).all())


def get_wallet_by_id(db: Session, wallet_id: str) -> Wallet | None:
    return db.get(Wallet, wallet_id)


def get_wallet_by_name(db: Session, name: str) -> Wallet | None:
    return db.scalar(select(Wallet).where(Wallet.name == name))


def get_public_keys_by_address(db: Session) -> dict[str, str]:
    """Return mapping of wallet_address -> public_key_pem for verification."""
    wallets = list_wallets(db)
    return {w.address: w.public_key_pem for w in wallets}


def unlock_private_key_for_signing(
    wallet: Wallet,
    passphrase: str | None = None,
) -> ec.EllipticCurvePrivateKey:
    """Decrypt wallet private key in-memory strictly for ECDSA signing."""
    if wallet.uses_custom_passphrase:
        if not passphrase:
            raise PermissionError(
                f"Wallet '{wallet.name}' requires its passphrase to sign transactions."
            )
        secret = passphrase
    else:
        secret = settings.get_vault_secret()

    try:
        return decrypt_private_key(wallet.encrypted_private_key, secret)
    except ValueError as exc:
        raise PermissionError("Failed to unlock wallet private key: invalid passphrase.") from exc
