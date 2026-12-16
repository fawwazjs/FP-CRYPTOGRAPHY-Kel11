"""Integration tests for all 5 Attack Simulations, Sandbox Reset, and Security Statistics."""

from __future__ import annotations


def test_all_five_attacks_detected_and_live_chain_protected(client):
    # Confirm live chain starts valid
    initial_val = client.post("/api/blockchain/validate").json()
    assert initial_val["valid"] is True

    # Attack 1 — Fake Transaction
    r1 = client.post("/api/attacks/fake-transaction", json={"amount": 50})
    assert r1.status_code == 200
    d1 = r1.json()
    assert d1["detected"] is True
    assert d1["signature_status"] == "INVALID"

    # Interactive verify-transaction on active sandbox
    vtx1 = client.post("/api/attacks/verify-transaction").json()
    assert vtx1["active"] is True
    assert vtx1["verification"]["valid"] is False

    # Attack 2 — Transaction Tampering
    r2 = client.post("/api/attacks/transaction-tampering", json={"tampered_amount": 100})
    assert r2.status_code == 200
    d2 = r2.json()
    assert d2["detected"] is True
    assert d2["signature_status"] == "INVALID"
    assert d2["original_hash"] != d2["recalculated_hash"]

    # Attack 3 — Sender Impersonation
    r3 = client.post("/api/attacks/sender-impersonation", json={"amount": 75})
    assert r3.status_code == 200
    d3 = r3.json()
    assert d3["detected"] is True
    assert d3["signature_status"] == "INVALID"

    # Attack 4 — Block Tampering
    r4 = client.post("/api/attacks/block-tampering", json={"block_index": 1, "tampered_amount": 999})
    assert r4.status_code == 200
    d4 = r4.json()
    assert d4["detected"] is True
    assert d4["block_status"] == "INVALID"
    assert d4["blockchain_status"] == "INVALID"
    assert d4["original_hash"] != d4["recalculated_hash"]

    # Interactive verify-block and verify-blockchain on active sandbox
    vblk = client.post("/api/attacks/verify-block").json()
    assert vblk["active"] is True
    assert vblk["block_validation"]["valid"] is False

    vchain = client.post("/api/attacks/verify-blockchain").json()
    assert vchain["active"] is True
    assert vchain["chain_validation"]["valid"] is False

    # Attack 5 — Chain Manipulation
    r5 = client.post("/api/attacks/chain-manipulation", json={"block_index": 2})
    assert r5.status_code == 200
    d5 = r5.json()
    assert d5["detected"] is True
    assert d5["block_status"] == "INVALID"
    assert d5["blockchain_status"] == "INVALID"

    # Primary live blockchain MUST remain 100% uncorrupted
    live_val = client.post("/api/blockchain/validate").json()
    assert live_val["valid"] is True
    assert live_val["status"] == "VALID"

    # Reset simulation restores sandbox to clean state
    reset_resp = client.post("/api/attacks/reset", json={"clear_logs": False})
    assert reset_resp.status_code == 200
    assert reset_resp.json()["live_blockchain_valid"] is True

    post_reset_chain = client.post("/api/attacks/verify-blockchain").json()
    assert post_reset_chain["active"] is False
    assert post_reset_chain["chain_validation"]["valid"] is True

    # Security Analysis statistics reflect all 5 real simulations
    stats = client.get("/api/security/statistics").json()
    assert stats["total_attack_simulations"] == 5
    assert stats["detected_attacks"] == 5
    assert stats["attack_detection_rate"] == 100.0
    assert stats["blockchain_valid"] is True

    history = client.get("/api/security/attack-history").json()
    assert len(history) == 5

    # Dashboard overview returns live connected data
    dash = client.get("/api/dashboard")
    assert dash.status_code == 200
    assert dash.json()["metrics"]["total_wallets"] >= 3
    assert dash.json()["metrics"]["total_attacks"] == 5


def test_bilingual_id_and_en_api_responses(client):
    info_id = client.get("/api/system/info?lang=id").json()
    info_en = client.get("/api/system/info?lang=en").json()
    assert info_id["language"] == "id"
    assert info_en["language"] == "en"
    assert "iterasi" in info_id["cryptography"]["private_key_encryption"]
    assert "iterations" in info_en["cryptography"]["private_key_encryption"]

    atk_id = client.post("/api/attacks/fake-transaction?lang=id", json={"amount": 20}).json()
    atk_en = client.post("/api/attacks/fake-transaction?lang=en", json={"amount": 20}).json()
    assert atk_id["attack_name"].startswith("Serangan 1")
    assert atk_en["attack_name"].startswith("Attack 1")
    assert atk_id["detected"] is True and atk_en["detected"] is True

