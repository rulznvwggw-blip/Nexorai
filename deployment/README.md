# NEXORA AI — Paket Deployment Production (VPS Ubuntu LTS)

Paket ini berisi seluruh skrip, konfigurasi server, migrasi database, dan dokumentasi Bahasa Indonesia untuk menjalankan **NEXORA AI** pada VPS Anda tanpa mengubah kode maupun menghapus data yang sudah ada.

## Stack Aktual Hasil Audit
- **Runtime**: Node.js 22 LTS (`type: "module"`), Express 4 (`server.ts` dijalankan dengan `tsx server.ts`), React 19 + Vite 8 + Tailwind CSS v4.
- **Penyimpanan Runtime**: Atomic JSON store terproteksi di `./data/nexora-phase3.json` dengan enkripsi kredensial VPS AES-256-GCM (`VPS_CREDENTIALS_SECRET`).
- **Migrasi PostgreSQL Siap Pakai**: `database/schema.sql` dan `database/migrations/002`–`005` (juga disalin ke `deployment/migrations/`).
- **Integrasi**: 9Router Gateway, PayKita QRIS (webhook raw-body HMAC-SHA256), SMTP opsional, Standalone Email/Password Auth.

## Mulai Cepat (Native systemd)
```bash
sudo bash deployment/scripts/install.sh
cp deployment/.env.production.example /opt/nexora-ai/.env
nano /opt/nexora-ai/.env
sudo bash deployment/scripts/deploy.sh native
```

## Mulai Cepat (Docker)
```bash
cp deployment/.env.production.example .env
nano .env
bash deployment/scripts/deploy.sh docker
```

## Daftar Dokumentasi
- `docs/VPS-DEPLOYMENT.md` — Panduan deployment pertama, domain, HTTPS, firewall
- `docs/ENVIRONMENT.md` — Penjelasan lengkap setiap environment variable
- `docs/DATABASE-MIGRATION.md` — Strategi migrasi incremental PostgreSQL & rollback
- `docs/BACKUP-RESTORE.md` — Prosedur backup & restore aman
- `docs/TROUBLESHOOTING.md` — Cara cek log, restart, dan mengatasi error umum
