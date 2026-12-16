# System Architecture & Cryptographic Flow Diagrams

> **Language:** [Bahasa Indonesia](./DIAGRAMS.md) | **English**

All diagrams below reflect the actual implementation in `backend/app/` and `frontend/src/`.

---

## 1. System Architecture Diagram

```mermaid
flowchart TD
    subgraph Client["Frontend — React + TypeScript + Vite + Tailwind v4"]
        UI_Dash["Dashboard"]
        UI_Wal["Wallet Management"]
        UI_Tx["Transaction Pipeline"]
        UI_Exp["Blockchain Explorer"]
        UI_Atk["Attack Playground"]
        UI_Sec["Security Analysis"]
        UI_Set["Settings / About"]
        API_Client["REST API Client (src/services/api.ts)"]
        UI_Dash & UI_Wal & UI_Tx & UI_Exp & UI_Atk & UI_Sec & UI_Set --> API_Client
    end

    subgraph Server["Backend — FastAPI (Python 3.12)"]
        Router["REST Routers (/api/wallets, /api/transactions, /api/blockchain, /api/attacks, /api/security)"]
        subgraph Services["Service Layer"]
            WS["wallet_service"]
            TS["transaction_service"]
            BS["blockchain_service"]
            VS["validation_service"]
            AS["attack_service + Isolated SimulationSandbox"]
        end
        subgraph Core["Cryptography & Blockchain Core"]
            ECC["core/ecc.py (SECP256R1 + PBKDF2 + AES-256-GCM)"]
            ECDSA["core/ecdsa.py (ECDSA-SHA256 DER)"]
            HASH["core/hashing.py (SHA-256)"]
            SER["core/serialization.py (Canonical JSON)"]
            BC["core/blockchain.py (Chain Validation Engine)"]
        end
    end

    DB[("SQLite Database\nwallets | transactions | blocks\nblock_transactions | attack_logs")]

    API_Client <-->|"HTTP / JSON"| Router
    Router --> WS & TS & BS & VS & AS
    WS --> ECC
    TS --> ECC & ECDSA & HASH & SER & BC
    BS --> HASH & SER & BC
    VS --> BC
    AS --> ECC & ECDSA & HASH & BC
    WS & TS & BS & VS & AS <--> DB
```

---

## 2. ECC Key Generation Flow

```mermaid
flowchart LR
    A["Request: Create Wallet\n(name, optional passphrase)"] --> B["OS CSPRNG\nec.generate_private_key(SECP256R1)"]
    B --> C["Private Scalar d\n1 <= d <= n - 1"]
    C --> D["Scalar Multiplication\nQ = dG on NIST P-256"]
    D --> E["Public Key Q = (Qx, Qy)\nExport PEM + X9.62 Hex"]
    E --> F["Derive Wallet Address\necc1 || SHA256(uncompressed_Q)[:40]"]
    C --> G["Serialize PKCS#8 DER"]
    G --> H["PBKDF2-HMAC-SHA256\n(200,000 iterations, 16B random salt)"]
    H --> I["AES-256-GCM Encryption\n(12B random nonce + AAD)"]
    I --> J[("Store encrypted_private_key + Public Key\nin SQLite wallets table")]
    F --> J
    J --> K["API Response\nPublic Key & Address ONLY\n(Private Key NEVER exposed)"]
```

---

## 3. ECDSA Signing and Verification Flow

```mermaid
sequenceDiagram
    participant User as Alice (Sender)
    participant API as FastAPI Backend
    participant Vault as Encrypted Key Vault
    participant Crypto as core/ecdsa.py (SECP256R1)
    participant Verifier as Public Key Verifier

    User->>API: POST /api/transactions (sender, receiver, amount)
    API->>API: Increment monotonic nonce & build canonical JSON
    API->>API: Compute transaction_hash = SHA256(canonical_json)
    User->>API: POST /api/transactions/{id}/sign
    API->>Vault: Decrypt private scalar d in memory (PBKDF2 + AES-256-GCM)
    Vault-->>API: EllipticCurvePrivateKey (ephemeral in memory)
    API->>Crypto: sign(canonical_bytes, ECDSA(SHA256))
    Note over Crypto: Single SHA-256 digest z -> random k -> R=kG -> r=Rx mod n -> s=k^-1(z+rd) mod n
    Crypto-->>API: ASN.1 DER hex signature (r, s)
    API-->>User: Transaction updated (status = SIGNED)

    User->>API: POST /api/transactions/{id}/verify
    API->>API: Reconstruct canonical JSON & recalculate SHA-256 hash
    API->>Verifier: verify(sender_public_key_Q, canonical_bytes, DER_sig)
    Note over Verifier: u1=z*s^-1 mod n, u2=r*s^-1 mod n, check (u1*G + u2*Q).x mod n == r
    alt Hash matches AND ECDSA valid
        Verifier-->>API: VALID
    else Tampered data OR wrong key OR forged signature
        Verifier-->>API: INVALID (Rejected)
    end
```

---

## 4. Transaction Lifecycle Diagram

```mermaid
stateDiagram-v2
    [*] --> PENDING: POST /api/transactions (nonce++, canonical JSON, SHA-256)
    PENDING --> SIGNED: POST /api/transactions/{id}/sign (ECDSA private key)
    SIGNED --> VALID: POST /api/transactions/{id}/verify (ECDSA public key passes)
    SIGNED --> INVALID: Verification fails
    PENDING --> VALID: Created with auto_sign=true (sign + verify)
    VALID --> MINED: POST /api/blockchain/mine (cryptographic re-verification gate)
    SIGNED --> MINED: POST /api/blockchain/mine (verified on inclusion)
    INVALID --> [*]: Rejected from block inclusion
    MINED --> [*]: Immutable member of SHA-256 linked Block
```

