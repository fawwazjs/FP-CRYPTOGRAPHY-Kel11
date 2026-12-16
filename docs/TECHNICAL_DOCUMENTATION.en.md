# Technical & Academic Documentation

> **Language:** [Bahasa Indonesia](./TECHNICAL_DOCUMENTATION.md) | **English**

**Project Title:** Design and Implementation of an ECC-Based Lightweight Blockchain with ECDSA Digital Signature and SHA-256 Integrity Verification

**Companion Diagrams:** See [docs/DIAGRAMS.md](./DIAGRAMS.md) for all 8 Mermaid architectural, cryptographic, validation, attack, and database ERD diagrams.

---

## 1. Project Overview

This project designs, implements, tests, and documents a local **lightweight blockchain simulation** built specifically for academic cryptography study. The system demonstrates how two foundational cryptographic primitives work together to secure digital ledgers:

1. **Elliptic Curve Cryptography (ECC)** with **ECDSA (Elliptic Curve Digital Signature Algorithm)** over **NIST P-256 (`SECP256R1`)** for **transaction authentication**, **identity binding**, **non-repudiation**, and **payload integrity**.
2. **SHA-256 (FIPS 180-4)** with **canonical deterministic serialization** for **transaction hashing**, **block hashing**, and **cryptographic hash chaining (`previous_hash`)** across the ledger.

The application comprises a modular FastAPI backend (Python 3.12 + SQLAlchemy + SQLite + Python `cryptography`) and an interactive dark-theme React + TypeScript + Tailwind CSS dashboard featuring an isolated **Attack Simulation Playground** that allows live execution and inspection of 5 adversarial attack vectors without corrupting the primary database.

---

## 2. Background and Problem Statement

Digital ledgers must guarantee two independent security properties:

- **Transaction Authenticity:** Only the legitimate owner of a wallet should be able to authorize a transfer from that wallet, and any post-signing alteration to amount, receiver, nonce, or timestamp must be detectable.
- **Historical Ledger Integrity:** Once validated transactions are committed into a block, any retroactive modification to a block's contents or chain pointers must be detectable by any verifier recalculating hashes from scratch.

Traditional public-key systems such as RSA require **3072-bit keys** to achieve 128-bit symmetric security equivalence (comparable to AES-128). In lightweight, storage-constrained, or high-throughput ledger environments, large keys and signatures increase storage and bandwidth costs. **ECC achieves equivalent 128-bit security with only 256-bit keys (a 1:12 key-size ratio compared to RSA-3072)**, making ECC + ECDSA the dominant standard for modern blockchain authentication.

---

## 3. Project Objectives

1. Implement mathematically and technically sound ECC key generation ($Q = dG$) using `SECP256R1` via an audited cryptographic library (`cryptography`).
2. Protect private keys at rest via PBKDF2-HMAC-SHA256 key derivation and AES-256-GCM authenticated encryption, never exposing private keys through any API endpoint.
3. Implement canonical deterministic JSON serialization, SHA-256 hashing, and ECDSA-SHA256 signing/verification without double hashing.
4. Build a lightweight blockchain engine with Genesis Block initialization, hash-linked block creation, and 4-layer cryptographic chain validation.
5. Provide an interactive **Attack Simulation Playground** (5 attacks) and **Security Analysis** dashboard computing empirical detection metrics from real verification runs.
6. Verify every module and demonstration scenario via automated `pytest` suites.

---

## 4. Scope and Limitations

This project is an **academic local single-node simulation**. Its scope is intentionally focused on transaction authentication (ECDSA) and block/chain integrity verification (SHA-256). It does **not** implement distributed peer-to-peer networking, consensus protocols (PoW/PoS/BFT), smart contracts, or real cryptocurrency economics. Full limitations are enumerated explicitly in Section 18.

---

## 5. Theoretical Foundation of ECC

Following the abstract algebra foundations in *Bahan Kuliah Kriptografi: Elliptic Curve Cryptography (Bagian 1 & 2)* (Rinaldi Munir, STEI ITB):

