# ECC-Based Lightweight Blockchain with ECDSA Digital Signature & SHA-256 Integrity Verification

> **Language:** [Bahasa Indonesia](./README.md) | **English**

An academic Cryptography project implementing a full-stack lightweight blockchain simulation powered by **Elliptic Curve Cryptography (ECC — NIST P-256 / `SECP256R1`)**, **ECDSA-SHA256 digital signatures**, **SHA-256 hash chaining**, **AES-256-GCM + PBKDF2 encrypted private key storage**, and an interactive **Attack Simulation Playground**.

**Live Public Demo (GitHub Pages):** https://fawwazjs.github.io/FP-CRYPTOGRAPHY-Kel11/ (runs 100% in-browser via the standard Web Crypto API)

---

## Project Overview

This application demonstrates how asymmetric elliptic curve cryptography and cryptographic hash functions protect transaction authenticity and ledger integrity:

- **Wallet Management:** Generates unique `SECP256R1` key pairs ($Q = dG$), displays public keys (PEM, X9.62 Hex, $(Q_x, Q_y)$ coordinates), and encrypts private keys at rest (`PBKDF2-HMAC-SHA256` + `AES-256-GCM`). Private keys are never returned by any API endpoint.
- **Transaction Pipeline:** Enforces deterministic canonical JSON serialization, monotonic sender nonces, SHA-256 transaction hashing, ECDSA-SHA256 signing, and live cryptographic verification with $(r, s)$ scalar inspection.
- **Blockchain Explorer:** Packages verified transactions into SHA-256 hash-linked blocks (`Genesis → Block 1 → Block 2 → ...`) with 4-layer re-verification (Block Hash, Previous Hash, ECDSA Signatures, Structure).
- **Attack Simulation Playground:** Safely runs 5 adversarial attacks (*Fake Transaction*, *Transaction Tampering*, *Sender Impersonation*, *Block Tampering*, *Chain Manipulation*) inside an isolated sandbox with Before vs. After diffs, recalculated hash comparisons, and one-click reset.
- **Security Analysis:** Computes empirical attack detection rates strictly from logged verification runs (`Detected / Total Simulated × 100%`).

For full mathematical foundations, architecture explanations, and empirical test results, see:
- [docs/TECHNICAL_DOCUMENTATION.md](./docs/TECHNICAL_DOCUMENTATION.md)
- [docs/DIAGRAMS.md](./docs/DIAGRAMS.md)

---

## Repository Structure

```text
FP-CRYPTOGRAPHY-Kel11/
├── backend/
│   ├── app/
│   │   ├── main.py              # FastAPI entrypoint + startup seeding
│   │   ├── config.py            # Settings & local vault key management
│   │   ├── database.py          # SQLAlchemy engine & SQLite session
│   │   ├── core/                # Pure cryptographic & blockchain primitives
│   │   │   ├── ecc.py           # SECP256R1 keygen, PEM/Hex, PBKDF2 + AES-256-GCM
│   │   │   ├── ecdsa.py         # ECDSA-SHA256 signing, DER (r, s), verification
│   │   │   ├── hashing.py       # SHA-256 transaction & block hashing
│   │   │   ├── serialization.py # Deterministic canonical JSON & Decimal normalization
│   │   │   └── blockchain.py    # Genesis, block creation, 4-layer chain validator
│   │   ├── models/              # SQLite ORM tables (wallets, transactions, blocks, attack_logs)
│   │   ├── schemas/             # Pydantic v2 request/response models
│   │   ├── services/            # Business logic & isolated Attack SimulationSandbox
│   │   ├── api/                 # REST routers (/api/wallets, /transactions, /blockchain, /attacks)
│   │   └── tests/               # 25 automated unit, integration, and demo scenario tests
│   ├── init_db.py               # Explicit SQLite database initializer
│   ├── .env.example             # Environment variable template
│   └── requirements.txt
├── frontend/
│   ├── src/
│   │   ├── components/layout/   # AppShell, HashViewer, StatusPill
│   │   ├── pages/               # Dashboard, Wallets, Transactions, Explorer, Playground, Security, Settings
│   │   ├── services/api.ts      # Typed REST API client
│   │   ├── types/index.ts       # Shared TypeScript interfaces
│   │   └── utils/format.ts      # Formatting & clipboard utilities
│   ├── package.json
│   └── vite.config.ts
├── docs/
│   ├── TECHNICAL_DOCUMENTATION.md
│   └── DIAGRAMS.md
├── DESIGN.md
└── README.md
```