---

## 5. Blockchain Structure Diagram

```mermaid
flowchart LR
    subgraph B0["Genesis Block (#0)"]
        G_Idx["index: 0"]
        G_Prev["previous_hash: 0000...0000"]
        G_Txs["transactions: []"]
        G_Hash["block_hash: SHA256(B0)"]
    end

    subgraph B1["Block #1"]
        B1_Idx["index: 1"]
        B1_Prev["previous_hash: B0.block_hash"]
        B1_Txs["transactions: [Tx1 (ECDSA signed)]"]
        B1_Hash["block_hash: SHA256(B1)"]
    end

    subgraph B2["Block #2"]
        B2_Idx["index: 2"]
        B2_Prev["previous_hash: B1.block_hash"]
        B2_Txs["transactions: [Tx2 (ECDSA signed)]"]
        B2_Hash["block_hash: SHA256(B2)"]
    end

    G_Hash -->|"Hash Pointer"| B1_Prev
    B1_Hash -->|"Hash Pointer"| B2_Prev
```

---

## 6. Blockchain Validation Flow

```mermaid
flowchart TD
    Start["POST /api/blockchain/validate"] --> Load["Load all blocks ordered by block_index ASC\n+ public_key_pem map by wallet address"]
    Load --> Loop["For each block i = 0 .. N-1"]
    Loop --> CheckD["D. Structure Check\nRequired fields, index == i, 64-hex hashes, ISO timestamp"]
    CheckD --> CheckA["A. Block Hash Check\nRecalculate SHA256(canonical_block_data)\nCompare vs stored block_hash"]
    CheckA --> CheckB["B. Previous Hash Check\nGenesis: prev == 64 zeros\nBlock i > 0: prev == Block(i-1).block_hash\nAND prev == Block(i-1).recalculated_hash"]
    CheckB --> CheckC["C. Transaction Signature Check\nFor every tx in block:\n1. Recalculate SHA256(canonical_tx)\n2. ECDSA.Verify(sender_Q, canonical_tx, sig)"]
    CheckC --> More{"More blocks?"}
    More -- Yes --> Loop
    More -- No --> Eval{"All 4 checks passed\nfor all blocks?"}
    Eval -- Yes --> Valid["Status: VALID\n(0 errors)"]
    Eval -- No --> Invalid["Status: INVALID\n(Report exact block_index, tx_id, and hash diffs)"]
```

---

## 7. Attack Simulation Flow

```mermaid
flowchart TD
    Select["User selects Attack (ATK-01 .. ATK-05)\nin Attack Playground"] --> Clone["Clone live SQLite blockchain & wallets\ninto isolated in-memory SimulationSandbox"]
    Clone --> Inject{"Inject Adversarial Mutation"}
    Inject -->|"ATK-01"| A1["Fake Transaction\n(Forged DER signature)"]
    Inject -->|"ATK-02"| A2["Transaction Tampering\n(Modify amount after signing)"]
    Inject -->|"ATK-03"| A3["Sender Impersonation\n(Sign Alice's tx with Charlie's key)"]
    Inject -->|"ATK-04"| A4["Block Tampering\n(Mutate tx inside mined block)"]
    Inject -->|"ATK-05"| A5["Chain Manipulation\n(Alter block.previous_hash)"]

    A1 & A2 & A3 & A4 & A5 --> Verify["Execute Real Core Validator\n(SHA-256 Recalculation + ECDSA Verify)"]
    Verify --> Log[("Persist Experiment to attack_logs\n(Before/After data, hashes, detected=true)")]
    Log --> UI["Render Before vs After Diff\n+ INVALID Security Badges"]
    UI --> Reset["Reset Simulation\nClears Sandbox; Primary DB 100% Intact"]
```

---

## 8. Database Entity Relationship Diagram (ERD)

```mermaid
erDiagram
    WALLETS {
        string id PK
        string name UK
        string address UK
        string curve
        text public_key_pem
        text public_key_hex
        string public_key_compressed_hex
        string public_key_x
        string public_key_y
        text encrypted_private_key
        boolean uses_custom_passphrase
        integer nonce_counter
        datetime created_at
    }

    TRANSACTIONS {
        string id PK
        string sender_wallet_id FK
        string receiver_wallet_id FK
        string amount
        string timestamp
        integer nonce
        text canonical_data
        string transaction_hash
        text signature
        string status
        datetime created_at
    }

    BLOCKS {
        string id PK
        integer block_index UK
        string timestamp
        string previous_hash
        string block_hash UK
        datetime created_at
    }

    BLOCK_TRANSACTIONS {
        string block_id PK,FK
        string transaction_id PK,FK
        integer position
    }

    ATTACK_LOGS {
        string id PK
        string attack_type
        string attack_name
        string target_type
        string target_id
        text description
        text original_data
        text modified_data
        string original_hash
        string recalculated_hash
        string signature_status
        string block_status
        string blockchain_status
        boolean expected_detection
        boolean detected
        text result
        datetime timestamp
    }

    WALLETS ||--o{ TRANSACTIONS : "sends (sender_wallet_id)"
    WALLETS ||--o{ TRANSACTIONS : "receives (receiver_wallet_id)"
    BLOCKS ||--o{ BLOCK_TRANSACTIONS : "contains"
    TRANSACTIONS ||--o| BLOCK_TRANSACTIONS : "included_in"
```