### 5.1. Group and Abelian Group
An algebraic structure $\langle G, * \rangle$ is a **group** if it satisfies four axioms for all $a, b, c \in G$:
1. **Closure:** $a * b \in G$.
2. **Associativity:** $a * (b * c) = (a * b) * c$.
3. **Identity element:** $\exists e \in G$ such that $a * e = e * a = a$.
4. **Inverse element:** $\forall a \in G, \exists a' \in G$ such that $a * a' = a' * a = e$.

If commutativity ($a * b = b * a$) also holds, the group is an **Abelian group**.

### 5.2. Field and Finite Field (Galois Field)
A **field** $\langle F, +, \cdot \rangle$ is an algebraic structure where $\langle F, + \rangle$ is an Abelian group, $\langle F \setminus \{0\}, \cdot \rangle$ is an Abelian group, and multiplication distributes over addition. A **finite field** (or **Galois Field**, $GF(p^m)$) contains a finite number of elements. When $m = 1$ and $p$ is prime, $GF(p) = \mathbb{F}_p = \{0, 1, \dots, p - 1\}$ with arithmetic performed modulo $p$.

---

## 6. Elliptic Curve over Finite Field $\mathbb{F}_p$

Over real numbers $\mathbb{R}$, floating-point rounding causes precision loss unsuitable for cryptography. Therefore, ECC defines elliptic curves over the prime finite field $\mathbb{F}_p$ ($GF(p)$) using the short Weierstrass equation:

$$E(\mathbb{F}_p): \quad y^2 \equiv x^3 + ax + b \pmod p$$

subject to the non-singularity condition (discriminant $\neq 0$):

$$4a^3 + 27b^2 \not\equiv 0 \pmod p$$

Together with the special **point at infinity** $\mathcal{O}$ (the additive identity element), the set of points $E(\mathbb{F}_p) \cup \{\mathcal{O}\}$ forms a finite **Abelian group** under elliptic curve point addition $+$.

### Curve Parameters Used in This System (`SECP256R1` / NIST P-256)
All cryptographic operations in this project consistently use **NIST P-256 (`SECP256R1`)**:
- **Prime modulus $p$:** `0xffffffff00000001000000000000000000000000ffffffffffffffffffffffff` ($2^{256} - 2^{224} + 2^{192} + 2^{96} - 1$)
- **Coefficient $a$:** $p - 3 \equiv -3 \pmod p$
- **Coefficient $b$:** `0x5ac635d8aa3a93e7b3ebbd55769886bc651d06b0cc53b0f63bce3c3e27d2604b`
- **Base / Generator Point $G = (G_x, G_y)$:**
  - $G_x =$ `0x6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296`
  - $G_y =$ `0x4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5`
- **Order of $G$ ($n$):** `0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551`
- **Cofactor $h$:** `1`

### Key Size Advantage (NIST Guidelines)
| ECC Key Size (bits) | Equivalent RSA Key Size (bits) | Key Size Ratio | Symmetric Security (AES) |
|---------------------|--------------------------------|----------------|--------------------------|
| 163 | 1024 | 1 : 6 | 80-bit |
| **256 (SECP256R1)** | **3072** | **1 : 12** | **128-bit** |
| 384 | 7680 | 1 : 20 | 192-bit |
| 512 | 15360 | 1 : 30 | 256-bit |

---

## 7. ECC Key Generation & Group Operations

### 7.1. Point Addition ($P + Q = R$, where $P \neq Q$ and $P \neq -Q$)
Given $P = (x_P, y_P)$ and $Q = (x_Q, y_Q)$ on $E(\mathbb{F}_p)$:

$$\lambda = (y_Q - y_P)(x_Q - x_P)^{-1} \bmod p$$
$$x_R = (\lambda^2 - x_P - x_Q) \bmod p$$
$$y_R = (\lambda(x_P - x_R) - y_P) \bmod p$$

