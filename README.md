# ECC-Based Lightweight Blockchain dengan Tanda Tangan Digital ECDSA & Verifikasi Integritas SHA-256

> **Bahasa:** **Bahasa Indonesia** | [English](./README.en.md)

Final Project mata kuliah **Kriptografi** yang mengimplementasikan simulasi blockchain ringan *full-stack* menggunakan **Elliptic Curve Cryptography (ECC — NIST P-256 / `SECP256R1`)**, **tanda tangan digital ECDSA-SHA256**, **hash chaining SHA-256**, penyimpanan *private key* terenkripsi **AES-256-GCM + PBKDF2**, antarmuka **multibahasa Indonesia / Inggris (`ID | EN`)**, serta **Simulasi Serangan (Attack Playground)** interaktif.

**Demo Web Publik (GitHub Pages):** https://fawwazjs.github.io/FP-CRYPTOGRAPHY-Kel11/ <br>
**Dokumen Laporan:** [docs/Laporan_Final_Project_Kriptografi_Kel11.pdf](./docs/Laporan_Final_Project_Kriptografi_Kel11.pdf) <br>
**Link Video Demo FP:** https://youtu.be/pH3L0NbkSsM

**Kriptografi (B)**<br>
**Anggota Kelompok:**<br>
**Kelompok 11**
| Nama | NRP |
|------|-----|
| Ahmad Wildan Fawwaz | 5027241001 |
| Dimas Satya Andhika | 4027241032 |
| Daniswara Fausta Novanto | 5027241050 |


---

## Gambaran Umum Proyek

Aplikasi ini mendemonstrasikan secara transparan bagaimana kriptografi kurva eliptik dan fungsi hash melindungi autentisitas transaksi serta integritas blockchain:

- **Manajemen Dompet (Wallet):** Membangkitkan pasangan kunci `SECP256R1` ($Q = dG$), menampilkan *public key* (PEM, Hex X9.62, koordinat titik $(Q_x, Q_y)$), serta mengenkripsi *private key* saat tersimpan (`PBKDF2-HMAC-SHA256` + `AES-256-GCM`). *Private key* tidak pernah dikirim melalui endpoint API.
- **Alur Transaksi:** Menerapkan serialisasi JSON kanonis deterministik, nonce monotonik per pengirim, hash transaksi SHA-256, penandatanganan ECDSA-SHA256, dan verifikasi langsung lengkap dengan inspektor skalar $(r, s)$.
- **Penjelajah Blockchain:** Mengemas transaksi valid ke dalam block berantai hash SHA-256 (`Genesis → Block 1 → Block 2 → ...`) dengan validasi 4 lapis (Hash Block, Previous Hash, Tanda Tangan ECDSA, Struktur).
- **Simulasi Serangan (Attack Playground):** Menjalankan 5 serangan (*Transaksi Palsu*, *Manipulasi Transaksi*, *Impersonasi Pengirim*, *Manipulasi Block*, *Manipulasi Rantai*) pada sandbox terisolasi dengan tampilan **Sebelum vs Sesudah**, perbandingan hash hitung ulang, dan tombol reset tanpa merusak database utama.
- **Analisis Keamanan:** Menghitung *Attack Detection Rate* secara langsung dari catatan pengujian nyata (`Terdeteksi / Total Simulasi × 100%`).
- **Multibahasa (ID / EN):** Pengalih bahasa instan `ID | EN` tersedia di bilah atas aplikasi dan halaman Pengaturan (default: **Bahasa Indonesia**).

Dokumentasi lengkap dan diagram arsitektur:
- Dokumentasi Teknis & Akademik: [docs/TECHNICAL_DOCUMENTATION.md](./docs/TECHNICAL_DOCUMENTATION.md) ([English](./docs/TECHNICAL_DOCUMENTATION.en.md))
- 8 Diagram Arsitektur, Kriptografi & ERD: [docs/DIAGRAMS.md](./docs/DIAGRAMS.md) ([English](./docs/DIAGRAMS.en.md))

---

## Prasyarat (*Prerequisites*)

