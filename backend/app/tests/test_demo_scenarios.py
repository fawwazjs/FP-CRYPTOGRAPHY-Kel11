"""End-to-end automated verification of all 5 Academic Demonstration Scenarios (Section 14)."""

from __future__ import annotations


def test_scenario_1_normal_transaction(client):
    wallets = {w["name"]: w for w in client.get("/api/wallets").json()}
    alice = wallets["Alice"]
    bob = wallets["Bob"]

    # Step 3: Alice creates a 10 token transaction to Bob
    create_res = client.post(
        "/api/transactions",
        json={
            "sender_wallet_id": alice["id"],
            "receiver_wallet_id": bob["id"],
            "amount": 10,
            "auto_sign": False,
        },
    )
    assert create_res.status_code == 201
    tx = create_res.json()
    assert tx["amount"] == "10"
    assert tx["status"] == "PENDING"

    # Step 4: Sign using Alice's ECC private key
    sign_res = client.post(f"/api/transactions/{tx['id']}/sign")
    assert sign_res.status_code == 200
    assert sign_res.json()["signature"] is not None

    # Step 5-6: Verify using Alice's ECC public key -> VALID
    verify_res = client.post(f"/api/transactions/{tx['id']}/verify")
    assert verify_res.status_code == 200
    assert verify_res.json()["valid"] is True
    assert verify_res.json()["status"] == "VALID"

    # Step 7-8: Include transaction into a new block and append to chain
    mine_res = client.post("/api/blockchain/mine", json={"transaction_ids": [tx["id"]]})
    assert mine_res.status_code == 201
    block = mine_res.json()
    assert block["valid"] is True

    # Step 9-10: Run full blockchain validation -> VALID
    val_res = client.post("/api/blockchain/validate")
    assert val_res.status_code == 200
    assert val_res.json()["valid"] is True
    assert val_res.json()["status"] == "VALID"


def test_scenario_2_transaction_tampering(client):
    txs = client.get("/api/transactions").json()
    alice_tx = next(t for t in txs if t["sender_name"] == "Alice" and t["amount"] == "10")

    res = client.post(
        "/api/attacks/transaction-tampering",
        json={"transaction_id": alice_tx["id"], "tampered_amount": 100},
    )
    assert res.status_code == 200
    data = res.json()
    assert data["original_data"]["amount"] == "10"
    assert data["modified_data"]["amount"] == "100"
    assert data["original_hash"] != data["recalculated_hash"]
    assert data["signature_status"] == "INVALID"
    assert data["detected"] is True


def test_scenario_3_block_tampering(client):
    res = client.post(
        "/api/attacks/block-tampering",
        json={"block_index": 1, "tampered_amount": 250},
    )
    assert res.status_code == 200
    data = res.json()
    assert data["original_hash"] != data["recalculated_hash"]
    assert data["block_status"] == "INVALID"
    assert data["blockchain_status"] == "INVALID"
    assert data["detected"] is True


def test_scenario_4_sender_impersonation(client):
    wallets = {w["name"]: w for w in client.get("/api/wallets").json()}
    res = client.post(
        "/api/attacks/sender-impersonation",
        json={
            "victim_wallet_id": wallets["Alice"]["id"],
            "attacker_wallet_id": wallets["Charlie"]["id"],
            "receiver_wallet_id": wallets["Bob"]["id"],
            "amount": 50,
        },
    )
    assert res.status_code == 200
    data = res.json()
    assert data["original_data"]["claimed_sender"] == "Alice"
    assert data["modified_data"]["actual_signer"] == "Charlie"
    assert data["signature_status"] == "INVALID"
    assert data["detected"] is True


def test_scenario_5_chain_manipulation(client):
    res = client.post(
        "/api/attacks/chain-manipulation",
        json={"block_index": 2},
    )
    assert res.status_code == 200
    data = res.json()
    assert data["block_status"] == "INVALID"
    assert data["blockchain_status"] == "INVALID"
    assert data["detected"] is True

    # Confirm sandbox chain validation identifies Block #2 specifically
    chain_check = client.post("/api/attacks/verify-blockchain").json()
    assert chain_check["chain_validation"]["valid"] is False
    block2_check = chain_check["chain_validation"]["block_results"][2]
    assert block2_check["checks"]["previous_hash_valid"] is False