If $Q = -P = (x_P, -y_P \bmod p)$, then $P + (-P) = \mathcal{O}$.

### 7.2. Point Doubling ($P + P = 2P = R$, where $y_P \neq 0$)
Using the tangent line at $P = (x_P, y_P)$:

$$\lambda = (3x_P^2 + a)(2y_P)^{-1} \bmod p$$
$$x_R = (\lambda^2 - 2x_P) \bmod p$$
$$y_R = (\lambda(x_P - x_R) - y_P) \bmod p$$

If $y_P = 0$, the tangent is vertical and $2P = \mathcal{O}$.

### 7.3. Scalar Multiplication ($Q = dG$)
Scalar multiplication computes $dG = \underbrace{G + G + \dots + G}_{d\text{ times}}$ efficiently in $O(\log_2 d)$ group operations via the **double-and-add** algorithm.

- **Private Key:** A cryptographically random integer $d \in [1, n - 1]$ generated via the OS CSPRNG (`ec.generate_private_key(ec.SECP256R1())`).
- **Public Key:** The elliptic curve point $Q = (x_Q, y_Q) = dG$.

### 7.4. Elliptic Curve Discrete Logarithm Problem (ECDLP)
Computing $Q = dG$ from $d$ and $G$ is fast (milliseconds). Conversely, given $G$ and $Q$, recovering the private scalar $d$ requires solving the **ECDLP**. For a 256-bit curve like `SECP256R1`, the best known generic algorithm (Pollard's Rho) requires approximately $\sqrt{\pi n / 2} \approx 2^{128}$ elliptic curve operations—computationally infeasible with current classical hardware.

### 7.5. Private Key Encryption at Rest
In `backend/app/core/ecc.py`, the private key is serialized to PKCS#8 DER bytes and immediately encrypted using:
- **KDF:** `PBKDF2-HMAC-SHA256` (200,000 iterations, random 16-byte salt)
- **Cipher:** `AES-256-GCM` (random 12-byte nonce, AAD = `"SECP256R1"`)

Only the JSON ciphertext envelope is stored in SQLite (`wallets.encrypted_private_key`). Decryption occurs strictly in memory inside `wallet_service.unlock_private_key_for_signing()` during ECDSA signing.

---

## 8. ECDSA Signing and Verification

Implemented in `backend/app/core/ecdsa.py` using `cryptography`'s `ec.ECDSA(hashes.SHA256())`.

### 8.1. Canonical Pre-Signature Message
Before signing, `backend/app/core/serialization.py` constructs a deterministic compact sorted-key UTF-8 JSON string excluding `signature` and `transaction_hash`:

```json
{"amount":"10","nonce":1,"receiver":"ecc1...","sender":"ecc1...","timestamp":"2026-12-16T06:00:00Z"}
```

Numeric amounts are normalized via `Decimal` so `10`, `10.0`, and `"10.00"` produce the identical canonical string `"10"`.

### 8.2. ECDSA Signing Algorithm
Given canonical message bytes $m$ and private key $d$:
1. Compute digest $z = \text{SHA-256}(m)$ (computed **once** inside `private_key.sign(m, ec.ECDSA(hashes.SHA256()))` — avoiding double hashing).
2. Select a cryptographically secure ephemeral scalar $k \in [1, n - 1]$.
3. Compute curve point $R = (x_R, y_R) = kG$.
4. Set $r = x_R \bmod n$ (retry if $r = 0$).
5. Compute $s = k^{-1}(z + r \cdot d) \bmod n$ (retry if $s = 0$).
6. Encode $(r, s)$ in **ASN.1 DER** format and store as lowercase hexadecimal.

### 8.3. ECDSA Verification Algorithm
Given canonical message bytes $m$, signature $(r, s)$, and sender's public key $Q$:
1. Confirm $1 \le r, s \le n - 1$.
2. Recompute $z = \text{SHA-256}(m)$.
3. Compute $w = s^{-1} \bmod n$.
4. Compute $u_1 = z \cdot w \bmod n$ and $u_2 = r \cdot w \bmod n$.
5. Compute elliptic curve point $P = (x_P, y_P) = u_1 G + u_2 Q$.
6. Accept the signature as **VALID** if and only if $P \neq \mathcal{O}$ and $x_P \bmod n = r$.

Proof of correctness:
$$u_1 G + u_2 Q = z s^{-1} G + r s^{-1} (dG) = (z + rd) s^{-1} G = (z + rd)(k(z + rd)^{-1}) G = kG = R$$

---

## 9. SHA-256 Hashing

SHA-256 (FIPS 180-4) produces a fixed 256-bit (64-hex-character) digest with pre-image resistance, second pre-image resistance, collision resistance, and the **avalanche effect** (a 1-bit input change flips roughly half of output bits).

In `backend/app/core/hashing.py`, SHA-256 serves four roles:
1. **Wallet Address Derivation:** `ecc1` + first 40 hex chars of `SHA256(uncompressed_public_key_bytes)`.
2. **Transaction Hashing:** `transaction_hash = SHA256(canonical_transaction_json)` and deterministic `transaction_id = "tx_" + transaction_hash[:16]`.
3. **Block Hashing:** `block_hash = SHA256(canonical_block_json)` covering `index`, `timestamp`, `previous_hash`, and the ordered list of complete canonical transaction records.
4. **Integrity Chaining:** Each block stores `previous_hash = prior_block.block_hash`.

---

## 10. Blockchain Structure

Implemented in `backend/app/core/blockchain.py`:

- **Genesis Block (`index = 0`):** Anchored with `previous_hash = "0" * 64` and `transactions = []`.
- **Subsequent Blocks (`index >= 1`):** Contain one or more cryptographically verified transactions (`status` promoted to `MINED`), linked via `previous_hash` to block `index - 1`.
- **4-Layer Full Chain Validation (`validate_chain`):**
  - **A. Block Hash Validation:** Recomputes `SHA256(canonical_block_data)` from actual stored block and transaction data and compares against stored `block_hash`.
  - **B. Previous Hash Validation:** Verifies `block.previous_hash` matches both the stored AND recalculated `block_hash` of `block[i - 1]`.
  - **C. Transaction Signature Validation:** Recomputes canonical JSON and SHA-256 hash for every embedded transaction and cryptographically verifies its ECDSA signature with the sender's public key.
  - **D. Block Structure Validation:** Checks required fields, monotonic sequential indices, 64-hex digest format, and non-empty ISO-8601 timestamps.

---

## 11. System Architecture

The system follows clean layered separation of concerns (see Diagram 1 in [docs/DIAGRAMS.md](./DIAGRAMS.md)):
- **Cryptography & Blockchain Core (`backend/app/core/`):** Pure stateless primitives (`ecc.py`, `ecdsa.py`, `hashing.py`, `serialization.py`, `blockchain.py`) reusable by both live APIs and the attack sandbox.
- **Persistence Layer (`backend/app/models/`, `database.py`):** SQLAlchemy 2.0 ORM backed by SQLite.
- **Service Layer (`backend/app/services/`):** Encapsulates wallet vaulting, monotonic nonce issuance, transaction signing/verification, atomic block mining, and the thread-safe `SimulationSandbox`.
- **REST API Layer (`backend/app/api/`):** FastAPI routers with Pydantic v2 validation and Swagger/OpenAPI docs.
- **Interactive Frontend (`frontend/src/`):** React 18 + TypeScript + Vite + Tailwind CSS v4 + Recharts + Lucide Icons styled in a nocturnal financial-terminal dark theme (`DESIGN.md`).

---

## 12. Database Design

SQLite hosts five normalized tables (see Diagram 8 ERD in [docs/DIAGRAMS.md](./DIAGRAMS.md)):
1. `wallets` — identity, public key encodings (PEM, X9.62 uncompressed/compressed hex, $(x, y)$), `encrypted_private_key`, and monotonic `nonce_counter`.
2. `transactions` — sender/receiver FKs, normalized `amount`, `timestamp`, `nonce`, `canonical_data`, `transaction_hash`, DER `signature`, and lifecycle `status`.
3. `blocks` — `block_index`, `timestamp`, `previous_hash`, `block_hash`.
4. `block_transactions` — ordered join table linking blocks to included transactions (`block_id`, `transaction_id`, `position`).
5. `attack_logs` — complete audit trail of simulated attacks (`attack_type`, `original_data`, `modified_data`, `original_hash`, `recalculated_hash`, status badges, `expected_detection`, `detected`).

All fields required to recalculate every transaction hash, ECDSA signature, and block hash from scratch are stored persistently; validation never trusts cached status columns.

---

## 13. Application Workflow

1. **Wallet Creation:** User creates a wallet (or uses pre-seeded Alice, Bob, Charlie). The backend generates a SECP256R1 key pair, encrypts $d$ with PBKDF2 + AES-256-GCM, and returns only public identity metadata.
2. **Transaction Creation:** User chooses sender, receiver, and amount. Backend increments sender's monotonic `nonce_counter`, builds canonical JSON, computes `transaction_hash`, and stores a `PENDING` transaction.
3. **ECDSA Signing:** Backend decrypts sender's private key in memory, signs canonical JSON with ECDSA-SHA256, and stores the DER hex signature (`SIGNED`).
4. **ECDSA Verification:** Backend recalculates canonical JSON and SHA-256 hash and verifies the signature with sender's public key (`VALID` / `INVALID`).
5. **Block Creation (Mining):** Only transactions passing live cryptographic re-verification can be packaged into a new block linked to the current tip (`MINED`).
6. **Blockchain Exploration & Validation:** Users traverse `Genesis → Block 1 → Block 2 → ...` and invoke per-block or full-chain re-verification at any time.

---

## 14. Attack Simulation Methodology

To allow safe, repeatable adversarial testing without damaging the primary ledger, `backend/app/services/attack_service.py` clones the live SQLite chain and wallet public keys into an isolated in-memory `SimulationSandbox` before injecting each attack:

| Code | Attack Type | Adversarial Action | Target Cryptographic Defense |
|------|-------------|--------------------|------------------------------|
| **ATK-01** | Fake Transaction | Fabricate tx claiming Alice as sender with a forged ASN.1 DER signature | ECDSA verification (`u1*G + u2*Q`) rejects forged $(r, s)$ |
| **ATK-02** | Transaction Tampering | Modify amount (`10 → 100`) on a valid signed transaction without re-signing | SHA-256 hash mismatch + ECDSA verification fails |
| **ATK-03** | Sender Impersonation | Claim Alice as sender, sign canonical payload with Charlie's private key | ECDSA verification against Alice's public key $Q_{\text{Alice}}$ fails |
| **ATK-04** | Block Tampering | Mutate embedded transaction amount inside a confirmed block | Recalculated `block_hash` ≠ stored `block_hash` + tx ECDSA fails |
| **ATK-05** | Chain Manipulation | Alter `previous_hash` on a mined block (e.g., Block #2) | Hash pointer mismatch (`previous_hash` ≠ prior `block_hash`) + `block_hash` mismatch |

Every simulation logs its before/after data, hashes, and actual verification outcome to `attack_logs`. Clicking **Reset Simulation** clears the active sandbox while confirming the live SQLite blockchain remained `VALID`.

---

## 15. Testing Scenarios

Automated verification is organized into 6 `pytest` modules covering unit tests, API integration tests, and all 5 presentation demonstration scenarios:

1. `test_ecc.py` — Key generation, uniqueness, PEM/X9.62 serialization roundtrip, AES-256-GCM + PBKDF2 encryption/decryption & wrong-passphrase rejection, generator point $G \in E(\mathbb{F}_p)$ curve check.
2. `test_ecdsa.py` — Valid signing/verification, forged DER & malformed hex rejection, sender impersonation rejection, post-signing payload tampering rejection.
3. `test_hashing.py` — SHA-256 determinism & avalanche effect, canonical Decimal amount normalization (`10` == `10.0` == `"10.00"`), transaction hash & block hash recalculation consistency.
4. `test_blockchain.py` — Genesis creation, multi-block hash chaining, block tampering detection, previous_hash manipulation detection, empty-block & tampered-tx rejection.
5. `test_transactions.py` — Zero private-key leakage across wallet APIs, custom-passphrase wallet enforcement (HTTP 401 on wrong passphrase), rejection of unsigned tx mining (HTTP 400), end-to-end create → sign → verify → mine → validate flow.
6. `test_attacks.py` & `test_demo_scenarios.py` — All 5 attacks (ATK-01 through ATK-05), interactive sandbox verification endpoints, sandbox reset, live DB preservation, empirical security statistics, and all 5 exact academic demonstration scenarios.

---

## 16. Testing Results

All results below are taken directly from actual local execution on this repository (Python 3.12.16, `pytest 8.3.4`, `cryptography 44.0.0`, Node v22.14.0, Vite 6.4.6):

### 16.1. Automated Test Suite Summary
- **Command:** `backend/.venv/bin/pytest backend/app/tests -v`
- **Result:** **25 passed, 0 failed** (execution time: **9.67s**).

| Test Suite | Tests | Passed | Failed | Key Verification |
|------------|-------|--------|--------|------------------|
| `test_ecc.py` | 5 | 5 | 0 | SECP256R1 keygen, $G$ on curve, PEM/Hex roundtrip, AES-256-GCM encryption |
| `test_ecdsa.py` | 4 | 4 | 0 | Valid sign/verify, forged sig rejected, impersonation rejected, tampering rejected |
| `test_hashing.py` | 4 | 4 | 0 | SHA-256 determinism/avalanche, canonical normalization, block hash consistency |
| `test_blockchain.py` | 4 | 4 | 0 | Genesis + linked blocks valid; block & chain tampering detected |
| `test_transactions.py` | 2 | 2 | 0 | Zero private key exposure, custom passphrase 401/200, unsigned mining rejected (400) |
| `test_attacks.py` | 1 | 1 | 0 | All 5 attacks detected (5/5 = **100.0%**), live DB intact, reset clean |
| `test_demo_scenarios.py` | 5 | 5 | 0 | All 5 academic presentation scenarios verified end-to-end |
| **Total** | **25** | **25** | **0** | **100% Pass Rate** |

### 16.2. Empirical Attack Detection Metrics
From `test_attacks.py` executing all 5 attack vectors against the real ECDSA/SHA-256 validation engine:
- **Total Simulated Attacks:** 5
- **Detected Attacks:** 5
- **Undetected Attacks:** 0
- **Attack Detection Rate:** $\frac{5}{5} \times 100\% = \mathbf{100.0\%}$

### 16.3. Private Key Storage & Frontend Build Verification
- **SQLite Storage Audit (`init_db.py`):** Verified all seeded wallets (Alice, Bob, Charlie) store `AES-256-GCM` encrypted JSON envelopes with zero plaintext `PRIVATE KEY` material in `backend/blockchain.db`.
- **Frontend TypeScript & Production Build (`npm run build`):** `tsc -b` passed with 0 errors; Vite transformed 2,005 modules into `frontend/dist/` cleanly in 7.63s.

---

## 17. Security Analysis

### 17.1. Authentication vs. Integrity
- **ECDSA (Authentication & Non-Repudiation):** Proves *which wallet* authorized a transaction and ensures the transaction fields were not altered after signing. As demonstrated in **Attack 5 (Chain Manipulation)**, ECDSA alone cannot detect if a block header's `previous_hash` is altered because transaction signatures do not cover block headers.
- **SHA-256 Hash Chaining (Ledger Integrity):** Commits every block header and all embedded transactions into a cascading cryptographic fingerprint. Altering any byte in Block $k$ invalidates `block_hash` of Block $k$ and breaks the `previous_hash` pointer of Block $k + 1$.
- **Complementary Defense-in-Depth:** Combining ECDSA + SHA-256 ensures that neither unauthorized transaction fabrication (ATK-01, ATK-03), payload tampering (ATK-02), nor retroactive block/chain rewriting (ATK-04, ATK-05) can pass verification undetected.

### 17.2. Private Key Management Security
- Private keys are generated via OS CSPRNG, never hardcoded, never stored in plaintext, and never returned by any HTTP endpoint.
- Wallets support optional user-supplied passphrases derived with PBKDF2-HMAC-SHA256 (200,000 iterations) before AES-256-GCM encryption; demo wallets use a locally generated 256-bit `.vault_key` (`0600` permissions, excluded from Git).

### 17.3. Distinguishing Data Manipulation from Security Bypass
In the Attack Playground, successfully injecting a tampered value (e.g., changing `10` to `100` in the sandbox) demonstrates that raw storage bytes can be mutated by an adversary with disk/memory access. It does **not** represent a cryptographic breach—the security objective is **deterministic tamper detection and rejection**, which succeeded in 5/5 attack classes.

---

## 18. Limitations

In accordance with academic rigor, this implementation explicitly acknowledges the following limitations:

1. **Local Single-Node Simulation:** The system operates on a single local SQLite database rather than a distributed peer-to-peer (P2P) network.
2. **No Consensus Mechanism:** Does not implement Proof of Work (PoW), Proof of Stake (PoS), Raft, or Byzantine Fault Tolerance (BFT).
3. **No Distributed Double-Spend Protection:** Monotonic nonces prevent identical replay locally, but the system does not resolve distributed double-spending across competing nodes.
4. **No Majority (51%) Attack Mitigation:** Because there is no decentralized consensus or network quorum, Sybil and majority attacks are outside scope.
5. **Hash Chaining Is Not Consensus:** SHA-256 chaining detects unauthorized modification locally, but an attacker with unrestricted write access to a single local database could recompute all subsequent block hashes unless anchored externally (though they still could *not* forge ECDSA signatures of wallets whose private keys they lack).
6. **Authentication, Not Confidentiality:** ECDSA signs plaintext transaction payloads; amounts and addresses remain readable (not encrypted).
7. **Not Production-Ready:** Built strictly as an educational cryptography demonstration, not a production cryptocurrency or financial system.

---

## 19. Conclusion

This project successfully designed, implemented, tested, and documented an **ECC-based lightweight blockchain simulation** combining **NIST P-256 (`SECP256R1`)**, **ECDSA-SHA256**, **SHA-256 hash chaining**, and **canonical deterministic serialization**. Through 25 automated tests and 5 interactive adversarial attack simulations, the system empirically demonstrates a **100% detection rate** against forged transactions, payload tampering, sender impersonation, block tampering, and hash-chain manipulation—while clearly delineating the cryptographic roles of ECDSA versus SHA-256 and the realistic boundaries of a local single-node ledger.

---

## References

1. Rinaldi Munir, *Bahan Kuliah II4021 / IF4020 Kriptografi: Elliptic Curve Cryptography (Bagian 1 & Bagian 2)*, Sekolah Teknik Elektro dan Informatika, Institut Teknologi Bandung (2023–2025).
2. Andreas Steffen, *Elliptic Curve Cryptography*, Zürcher Hochschule Winterthur.
3. Debdeep Mukhopadhyay, *Elliptic Curve Cryptography*, Department of Computer Science and Engineering, IIT Madras.
4. NIST FIPS 186-5, *Digital Signature Standard (DSS)*, National Institute of Standards and Technology (2023).
5. NIST FIPS 180-4, *Secure Hash Standard (SHS)*, National Institute of Standards and Technology (2015).
6. Python Cryptographic Authority (`pyca/cryptography`), *Elliptic Curve Cryptography API Documentation*.
