# Diagram Arsitektur Sistem & Alur Kriptografi

> **Bahasa:** **Bahasa Indonesia** | [English](./DIAGRAMS.en.md)

Seluruh diagram di bawah ini mencerminkan implementasi aktual pada `backend/app/` dan `frontend/src/`.

---

## 1. Diagram Arsitektur Sistem

```mermaid
flowchart TD
    subgraph Client["Frontend — React + TypeScript + Vite + Tailwind v4 (ID / EN)"]
        UI_Dash["Dasbor"]
        UI_Wal["Manajemen Dompet"]
        UI_Tx["Alur Transaksi"]
        UI_Exp["Penjelajah Blockchain"]
        UI_Atk["Simulasi Serangan"]
        UI_Sec["Analisis Keamanan"]
        UI_Set["Pengaturan & Tentang"]
        API_Client["Klien REST API (src/services/api.ts)"]
        UI_Dash & UI_Wal & UI_Tx & UI_Exp & UI_Atk & UI_Sec & UI_Set --> API_Client
    end

    subgraph Server["Backend — FastAPI (Python 3.12)"]
        Router["REST Routers (/api/wallets, /api/transactions, /api/blockchain, /api/attacks, /api/security)"]
        subgraph Services["Lapisan Layanan (Services)"]
            WS["wallet_service"]
            TS["transaction_service"]
            BS["blockchain_service"]
            VS["validation_service"]
            AS["attack_service + SimulationSandbox Terisolasi"]
        end
        subgraph Core["Inti Kriptografi & Blockchain"]
            ECC["core/ecc.py (SECP256R1 + PBKDF2 + AES-256-GCM)"]
            ECDSA["core/ecdsa.py (ECDSA-SHA256 DER)"]
            HASH["core/hashing.py (SHA-256)"]
            SER["core/serialization.py (JSON Kanonis)"]
            BC["core/blockchain.py (Mesin Validasi Rantai)"]
        end
    end

    DB[("Basis Data SQLite\nwallets | transactions | blocks\nblock_transactions | attack_logs")]

    API_Client <-->|"HTTP / JSON (?lang=id|en)"| Router
    Router --> WS & TS & BS & VS & AS
    WS --> ECC
    TS --> ECC & ECDSA & HASH & SER & BC
    BS --> HASH & SER & BC
    VS --> BC
    AS --> ECC & ECDSA & HASH & BC
    WS & TS & BS & VS & AS <--> DB
```

---

## 2. Alur Pembangkitan Kunci ECC

```mermaid
flowchart LR
    A["Permintaan: Buat Dompet\n(nama, passphrase opsional)"] --> B["OS CSPRNG\nec.generate_private_key(SECP256R1)"]
    B --> C["Skalar Private Key d\n1 <= d <= n - 1"]
    C --> D["Perkalian Skalar\nQ = dG pada NIST P-256"]
    D --> E["Public Key Q = (Qx, Qy)\nEkspor PEM + X9.62 Hex"]
    E --> F["Turunkan Alamat Dompet\necc1 || SHA256(uncompressed_Q)[:40]"]
    C --> G["Serialisasi PKCS#8 DER"]
    G --> H["PBKDF2-HMAC-SHA256\n(200.000 iterasi, 16B salt acak)"]
    H --> I["Enkripsi AES-256-GCM\n(12B nonce acak + AAD)"]
    I --> J[("Simpan encrypted_private_key + Public Key\ndi tabel wallets SQLite")]
    F --> J
    J --> K["Respons API\nHANYA Public Key & Alamat\n(Private Key TIDAK PERNAH diekspos)"]
```

---

## 3. Alur Penandatanganan dan Verifikasi ECDSA

```mermaid
sequenceDiagram
    participant User as Alice (Pengirim)
    participant API as Backend FastAPI
    participant Vault as Vault Kunci Terenkripsi
    participant Crypto as core/ecdsa.py (SECP256R1)
    participant Verifier as Verifikator Public Key

    User->>API: POST /api/transactions (sender, receiver, amount)
    API->>API: Naikkan nonce monotonik & bentuk JSON kanonis
    API->>API: Hitung transaction_hash = SHA256(canonical_json)
    User->>API: POST /api/transactions/{id}/sign
    API->>Vault: Dekripsi skalar privat d di memori (PBKDF2 + AES-256-GCM)
    Vault-->>API: EllipticCurvePrivateKey (sementara di memori)
    API->>Crypto: sign(canonical_bytes, ECDSA(SHA256))
    Note over Crypto: Hash SHA-256 tunggal z -> k acak -> R=kG -> r=Rx mod n -> s=k^-1(z+rd) mod n
    Crypto-->>API: Tanda tangan hex ASN.1 DER (r, s)
    API-->>User: Transaksi diperbarui (status = SIGNED)

    User->>API: POST /api/transactions/{id}/verify
    API->>API: Rekonstruksi JSON kanonis & hitung ulang SHA-256
    API->>Verifier: verify(public_key_Q_pengirim, canonical_bytes, DER_sig)
    Note over Verifier: u1=z*s^-1 mod n, u2=r*s^-1 mod n, cek (u1*G + u2*Q).x mod n == r
    alt Hash cocok DAN ECDSA valid
        Verifier-->>API: VALID
    else Data diubah ATAU kunci salah ATAU tanda tangan palsu
        Verifier-->>API: INVALID (Ditolak)
    end
```

