"""Integration tests for Wallets, Transactions, Mining, and Blockchain API endpoints."""

from __future__ import annotations


def test_seeded_demo_wallets_and_no_private_key_leak(client):
    resp = client.get("/api/wallets")
    assert resp.status_code == 200
    wallets = resp.json()
    names = {w["name"] for w in wallets}
    assert {"Alice", "Bob", "Charlie"}.issubset(names)

    for w in wallets:
        assert "private_key" not in w
        assert "encrypted_private_key" not in w
        assert "PRIVATE KEY" not in w["public_key_pem"]
        assert "BEGIN PUBLIC KEY" in w["public_key_pem"]

        pk_resp = client.get(f"/api/wallets/{w['id']}/public-key")
        assert pk_resp.status_code == 200
        pk_data = pk_resp.json()
        assert pk_data["public_key_hex"] == w["public_key_hex"]
        assert pk_data["curve_parameters"]["field_bits"] == 256


def test_wallet_custom_passphrase_and_full_transaction_lifecycle(client):
    # Create wallet with custom passphrase
    w_resp = client.post(
        "/api/wallets", json={"name": "Diana", "passphrase": "diana-secret-pass"}
    )
    assert w_resp.status_code == 201
    diana = w_resp.json()
    assert diana["uses_custom_passphrase"] is True

    wallets = {w["name"]: w for w in client.get("/api/wallets").json()}
    bob = wallets["Bob"]

    # Create unsigned transaction
    tx_resp = client.post(
        "/api/transactions",
        json={
            "sender_wallet_id": diana["id"],
            "receiver_wallet_id": bob["id"],
            "amount": 25.5,
            "auto_sign": False,
        },
    )
    assert tx_resp.status_code == 201
    tx = tx_resp.json()
    assert tx["status"] == "PENDING"
    assert tx["signature"] is None
    assert tx["nonce"] == 1

    # Mining an unsigned transaction must be rejected
    bad_mine = client.post("/api/blockchain/mine", json={"transaction_ids": [tx["id"]]})
    assert bad_mine.status_code == 400

    # Signing with wrong passphrase must fail (401)
    bad_sign = client.post(
        f"/api/transactions/{tx['id']}/sign", json={"passphrase": "wrong-pass"}
    )
    assert bad_sign.status_code == 401

    # Signing with correct passphrase succeeds
    good_sign = client.post(
        f"/api/transactions/{tx['id']}/sign", json={"passphrase": "diana-secret-pass"}
    )
    assert good_sign.status_code == 200
    signed_tx = good_sign.json()
    assert signed_tx["status"] == "SIGNED"
    assert signed_tx["signature"] is not None
    assert signed_tx["signature_r"].startswith("0x")
    assert signed_tx["signature_s"].startswith("0x")

    # Verify transaction cryptographically
    ver_resp = client.post(f"/api/transactions/{tx['id']}/verify")
    assert ver_resp.status_code == 200
    ver = ver_resp.json()
    assert ver["valid"] is True
    assert ver["hash_valid"] is True
    assert ver["signature_valid"] is True

    # Mine valid transaction into a new block
    mine_resp = client.post("/api/blockchain/mine", json={"transaction_ids": [tx["id"]]})
    assert mine_resp.status_code == 201
    new_block = mine_resp.json()
    assert new_block["index"] == 3
    assert new_block["transaction_count"] == 1
    assert new_block["valid"] is True

    # Full chain validation passes
    chain_val = client.post("/api/blockchain/validate")
    assert chain_val.status_code == 200
    val_data = chain_val.json()
    assert val_data["valid"] is True
    assert val_data["status"] == "VALID"
    assert val_data["total_blocks"] == 4
