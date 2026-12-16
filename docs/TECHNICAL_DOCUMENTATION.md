# Dokumentasi Teknis & Akademik

> **Bahasa:** **Bahasa Indonesia** | [English](./TECHNICAL_DOCUMENTATION.en.md)

**Judul Proyek:** Perancangan dan Implementasi Blockchain Ringan Berbasis ECC dengan Tanda Tangan Digital ECDSA dan Verifikasi Integritas SHA-256 (*Design and Implementation of an ECC-Based Lightweight Blockchain with ECDSA Digital Signature and SHA-256 Integrity Verification*)

**Diagram Pendukung:** Lihat [docs/DIAGRAMS.md](./DIAGRAMS.md) untuk 8 diagram Mermaid arsitektur, kriptografi, validasi, simulasi serangan, dan ERD basis data.

---

## 1. Gambaran Umum Proyek

Proyek ini merancang, mengimplementasikan, menguji, dan mendokumentasikan sebuah **simulasi blockchain ringan** lokal untuk mata kuliah Kriptografi. Sistem mendemonstrasikan bagaimana dua primitif kriptografi utama bekerja saling melengkapi untuk melindungi catatan transaksi digital:

1. **Elliptic Curve Cryptography (ECC)** dengan **ECDSA (Elliptic Curve Digital Signature Algorithm)** pada kurva **NIST P-256 (`SECP256R1`)** untuk **autentikasi transaksi**, **pengikatan identitas**, **nir-sangkal (non-repudiation)**, dan **integritas payload transaksi**.
2. **SHA-256 (FIPS 180-4)** bersama **serialisasi JSON kanonis deterministik** untuk **hashing transaksi**, **hashing block**, dan **hash chaining (`previous_hash`)** guna menjaga integritas rantai blockchain.

Aplikasi terdiri dari backend FastAPI modular (Python 3.12 + SQLAlchemy + SQLite + pustaka Python `cryptography`) dan antarmuka dasbor interaktif React + TypeScript + Tailwind CSS bertema gelap dengan dukungan **multibahasa Indonesia / Inggris (`ID | EN`)** serta **Simulasi Serangan (Attack Playground)** terisolasi untuk menguji 5 skenario serangan tanpa merusak basis data utama.

---

## 2. Latar Belakang dan Rumusan Masalah

Sistem buku besar digital (*ledger*) memerlukan dua jaminan keamanan mendasar:

- **Autentisitas Transaksi:** Hanya pemilik sah suatu dompet yang berhak menandatangani pengiriman dari dompet tersebut, dan setiap perubahan data pasca-penandatanganan (jumlah, penerima, nonce, timestamp) harus dapat dideteksi.
- **Integritas Historis Ledger:** Setelah transaksi valid dimasukkan ke dalam sebuah block, setiap upaya mengubah isi transaksi di dalam block atau memutus rantai hash antarblock harus terdeteksi oleh verifikator melalui penghitungan ulang hash dari data aktual.

Kriptografi kunci publik konvensional seperti RSA memerlukan panjang kunci **3072-bit** untuk mencapai tingkat keamanan setara 128-bit (AES-128). Pada perangkat ringan atau sistem dengan keterbatasan penyimpanan dan bandwidth, ukuran kunci dan tanda tangan besar menjadi beban. **ECC memberikan keamanan setara 128-bit hanya dengan panjang kunci 256-bit (rasio ukuran kunci 1:12 dibanding RSA-3072)**, sehingga ECC + ECDSA menjadi pilihan ideal bagi blockchain ringan.

---

## 3. Tujuan Proyek