---

## Prerequisites

- **Python 3.11 or 3.12+** (tested on Python 3.12.16)
- **Node.js 20+ & npm** (tested on Node.js v22.14.0)
- **Git**

---

## Installation

### 1. Backend Setup

```bash
cd backend

# Create virtual environment (using python3.12 or python3)
python3 -m venv .venv
source .venv/bin/activate

# Install dependencies
pip install -r requirements.txt
```

*(Alternatively, with `uv`: `uv venv --python 3.12 .venv && uv pip install --python .venv/bin/python -r requirements.txt`)*

### 2. Frontend Setup

```bash
cd frontend
npm install
```

---

## Environment Configuration

Copy `backend/.env.example` to `backend/.env` if you want to customize settings:

```bash
cp backend/.env.example backend/.env
```

| Variable | Default | Description |
|----------|---------|-------------|
| `DATABASE_URL` | `sqlite:///./blockchain.db` | SQLite database connection URI |
| `VAULT_MASTER_KEY` | Auto-generated in `backend/.vault_key` (`0600`) | Master secret for encrypting demo wallet private keys with PBKDF2 + AES-256-GCM |
| `PBKDF2_ITERATIONS` | `200000` | PBKDF2-HMAC-SHA256 derivation iterations |

---

## Database Initialization

Initialize the SQLite database explicitly (or allow FastAPI to initialize it automatically on first startup):

```bash
cd backend
source .venv/bin/activate
python init_db.py
```

This creates all 5 SQLite tables (`wallets`, `transactions`, `blocks`, `block_transactions`, `attack_logs`) and seeds:
- **Genesis Block (`#0`)**
- **3 Demo Wallets:** `Alice`, `Bob`, `Charlie` (each with a unique SECP256R1 ECC key pair)
- **2 Initial Valid Blocks** (`Block #1`: Alice → Bob 10 TKN; `Block #2`: Bob → Charlie 4.5 TKN)

---

## Running the Application

Open two terminal tabs:

### Terminal 1 — Start Backend (Port `8000`)

```bash
cd backend
source .venv/bin/activate
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

- API Base URL: `http://127.0.0.1:8000`
- Interactive Swagger / OpenAPI Docs: `http://127.0.0.1:8000/docs`

### Terminal 2 — Start Frontend (Port `5173`)

```bash
cd frontend
npm run dev
```

- Web Dashboard URL: `http://localhost:5173` (Vite automatically proxies `/api/*` to `http://127.0.0.1:8000`).

---

## Running Automated Tests

### Backend Test Suite (25 tests)

```bash
cd backend
source .venv/bin/activate
pytest app/tests -v
```

Covers:
- `test_ecc.py` — ECC keypair generation, curve parameter math, serialization, encrypted private key vault
- `test_ecdsa.py` — ECDSA-SHA256 signing/verification, forged signature, impersonation, tampering rejection
- `test_hashing.py` — SHA-256 determinism/avalanche, canonical serialization, block hash recalculation
- `test_blockchain.py` — Genesis block, hash chaining, block tampering & chain manipulation detection
- `test_transactions.py` — Wallet API security (no private key exposure), passphrase enforcement, mining gate
- `test_attacks.py` — All 5 attack simulations, sandbox reset, live DB integrity, security statistics
- `test_demo_scenarios.py` — End-to-end verification of all 5 presentation demonstration scenarios

### Frontend Type-Check & Build Verification

```bash
cd frontend
npm run build
```

---

## Presentation Demo Instructions

1. **Scenario 1 — Normal Transaction:**
   Go to **Transactions** → select **Alice** → **Bob**, amount `10` → click **Create Transaction** → click **Sign** → click **Verify** (observe `VALID` + 6-stage inspector) → click **Create Block** → open **Blockchain Explorer** and click **Validate Entire Chain** (`VALID`).
2. **Scenario 2 — Transaction Tampering (`ATK-02`):**
   Open **Attack Playground** → select **ATK-02 Transaction Tampering** → set tampered amount `100` → click **Run Attack** → inspect Before vs. After amount, mismatched SHA-256 hashes, and `ECDSA: INVALID`.
3. **Scenario 3 — Block Tampering (`ATK-04`):**
   Select **ATK-04 Block Tampering** on `Block #1` → click **Run Attack** → compare Original vs. Recalculated `block_hash`, then click **Verify Block** and **Verify Entire Blockchain**.
