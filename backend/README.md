# Backend — API Blockchain Ringan Berbasis ECC

Backend FastAPI yang menyediakan manajemen dompet ECC (`SECP256R1`), penandatanganan & verifikasi transaksi `ECDSA-SHA256`, penyimpanan & validasi blockchain `SHA-256`, dukungan respons multibahasa (`?lang=id` / `?lang=en`), serta *Attack Simulation Playground* terisolasi.

## Perintah Cepat (*Quick Commands*)

```bash
# Aktifkan virtual environment
source .venv/bin/activate

# Inisialisasi basis data SQLite secara eksplisit
python init_db.py

# Jalankan server pengembangan
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000

# Jalankan rangkaian uji otomatis (26 tes)
pytest app/tests -v
```

Dokumentasi interaktif Swagger UI tersedia di `http://127.0.0.1:8000/docs`.