1. Mengimplementasikan pembangkitan kunci ECC ($Q = dG$) yang benar secara matematis dan teknis pada kurva `SECP256R1` menggunakan pustaka kriptografi teruji (`cryptography`).
2. Mengamankan *private key* saat tersimpan menggunakan derivasi kunci `PBKDF2-HMAC-SHA256` dan enkripsi terautentikasi `AES-256-GCM` tanpa pernah mengekspos *private key* melalui endpoint publik.
3. Menerapkan serialisasi kanonis deterministik, hashing SHA-256, serta penandatanganan dan verifikasi ECDSA-SHA256 tanpa *double hashing*.
4. Membangun mesin blockchain ringan dengan Genesis Block, pembuatan block berantai hash, serta validasi rantai 4 lapis.
5. Menyediakan **Simulasi Serangan** (5 jenis serangan) dan halaman **Analisis Keamanan** yang menghitung *Attack Detection Rate* secara empiris dari hasil pengujian nyata.
6. Memverifikasi seluruh modul dan skenario demo menggunakan rangkaian pengujian otomatis `pytest`.

---

## 4. Ruang Lingkup dan Keterbatasan

Proyek ini merupakan **simulasi blockchain ringan satu node lokal** untuk tujuan akademik. Fokus utama adalah autentikasi transaksi menggunakan ECDSA dan deteksi manipulasi integritas menggunakan SHA-256. Sistem ini **tidak** membangun jaringan P2P terdistribusi, konsensus (PoW/PoS/BFT), smart contract, maupun mata uang kripto produksi. Keterbatasan rinci dijabarkan secara eksplisit pada Bagian 18.

---

## 5. Landasan Teori ECC

Mengacu pada materi kuliah *II4021 / IF4020 Kriptografi: Elliptic Curve Cryptography (Bagian 1 & 2)* oleh Rinaldi Munir (STEI ITB):

### 5.1. Grup dan Grup Abelian
Struktur aljabar $\langle G, * \rangle$ disebut **grup** apabila memenuhi empat aksioma untuk semua $a, b, c \in G$:
1. **Closure (Ketertutupan):** $a * b \in G$.
2. **Asosiatif:** $a * (b * c) = (a * b) * c$.
3. **Elemen Netral (Identitas):** $\exists e \in G$ sehingga $a * e = e * a = a$.
4. **Elemen Invers:** $\forall a \in G, \exists a' \in G$ sehingga $a * a' = a' * a = e$.

Jika aksioma komutatif ($a * b = b * a$) juga berlaku, grup tersebut dinamakan **grup abelian**.

### 5.2. Medan (*Field*) dan Medan Berhingga (*Galois Field*)
Struktur aljabar $\langle F, +, \cdot \rangle$ disebut **medan (*field*)** jika $\langle F, + \rangle$ merupakan grup abelian, $\langle F \setminus \{0\}, \cdot \rangle$ merupakan grup abelian, dan operasi perkalian bersifat distributif terhadap penjumlahan. Medan dengan jumlah elemen berhingga disebut **medan berhingga (*finite field*)** atau **Galois Field** $GF(p^m)$. Untuk kasus $m = 1$ dengan $p$ bilangan prima, $GF(p) = \mathbb{F}_p = \{0, 1, \dots, p - 1\}$ dengan operasi aritmetika modulo $p$.

---

## 6. Kurva Eliptik pada Medan Berhingga $\mathbb{F}_p$

Operasi kurva eliptik pada bilangan riil $\mathbb{R}$ tidak akurat untuk kriptografi karena mengandung pembulatan (*floating-point rounding*). Oleh karena itu, ECC mendefinisikan kurva eliptik pada medan berhingga prima $\mathbb{F}_p$ ($GF(p)$) dengan persamaan Weierstrass:

$$E(\mathbb{F}_p): \quad y^2 \equiv x^3 + ax + b \pmod p$$

dengan syarat non-singularitas:

$$4a^3 + 27b^2 \not\equiv 0 \pmod p$$

Bersama sebuah titik identitas khusus bernama **titik di tak hingga (*point at infinity*)** $\mathcal{O}$, himpunan titik $E(\mathbb{F}_p) \cup \{\mathcal{O}\}$ dengan operasi penjumlahan titik $+$ membentuk **grup abelian** berhingga.