---

## 4. Diagram Siklus Hidup Transaksi

```mermaid
stateDiagram-v2
    [*] --> PENDING: POST /api/transactions (nonce++, JSON kanonis, SHA-256)
    PENDING --> SIGNED: POST /api/transactions/{id}/sign (private key ECDSA)
    SIGNED --> VALID: POST /api/transactions/{id}/verify (lolos verifikasi public key)
    SIGNED --> INVALID: Verifikasi gagal
    PENDING --> VALID: Dibuat dengan auto_sign=true (sign + verify)
    VALID --> MINED: POST /api/blockchain/mine (gerbang verifikasi ulang kriptografi)
    SIGNED --> MINED: POST /api/blockchain/mine (terverifikasi saat dimasukkan)
    INVALID --> [*]: Ditolak masuk ke block
    MINED --> [*]: Bagian permanen dari Block berantai SHA-256
```

---

## 5. Diagram Struktur Blockchain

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
        B1_Txs["transactions: [Tx1 (tertandatangani ECDSA)]"]
        B1_Hash["block_hash: SHA256(B1)"]
    end

    subgraph B2["Block #2"]
        B2_Idx["index: 2"]
        B2_Prev["previous_hash: B1.block_hash"]
        B2_Txs["transactions: [Tx2 (tertandatangani ECDSA)]"]
        B2_Hash["block_hash: SHA256(B2)"]
    end

    G_Hash -->|"Pointer Hash"| B1_Prev
    B1_Hash -->|"Pointer Hash"| B2_Prev
```

---

## 6. Alur Validasi Blockchain

```mermaid
flowchart TD
    Start["POST /api/blockchain/validate"] --> Load["Muat seluruh block terurut block_index ASC\n+ peta public_key_pem per alamat dompet"]
    Load --> Loop["Untuk setiap block i = 0 .. N-1"]
    Loop --> CheckD["D. Validasi Struktur Block\nField wajib, index == i, hash hex 64 karakter, timestamp ISO"]
    CheckD --> CheckA["A. Validasi Hash Block\nHitung ulang SHA256(canonical_block_data)\nBandingkan dengan block_hash tersimpan"]
    CheckA --> CheckB["B. Validasi Previous Hash\nGenesis: prev == 64 nol\nBlock i > 0: prev == Block(i-1).block_hash\nDAN prev == Block(i-1).recalculated_hash"]
    CheckB --> CheckC["C. Validasi Tanda Tangan Transaksi\nUntuk setiap tx dalam block:\n1. Hitung ulang SHA256(canonical_tx)\n2. ECDSA.Verify(Q_pengirim, canonical_tx, sig)"]
    CheckC --> More{"Masih ada block?"}
    More -- Ya --> Loop
    More -- Tidak --> Eval{"Seluruh 4 pemeriksaan lolos\nuntuk semua block?"}
    Eval -- Ya --> Valid["Status: VALID\n(0 kesalahan)"]
    Eval -- Tidak --> Invalid["Status: INVALID\n(Laporkan block_index, tx_id, & selisih hash secara spesifik)"]
```

---

## 7. Alur Simulasi Serangan

```mermaid
flowchart TD
    Select["Pengguna memilih Serangan (ATK-01 .. ATK-05)\ndi halaman Simulasi Serangan"] --> Clone["Kloning blockchain & dompet dari SQLite\nke SimulationSandbox terisolasi di memori"]
    Clone --> Inject{"Suntikkan Mutasi Serangan"}
    Inject -->|"ATK-01"| A1["Transaksi Palsu\n(Tanda tangan DER palsu)"]
    Inject -->|"ATK-02"| A2["Manipulasi Transaksi\n(Ubah jumlah setelah ditandatangani)"]
    Inject -->|"ATK-03"| A3["Impersonasi Pengirim\n(Tandatangani tx Alice memakai kunci Charlie)"]
    Inject -->|"ATK-04"| A4["Manipulasi Block\n(Ubah tx di dalam block tertambang)"]
    Inject -->|"ATK-05"| A5["Manipulasi Rantai\n(Ubah block.previous_hash)"]

    A1 & A2 & A3 & A4 & A5 --> Verify["Jalankan Mesin Validasi Inti Sebenarnya\n(Hitung Ulang SHA-256 + Verifikasi ECDSA)"]
    Verify --> Log[("Catat Eksperimen ke tabel attack_logs\n(Data sebelum/sesudah, hash, detected=true)")]
    Log --> UI["Tampilkan Perbandingan Sebelum vs Sesudah\n+ Indikator Status TIDAK VALID"]
    UI --> Reset["Reset Simulasi\nBersihkan Sandbox; DB Utama 100% Utuh"]
```

---

## 8. Entity Relationship Diagram (ERD) Basis Data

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

    WALLETS ||--o{ TRANSACTIONS : "mengirim (sender_wallet_id)"
    WALLETS ||--o{ TRANSACTIONS : "menerima (receiver_wallet_id)"
    BLOCKS ||--o{ BLOCK_TRANSACTIONS : "berisi"
    TRANSACTIONS ||--o| BLOCK_TRANSACTIONS : "termasuk_dalam"
```
