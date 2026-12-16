"""Application configuration and vault key management."""

from __future__ import annotations

import os
import secrets
from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict


BASE_DIR = Path(__file__).resolve().parent.parent
DEFAULT_DB_PATH = BASE_DIR / "blockchain.db"
DEFAULT_VAULT_KEY_PATH = BASE_DIR / ".vault_key"


def _load_or_create_vault_key(env_key: str | None) -> str:
    """Return master passphrase for encrypting wallet private keys at rest.

    Priority:
    1. Explicit `VAULT_MASTER_KEY` environment variable.
    2. Local `.vault_key` file (0600 permissions, git-ignored) generated via CSPRNG.
    """
    if env_key and len(env_key) >= 16:
        return env_key
    if DEFAULT_VAULT_KEY_PATH.exists():
        key = DEFAULT_VAULT_KEY_PATH.read_text(encoding="utf-8").strip()
        if len(key) >= 16:
            return key
    key = secrets.token_hex(32)
    DEFAULT_VAULT_KEY_PATH.write_text(key, encoding="utf-8")
    try:
        os.chmod(DEFAULT_VAULT_KEY_PATH, 0o600)
    except OSError:
        pass
    return key


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    app_name: str = "ECC-Based Lightweight Blockchain"
    app_version: str = "1.0.0"
    database_url: str = f"sqlite:///{DEFAULT_DB_PATH}"
    vault_master_key: str | None = None
    pbkdf2_iterations: int = 200_000
    cors_origins: list[str] = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    ]

    def get_vault_secret(self) -> str:
        return _load_or_create_vault_key(self.vault_master_key)


settings = Settings()