### Parameter Kurva Sistem (`SECP256R1` / NIST P-256)
Seluruh proses kriptografi pada aplikasi ini menggunakan kurva **NIST P-256 (`SECP256R1`)** secara konsisten:
- **Modulus prima $p$:** `0xffffffff00000001000000000000000000000000ffffffffffffffffffffffff` ($2^{256} - 2^{224} + 2^{192} + 2^{96} - 1$)
- **Koefisien $a$:** $p - 3 \equiv -3 \pmod p$
- **Koefisien $b$:** `0x5ac635d8aa3a93e7b3ebbd55769886bc651d06b0cc53b0f63bce3c3e27d2604b`
- **Titik Generator / Basis $G = (G_x, G_y)$:**
  - $G_x =$ `0x6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296`
  - $G_y =$ `0x4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5`
- **Orde titik generator ($n$):** `0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551`
- **Kofaktor $h$:** `1`

### Perbandingan Panjang Kunci ECC vs RSA (Panduan NIST)
| Ukuran Kunci ECC (bit) | Ukuran Kunci RSA Setara (bit) | Rasio Ukuran Kunci | Keamanan Simetris (AES) |
|------------------------|-------------------------------|--------------------|-------------------------|
| 163 | 1024 | 1 : 6 | 80-bit |
| **256 (SECP256R1)** | **3072** | **1 : 12** | **128-bit** |
| 384 | 7680 | 1 : 20 | 192-bit |
| 512 | 15360 | 1 : 30 | 256-bit |

---

## 7. Pembangkitan Kunci ECC & Operasi Grup

### 7.1. Penjumlahan Titik (*Point Addition*: $P + Q = R$, untuk $P \neq Q$ dan $P \neq -Q$)
Diberikan dua titik $P(x_P, y_P)$ dan $Q(x_Q, y_Q)$ pada $E(\mathbb{F}_p)$:

$$m = (y_Q - y_P)(x_Q - x_P)^{-1} \bmod p$$
$$x_R = (m^2 - x_P - x_Q) \bmod p$$
$$y_R = (m(x_P - x_R) - y_P) \bmod p$$

Jika $Q = -P = (x_P, -y_P \bmod p)$, maka $P + (-P) = \mathcal{O}$.

### 7.2. Penggandaan Titik (*Point Doubling*: $2P = P + P = R$, untuk $y_P \neq 0$)
Menggunakan garis singgung (*tangent*) pada titik $P(x_P, y_P)$:

$$m = (3x_P^2 + a)(2y_P)^{-1} \bmod p$$
$$x_R = (m^2 - 2x_P) \bmod p$$
$$y_R = (m(x_P - x_R) - y_P) \bmod p$$

Apabila $y_P = 0$, gradien $m$ tidak terdefinisi sehingga $2P = \mathcal{O}$.

### 7.3. Perkalian Skalar (*Scalar Multiplication*: $Q = dG$)
Perkalian titik $dG = \underbrace{G + G + \dots + G}_{d\text{ kali}}$ dihitung secara efisien dalam $O(\log_2 d)$ langkah dengan algoritma *double-and-add*.

- **Private Key:** Bilangan bulat acak aman $d \in [1, n - 1]$ yang dibangkitkan melalui OS CSPRNG (`ec.generate_private_key(ec.SECP256R1())`).
- **Public Key:** Titik kurva eliptik $Q = (x_Q, y_Q) = dG$.