4. **Scenario 4 — Sender Impersonation (`ATK-03`):**
   Select **ATK-03 Sender Impersonation** (Claimed: `Alice`, Actual Signer: `Charlie`) → click **Run Attack** → observe signature rejected under Alice's public key.
5. **Scenario 5 — Chain Manipulation (`ATK-05`):**
   Select **ATK-05 Chain Manipulation** on `Block #2` → click **Run Attack** → observe `previous_hash` mismatch breaks the chain while embedded tx signatures remain valid. Click **Reset Simulation**, then open **Security Analysis** to show the live empirical **Attack Detection Rate**.

---

## REST API Reference

| Group | Method | Endpoint | Purpose |
|-------|--------|----------|---------|
| **Wallets** | `POST` | `/api/wallets` | Generate new SECP256R1 wallet (encrypted private key) |
| | `GET` | `/api/wallets` | List all wallets (public metadata only) |
| | `GET` | `/api/wallets/{wallet_id}` | Get wallet detail |
| | `GET` | `/api/wallets/{wallet_id}/public-key` | Export PEM/X9.62 public key & NIST P-256 curve params |
| **Transactions** | `POST` | `/api/transactions` | Create canonical transaction with monotonic nonce |
| | `GET` | `/api/transactions` | List all transactions |
| | `GET` | `/api/transactions/{tx_id}` | Inspect 6-stage cryptographic transaction detail |
| | `POST` | `/api/transactions/{tx_id}/sign` | Sign transaction with sender's private key (ECDSA-SHA256) |
| | `POST` | `/api/transactions/{tx_id}/verify` | Cryptographically verify hash & ECDSA signature |
| **Blockchain** | `GET` | `/api/blockchain` | Full blockchain + live validation report |
| | `GET` | `/api/blockchain/blocks` | List all blocks |
| | `GET` | `/api/blockchain/blocks/{block_id}` | Inspect single block by index or UUID |
| | `POST` | `/api/blockchain/blocks/{block_id}/validate` | Validate single block across all 4 checks |
| | `POST` | `/api/blockchain/mine` | Mine cryptographically verified transactions into a new block |
| | `POST` | `/api/blockchain/validate` | Full chain SHA-256 & ECDSA re-verification |
| **Attacks** | `POST` | `/api/attacks/fake-transaction` | Simulate ATK-01 Fake Transaction |
| | `POST` | `/api/attacks/transaction-tampering` | Simulate ATK-02 Transaction Tampering |
| | `POST` | `/api/attacks/sender-impersonation` | Simulate ATK-03 Sender Impersonation |
| | `POST` | `/api/attacks/block-tampering` | Simulate ATK-04 Block Tampering |
| | `POST` | `/api/attacks/chain-manipulation` | Simulate ATK-05 Chain Manipulation |
| | `POST` | `/api/attacks/verify-transaction` | Verify active sandbox transaction |
| | `POST` | `/api/attacks/verify-block` | Verify active sandbox block |
| | `POST` | `/api/attacks/verify-blockchain` | Verify active sandbox blockchain |
| | `POST` | `/api/attacks/reset` | Clear sandbox simulation & verify intact primary ledger |
| **Security & System** | `GET` | `/api/security/statistics` | Empirical attack detection rate & ledger stats |
| | `GET` | `/api/security/attack-history` | Recorded attack simulation audit log |
| | `GET` | `/api/dashboard` | Live aggregated dashboard metrics & chart series |
| | `GET` | `/api/system/info` | Curve parameters, cryptographic stack, and limitations |
| | `POST` | `/api/system/reset-demo` | Reset database cleanly to initial demo state |

---

## Security Notes & Scope Limitations

- All elliptic curve and signature operations use the audited Python `cryptography` library (`SECP256R1` + `ECDSA(SHA256)`), never custom/homemade ECDSA math.
- Private keys are encrypted with `PBKDF2-HMAC-SHA256` + `AES-256-GCM` and are never exposed via HTTP APIs or stored in plaintext.
- **Academic Scope:** This is a single-node local blockchain simulation designed for cryptography education. It does **not** implement P2P networking, Proof of Work/Stake consensus, distributed double-spend prevention, 51% attack defense, or transaction payload encryption (ECDSA provides authentication and integrity, not confidentiality).