- **Python 3.11 atau 3.12+** (diuji pada Python 3.12.16)
- **Node.js 20+ & npm** (diuji pada Node.js v22.14.0)
- **Git**

---

## Instalasi

### 1. Setup Backend

```bash
cd backend

# Buat virtual environment Python
python3 -m venv .venv
source .venv/bin/activate

# Pasang seluruh dependensi
pip install -r requirements.txt
```

*(Atau memakai `uv`: `uv venv --python 3.12 .venv && uv pip install --python .venv/bin/python -r requirements.txt`)*

### 2. Setup Frontend

```bash
cd frontend
npm install
```

---

## Konfigurasi Lingkungan

Salin `backend/.env.example` menjadi `backend/.env` apabila ingin menyesuaikan konfigurasi:

```bash
cp backend/.env.example backend/.env
```

| Variabel | Nilai Default | Keterangan |
|----------|---------------|------------|
| `DATABASE_URL` | `sqlite:///./blockchain.db` | Lokasi basis data SQLite lokal |
| `VAULT_MASTER_KEY` | Otomatis dibuat di `backend/.vault_key` (`0600`) | Kunci master untuk enkripsi private key dompet demo dengan PBKDF2 + AES-256-GCM |
| `PBKDF2_ITERATIONS` | `200000` | Jumlah iterasi derivasi kunci PBKDF2-HMAC-SHA256 |

---

## Inisialisasi Basis Data

Inisialisasi basis data SQLite secara eksplisit (atau otomatis berjalan saat FastAPI dinyalakan pertama kali):

```bash
cd backend
source .venv/bin/activate
python init_db.py
```

Perintah ini membuat 5 tabel SQLite (`wallets`, `transactions`, `blocks`, `block_transactions`, `attack_logs`) dan menyiapkan data awal:
- **Genesis Block (`#0`)**
- **3 Dompet Demo:** `Alice`, `Bob`, dan `Charlie` (masing-masing dengan pasangan kunci ECC SECP256R1 berbeda)
- **2 Block Awal Valid** (`Block #1`: Alice → Bob 10 TKN; `Block #2`: Bob → Charlie 4,5 TKN)

---

## Cara Menjalankan Aplikasi

Buka dua terminal terpisah:

### Terminal 1 — Jalankan Backend (Port `8000`)

```bash
cd backend
source .venv/bin/activate
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

- Base URL API: `http://127.0.0.1:8000`
- Dokumentasi Interaktif Swagger / OpenAPI: `http://127.0.0.1:8000/docs`

### Terminal 2 — Jalankan Frontend (Port `5173`)

```bash
cd frontend
npm run dev
```

- Alamat Web Dashboard: `http://localhost:5173` (Vite mem-proxy `/api/*` secara otomatis ke `http://127.0.0.1:8000`).

---

## Menjalankan Pengujian Otomatis

### Pengujian Backend (26 tes `pytest`)

```bash
cd backend
source .venv/bin/activate
pytest app/tests -v
```

Mencakup pengujian unit ECC, ECDSA, SHA-256, Blockchain Engine, integrasi REST API, respons multibahasa `lang=id|en`, seluruh 5 simulasi serangan, serta seluruh 5 skenario demonstrasi presentasi.

### Pemeriksaan Tipe & Build Frontend

```bash
cd frontend
npm run build
```

---

## Panduan Skenario Demo Presentasi

1. **Skenario 1 — Transaksi Normal:**
   Buka **Transaksi** → pilih pengirim **Alice**, penerima **Bob**, jumlah `10` → klik **Buat Transaksi** → klik **Tandatangani** → klik **Verifikasi** (tunjukkan 6 tahap inspektor & status `VALID`) → klik **Buat Block** → buka **Penjelajah Blockchain** lalu klik **Validasi Seluruh Rantai** (`VALID`).
2. **Skenario 2 — Manipulasi Transaksi (`ATK-02`):**
   Buka **Simulasi Serangan** → pilih **ATK-02 Manipulasi Transaksi** → ubah jumlah menjadi `100` → klik **Jalankan Serangan** → tunjukkan perbedaan data Sebelum vs Sesudah, perubahan hash SHA-256, dan status `ECDSA: TIDAK VALID`.