### 7.4. Elliptic Curve Discrete Logarithm Problem (ECDLP)
Menghitung $Q = dG$ dari $d$ dan $G$ sangat cepat. Sebaliknya, diberikan $G$ dan $Q$, mencari bilangan skalar $d$ sedemikian sehingga $Q = dG$ adalah persoalan **ECDLP** yang sangat sukar secara komputasi. Pada kurva 256-bit `SECP256R1`, algoritma generik terbaik (Pollard's Rho) memerlukan sekitar $\sqrt{\pi n / 2} \approx 2^{128}$ operasi grup, sehingga tidak layak dipecahkan dengan komputer klasik.

### 7.5. Keamanan Penyimpanan Private Key
Pada `backend/app/core/ecc.py`, setiap *private key* diserialisasi ke format PKCS#8 DER lalu langsung dienkripsi menggunakan:
- **KDF:** `PBKDF2-HMAC-SHA256` (200.000 iterasi, 16-byte *salt* acak)
- **Cipher:** `AES-256-GCM` (12-byte *nonce* acak, AAD = `"SECP256R1"`)

Hanya amplop ciphertext JSON yang disimpan di SQLite (`wallets.encrypted_private_key`). Dekripsi hanya dilakukan sementara di memori saat proses penandatanganan ECDSA.

---

## 8. Penandatanganan dan Verifikasi ECDSA

Diimplementasikan di `backend/app/core/ecdsa.py` memakai `ec.ECDSA(hashes.SHA256())` dari pustaka `cryptography`.

### 8.1. Serialisasi Kanonis Pra-Penandatanganan
Sebelum ditandatangani, `backend/app/core/serialization.py` membentuk JSON UTF-8 deterministik dengan urutan kunci terurut dan tanpa spasi ekstra, serta **mengecualikan** `signature` dan `transaction_hash`:

```json
{"amount":"10","nonce":1,"receiver":"ecc1...","sender":"ecc1...","timestamp":"2026-12-16T06:00:00Z"}
```

Nilai `amount` dinormalisasi memakai `Decimal` sehingga `10`, `10.0`, dan `"10.00"` selalu menghasilkan representasi identik `"10"`.

### 8.2. Algoritma Penandatanganan ECDSA
Diberikan byte pesan kanonis $m$ dan kunci privat $d$:
1. Hitung digest $z = \text{SHA-256}(m)$ (**satu kali** di dalam `private_key.sign(m, ec.ECDSA(hashes.SHA256()))` tanpa *double hashing*).
2. Pilih skalar acak sementara (*ephemeral nonce*) $k \in [1, n - 1]$ yang aman secara kriptografis.
3. Hitung titik $R = (x_R, y_R) = kG$.
4. Hitung $r = x_R \bmod n$ (ulangi jika $r = 0$).
5. Hitung $s = k^{-1}(z + r \cdot d) \bmod n$ (ulangi jika $s = 0$).
6. Serialisasi $(r, s)$ dalam format **ASN.1 DER** dan simpan sebagai string heksadesimal huruf kecil.

### 8.3. Algoritma Verifikasi ECDSA
Diberikan byte pesan kanonis $m$, tanda tangan $(r, s)$, dan kunci publik pengirim $Q$:
1. Pastikan $1 \le r, s \le n - 1$.
2. Hitung ulang $z = \text{SHA-256}(m)$.
3. Hitung $w = s^{-1} \bmod n$.
4. Hitung $u_1 = z \cdot w \bmod n$ dan $u_2 = r \cdot w \bmod n$.
5. Hitung titik $P = (x_P, y_P) = u_1 G + u_2 Q$.
6. Tanda tangan dinyatakan **VALID** jika dan hanya jika $P \neq \mathcal{O}$ dan $x_P \bmod n = r$.

Pembuktian kebenaran:
$$u_1 G + u_2 Q = z s^{-1} G + r s^{-1} (dG) = (z + rd) s^{-1} G = (z + rd)(k(z + rd)^{-1}) G = kG = R$$

---

## 9. Hashing SHA-256

SHA-256 (FIPS 180-4) menghasilkan digest 256-bit (64 karakter heksadesimal) yang memiliki sifat *pre-image resistance*, *second pre-image resistance*, *collision resistance*, dan *avalanche effect*.

Pada `backend/app/core/hashing.py`, SHA-256 digunakan untuk:
1. **Derivasi Alamat Dompet:** `ecc1` + 40 karakter hex awal dari `SHA256(uncompressed_public_key_bytes)`.
2. **Hash Transaksi:** `transaction_hash = SHA256(canonical_transaction_json)` dan `transaction_id = "tx_" + transaction_hash[:16]`.
3. **Hash Block:** `block_hash = SHA256(canonical_block_json)` yang mencakup `index`, `timestamp`, `previous_hash`, serta daftar lengkap transaksi kanonis.
4. **Pengaitan Rantai (*Hash Chaining*):** Setiap block menyimpan `previous_hash = block_hash` milik block sebelumnya.

---

## 10. Struktur Blockchain

Diimplementasikan di `backend/app/core/blockchain.py`:

- **Genesis Block (`index = 0`):** Memiliki `previous_hash = "0" * 64` dan `transactions = []`.
- **Block Lanjutan (`index >= 1`):** Memuat transaksi yang telah lolos verifikasi kriptografi ECDSA (`MINED`), terhubung melalui `previous_hash` ke block `index - 1`.
- **Validasi Rantai 4 Lapis (`validate_chain`):**
  - **A. Validasi Hash Block:** Menghitung ulang `SHA256(canonical_block_data)` dari data aktual dan membandingkannya dengan `block_hash` tersimpan.
  - **B. Validasi Previous Hash:** Memastikan `block.previous_hash` cocok dengan `block_hash` tersimpan maupun hasil hitung ulang block sebelumnya.
  - **C. Validasi Tanda Tangan Transaksi:** Memverifikasi ulang hash SHA-256 dan tanda tangan ECDSA seluruh transaksi di dalam block menggunakan public key pengirim.
  - **D. Validasi Struktur Block:** Memeriksa kelengkapan field, urutan indeks, format hex 64 karakter, dan timestamp ISO-8601.

---

## 11. Arsitektur Sistem

Sistem memisahkan tanggung jawab kode secara modular (lihat Diagram 1 di [docs/DIAGRAMS.md](./DIAGRAMS.md)):
- **Inti Kriptografi & Blockchain (`backend/app/core/`):** Modul murni tanpa ketergantungan HTTP/DB (`ecc.py`, `ecdsa.py`, `hashing.py`, `serialization.py`, `blockchain.py`, `i18n.py`).
- **Lapisan Basis Data (`backend/app/models/`, `database.py`):** ORM SQLAlchemy 2.0 + SQLite.
- **Lapisan Layanan (`backend/app/services/`):** Manajemen vault dompet, nonce monotonik, penandatanganan/verifikasi, penambangan atomik, serta `SimulationSandbox` terisolasi.
- **Lapisan REST API (`backend/app/api/`):** Router FastAPI dengan validasi Pydantic v2, dokumentasi Swagger/OpenAPI, dan parameter bahasa `lang=id|en`.
- **Antarmuka Frontend (`frontend/src/`):** React 18 + TypeScript + Vite + Tailwind CSS v4 + Recharts + Lucide Icons dengan tema terminal gelap (`DESIGN.md`) dan pengalih bahasa `ID | EN`.

---

## 12. Desain Basis Data

SQLite menyimpan 5 tabel berelasi (lihat ERD Diagram 8 di [docs/DIAGRAMS.md](./DIAGRAMS.md)):
1. `wallets` — identitas, format public key (PEM, X9.62 uncompressed/compressed hex, koordinat $(x, y)$), `encrypted_private_key`, dan `nonce_counter`.
2. `transactions` — FK pengirim/penerima, `amount`, `timestamp`, `nonce`, `canonical_data`, `transaction_hash`, `signature` DER, dan `status`.
3. `blocks` — `block_index`, `timestamp`, `previous_hash`, `block_hash`.
4. `block_transactions` — tabel relasi terurut (`block_id`, `transaction_id`, `position`).
5. `attack_logs` — log audit lengkap setiap simulasi serangan (`attack_type`, `original_data`, `modified_data`, `original_hash`, `recalculated_hash`, status validasi, `expected_detection`, `detected`).

Seluruh data mentah yang diperlukan untuk menghitung ulang hash dan verifikasi tanda tangan disimpan secara utuh agar validasi selalu dilakukan dari data aktual.

---

## 13. Alur Kerja Aplikasi

1. **Pembuatan Dompet:** Pengguna membuat dompet baru (atau memakai dompet demo Alice, Bob, Charlie). Backend membangkitkan pasangan kunci SECP256R1, mengenkripsi $d$ dengan PBKDF2 + AES-256-GCM, dan hanya mengembalikan public key serta alamat.
2. **Pembuatan Transaksi:** Pengguna memilih pengirim, penerima, dan jumlah. Backend menaikkan `nonce_counter`, menyusun JSON kanonis, menghitung `transaction_hash`, dan menyimpan transaksi dengan status `PENDING`.
3. **Penandatanganan ECDSA:** Backend mendekripsi *private key* pengirim di memori, menandatangani JSON kanonis dengan ECDSA-SHA256, lalu menyimpan tanda tangan DER hex (`SIGNED`).
4. **Verifikasi ECDSA:** Backend menghitung ulang hash dan memverifikasi tanda tangan dengan public key pengirim (`VALID` / `INVALID`).
5. **Pembuatan Block:** Hanya transaksi yang lolos gerbang verifikasi kriptografi yang dapat dimasukkan ke dalam block baru (`MINED`).
6. **Penjelajahan & Validasi Rantai:** Pengguna dapat memeriksa setiap block dari `Genesis → Block 1 → Block 2 → ...` serta menjalankan validasi block tunggal maupun seluruh rantai.

---

## 14. Metodologi Simulasi Serangan

Agar simulasi serangan aman dan dapat diulang tanpa merusak basis data utama, `attack_service.py` mengkloning rantai blockchain dan kunci publik dari SQLite ke dalam `SimulationSandbox` terisolasi di memori sebelum menyuntikkan serangan:

| Kode | Jenis Serangan | Aksi Serangan | Mekanisme Pertahanan Kriptografi |
|------|----------------|---------------|----------------------------------|
| **ATK-01** | Transaksi Palsu | Membuat transaksi mengatasnamakan Alice dengan tanda tangan DER palsu | Verifikasi ECDSA (`u1·G + u2·Q`) menolak $(r, s)$ palsu |
| **ATK-02** | Manipulasi Transaksi | Mengubah jumlah (`10 → 100`) pada transaksi valid setelah ditandatangani | Hash SHA-256 tidak cocok & verifikasi ECDSA gagal |
| **ATK-03** | Impersonasi Pengirim | Mengklaim Alice sebagai pengirim, tetapi menandatangani memakai private key Charlie | Verifikasi terhadap public key $Q_{\text{Alice}}$ gagal |
| **ATK-04** | Manipulasi Block | Mengubah jumlah transaksi di dalam block yang sudah tertambang | `block_hash` hitung ulang ≠ tersimpan & ECDSA transaksi gagal |
| **ATK-05** | Manipulasi Rantai | Mengubah nilai `previous_hash` pada suatu block (cth. Block #2) | Rantai hash terputus (`previous_hash` ≠ `block_hash` sebelumnya) & `block_hash` gagal |

Tombol **Reset Simulasi** membersihkan sandbox dan memastikan basis data utama tetap `VALID`.

---

## 15. Skenario Pengujian

Pengujian otomatis terbagi dalam 7 modul `pytest`:
1. `test_ecc.py` — pembangkitan kunci SECP256R1, keunikan kunci, roundtrip PEM/Hex, enkripsi AES-256-GCM & penolakan passphrase salah, verifikasi titik generator $G$ pada kurva.
2. `test_ecdsa.py` — penandatanganan & verifikasi valid, penolakan tanda tangan palsu, penolakan impersonasi, penolakan manipulasi payload.
3. `test_hashing.py` — determinisme & efek *avalanche* SHA-256, normalisasi `Decimal`, konsistensi hitung ulang hash block.
4. `test_blockchain.py` — Genesis Block, pengaitan hash, deteksi manipulasi block & `previous_hash`, penolakan transaksi tidak valid.
5. `test_transactions.py` — audit nol kebocoran *private key*, penegakan passphrase kustom (HTTP 401/200), penolakan penambangan transaksi belum ditandatangani (HTTP 400).
6. `test_attacks.py` — seluruh 5 simulasi serangan, verifikasi sandbox, reset simulasi, integritas DB utama, statistik keamanan, serta pengujian respons API multibahasa `lang=id` & `lang=en`.
7. `test_demo_scenarios.py` — pengujian end-to-end seluruh 5 skenario demonstrasi presentasi (Skenario 1–5).

---

## 16. Hasil Pengujian

Seluruh hasil berikut berasal dari eksekusi nyata pada repositori ini (Python 3.12.16, `pytest 8.3.4`, `cryptography 44.0.0`, Node v22.14.0, Vite 6.4.6):

### 16.1. Ringkasan Rangkaian Uji Otomatis
- **Perintah:** `backend/.venv/bin/pytest backend/app/tests -v`
- **Hasil:** **26 passed, 0 failed** (seluruh tes lolos 100%).

| Modul Uji | Jumlah Tes | Lolos | Gagal | Cakupan Utama |
|-----------|------------|-------|-------|---------------|
| `test_ecc.py` | 5 | 5 | 0 | Keygen SECP256R1, $G$ pada kurva, PEM/Hex, enkripsi AES-256-GCM |
| `test_ecdsa.py` | 4 | 4 | 0 | Sign/verify valid, tolak palsu, tolak impersonasi, tolak manipulasi |
| `test_hashing.py` | 4 | 4 | 0 | Determinisme & avalanche SHA-256, normalisasi kanonis, hash block |
| `test_blockchain.py` | 4 | 4 | 0 | Genesis + rantai valid; deteksi manipulasi block & previous_hash |
| `test_transactions.py` | 2 | 2 | 0 | Nol kebocoran private key, passphrase 401/200, gerbang mining |
| `test_attacks.py` | 2 | 2 | 0 | 5/5 serangan terdeteksi (**100,0%**), DB utama utuh, API `id`/`en` |
| `test_demo_scenarios.py` | 5 | 5 | 0 | Seluruh 5 skenario demo presentasi terverifikasi end-to-end |
| **Total** | **26** | **26** | **0** | **Tingkat Kelulusan 100%** |

### 16.2. Metrik Empiris Deteksi Serangan
Dari pengujian 5 vektor serangan nyata terhadap mesin validasi ECDSA/SHA-256:
- **Total Simulasi Serangan:** 5
- **Serangan Terdeteksi:** 5
- **Serangan Lolos:** 0
- **Attack Detection Rate:** $\frac{5}{5} \times 100\% = \mathbf{100{,}0\%}$

### 16.3. Audit Penyimpanan Kunci & Build Frontend
- **Audit SQLite (`init_db.py`):** Seluruh dompet demo (Alice, Bob, Charlie) tersimpan dalam amplop `AES-256-GCM` tanpa satu pun teks *private key* plaintext di `backend/blockchain.db`.
- **Build Frontend (`npm run build`):** Pemeriksaan tipe TypeScript (`tsc -b`) lolos dengan 0 galat dan Vite membundle aplikasi multibahasa (`ID | EN`) ke `frontend/dist/`.

---

## 17. Analisis Keamanan

### 17.1. Perbedaan Autentikasi Transaksi dan Integritas Blockchain
- **ECDSA (Autentikasi & Nir-Sangkal):** Membuktikan *siapa* yang mengotorisasi transaksi serta menjaga agar isi transaksi tidak berubah setelah ditandatangani. Namun, sebagaimana dibuktikan pada **Serangan 5 (Manipulasi Rantai)**, ECDSA saja tidak mendeteksi perubahan header `previous_hash` block.
- **SHA-256 Hash Chaining (Integritas Rantai):** Mengikat header block dan seluruh transaksi di dalamnya ke dalam rantai digest berkesinambungan. Perubahan satu bit pada Block $k$ langsung menggagalkan `block_hash` Block $k$ dan memutus pointer `previous_hash` Block $k + 1$.
- **Pertahanan Berlapis:** Gabungan ECDSA + SHA-256 mendeteksi baik pemalsuan/impersonasi transaksi (ATK-01, ATK-03), perubahan payload transaksi (ATK-02), maupun manipulasi block/rantai historis (ATK-04, ATK-05).

### 17.2. Perbedaan Manipulasi Data vs Keberhasilan Menembus Keamanan
Dalam Simulasi Serangan, kemampuan mengubah angka pada salinan sandbox (misalnya `10` → `100`) hanya menunjukkan bahwa byte penyimpanan dapat diubah secara lokal — **bukan** berarti penyerang menembus keamanan kriptografi. Keamanan terbukti berhasil karena verifikasi deterministik langsung mendeteksi ketidaksesuaian dan menolak data tersebut.

---

## 18. Keterbatasan Sistem

Secara eksplisit, proyek ini memiliki keterbatasan berikut:
1. Menggunakan simulasi blockchain lokal satu node (belum menerapkan jaringan peer-to-peer terdistribusi).
2. Belum mengimplementasikan mekanisme konsensus seperti Proof of Work (PoW), Proof of Stake (PoS), atau BFT.
3. Belum menyelesaikan seluruh permasalahan *double spending* pada sistem terdistribusi.
4. Belum memiliki perlindungan terhadap serangan mayoritas (*51% attack*) maupun *Sybil attack*.
5. SHA-256 *hash chaining* bukan pengganti mekanisme konsensus jaringan.
6. ECDSA memberikan autentikasi dan verifikasi integritas data, bukan enkripsi kerahasiaan isi transaksi.
7. Sistem ini merupakan demonstrasi akademik mata kuliah Kriptografi, bukan implementasi blockchain produksi.

---

## 19. Kesimpulan

Proyek ini berhasil merancang, membangun, menguji, dan mendokumentasikan aplikasi simulasi blockchain ringan berbasis **ECC (`SECP256R1`)**, **ECDSA-SHA256**, dan **SHA-256** lengkap dengan antarmuka multibahasa (`ID | EN`) dan **Simulasi Serangan**. Hasil 26 pengujian otomatis dan 5 eksperimen serangan membuktikan **Attack Detection Rate sebesar 100%** terhadap transaksi palsu, manipulasi transaksi, impersonasi pengirim, manipulasi block, dan manipulasi rantai, sekaligus menjelaskan peran komplementer antara autentikasi ECDSA dan integritas hash SHA-256.

---

## Referensi

1. Rinaldi Munir, *Bahan Kuliah II4021 / IF4020 Kriptografi: Elliptic Curve Cryptography (Bagian 1 & Bagian 2)*, Sekolah Teknik Elektro dan Informatika, Institut Teknologi Bandung (2023–2025).
2. Andreas Steffen, *Elliptic Curve Cryptography*, Zürcher Hochschule Winterthur.
3. Debdeep Mukhopadhyay, *Elliptic Curve Cryptography*, Department of Computer Science and Engineering, IIT Madras.
4. NIST FIPS 186-5, *Digital Signature Standard (DSS)*, National Institute of Standards and Technology (2023).
5. NIST FIPS 180-4, *Secure Hash Standard (SHS)*, National Institute of Standards and Technology (2015).
6. Python Cryptographic Authority (`pyca/cryptography`), *Elliptic Curve Cryptography API Documentation*.
