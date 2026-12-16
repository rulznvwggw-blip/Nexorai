# Daftar Environment Variables NEXORA AI

Semua variabel di bawah ini diaudit langsung dari `server.ts` dan `server/`.

| Kelompok | Variabel | Wajib | Keterangan |
|---|---|---|---|
| Aplikasi | `NODE_ENV` | Ya | Set `production` di VPS |
| Aplikasi | `PORT` | Tidak | Default `3000` |
| Aplikasi | `APP_URL` / `PUBLIC_APP_URL` | Ya | URL publik HTTPS untuk callback PayKita & link |
| Keamanan | `API_KEY_PEPPER` | Ya | Secret acak untuk hashing API key pelanggan |
| Keamanan | `VPS_CREDENTIALS_SECRET` | Ya | Kunci AES-256-GCM enkripsi password root VPS |
| Admin Bootstrap | `NEXORA_ADMIN_EMAIL` | Opsional | Email admin awal (bootstrap sekali) |
| Admin Bootstrap | `NEXORA_ADMIN_PASSWORD` | Opsional | Password admin awal (min 16 karakter) |
| 9Router | `NEXORA_UPSTREAM_URL` | Ya | Base URL 9Router (`NINEROUTER_BASE_URL` juga didukung) |
| 9Router | `NEXORA_UPSTREAM_API_KEY` | Ya | API Key 9Router (`NINEROUTER_API_KEY` juga didukung) |
| PayKita | `PAYKITA_API_BASE_URL` | Ya | Default `https://pay.digikita.id/api` |
| PayKita | `PAYKITA_API_KEY` | Untuk QRIS | API Key merchant PayKita |
| PayKita | `PAYKITA_WEBHOOK_SECRET` | Untuk QRIS | Secret verifikasi HMAC-SHA256 webhook |
| Email | `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM` | Opsional | Email verifikasi & reset password |
| PostgreSQL | `PGHOST`, `PGPORT`, `PGDATABASE`, `PGUSER`, `PGPASSWORD` | Opsional | Saat beralih dari JSON store ke PostgreSQL |

Jangan pernah memasukkan nilai asli ke repository Git atau membagikannya di log publik.