3. **Skenario 3 — Manipulasi Block (`ATK-04`):**
   Pilih **ATK-04 Manipulasi Block** pada `Block #1` → klik **Jalankan Serangan** → bandingkan hash block tersimpan vs hitung ulang, lalu klik **Verifikasi Block** dan **Verifikasi Seluruh Blockchain**.
4. **Skenario 4 — Impersonasi Pengirim (`ATK-03`):**
   Pilih **ATK-03 Impersonasi Pengirim** (Korban: `Alice`, Penyerang: `Charlie`) → klik **Jalankan Serangan** → tunjukkan tanda tangan ditolak saat diverifikasi memakai *public key* Alice.
5. **Skenario 5 — Manipulasi Rantai (`ATK-05`):**
   Pilih **ATK-05 Manipulasi Rantai** pada `Block #2` → klik **Jalankan Serangan** → tunjukkan terputusnya `previous_hash` membatalkan rantai walaupun tanda tangan transaksi tetap valid. Klik **Reset Simulasi**, lalu buka **Analisis Keamanan** untuk memperlihatkan *Attack Detection Rate* aktual.

---

## Ringkasan REST API

Semua endpoint verifikasi, simulasi serangan, dan info sistem mendukung query opsional `?lang=id` (default) atau `?lang=en`.

| Kelompok | Metode | Endpoint | Fungsi |
|----------|--------|----------|--------|
| **Dompet** | `POST` / `GET` | `/api/wallets` | Buat & daftar dompet ECC SECP256R1 |
| | `GET` | `/api/wallets/{id}/public-key` | Ekspor public key (PEM/Hex) & parameter NIST P-256 |
| **Transaksi** | `POST` / `GET` | `/api/transactions` | Buat & daftar transaksi kanonis |
| | `POST` | `/api/transactions/{id}/sign` | Tandatangani transaksi (ECDSA-SHA256) |
| | `POST` | `/api/transactions/{id}/verify` | Verifikasi hash & tanda tangan ECDSA |
| **Blockchain** | `GET` | `/api/blockchain` | Ambil rantai lengkap + status validasi |
| | `POST` | `/api/blockchain/mine` | Tambang transaksi valid menjadi block baru |
| | `POST` | `/api/blockchain/validate` | Validasi ulang seluruh rantai (4 lapis) |
| **Serangan** | `POST` | `/api/attacks/fake-transaction` | Simulasi ATK-01 Transaksi Palsu |
| | `POST` | `/api/attacks/transaction-tampering` | Simulasi ATK-02 Manipulasi Transaksi |
| | `POST` | `/api/attacks/sender-impersonation` | Simulasi ATK-03 Impersonasi Pengirim |
| | `POST` | `/api/attacks/block-tampering` | Simulasi ATK-04 Manipulasi Block |
| | `POST` | `/api/attacks/chain-manipulation` | Simulasi ATK-05 Manipulasi Rantai |
| | `POST` | `/api/attacks/reset` | Reset sandbox simulasi |
| **Analisis** | `GET` | `/api/security/statistics` | Statistik keamanan & *Attack Detection Rate* |
| | `GET` | `/api/security/attack-history` | Riwayat log serangan |
| | `GET` | `/api/dashboard` | Metrik langsung dasbor |

---

## Catatan Keamanan & Keterbatasan

- Seluruh operasi ECC dan ECDSA menggunakan pustaka teruji Python `cryptography` (`SECP256R1` + `ECDSA(SHA256)`).
- *Private key* dienkripsi menggunakan `PBKDF2-HMAC-SHA256` + `AES-256-GCM` dan tidak pernah disimpan dalam bentuk plaintext maupun diekspos melalui API.
- **Batasan Akademik:** Proyek ini adalah simulasi blockchain lokal satu node untuk keperluan pembelajaran Kriptografi — bukan jaringan P2P terdistribusi, tidak menggunakan konsensus PoW/PoS, tidak mencegah *double spending* terdistribusi atau serangan mayoritas 51%, dan ECDSA menyediakan autentikasi/integritas (bukan enkripsi kerahasiaan data transaksi).
