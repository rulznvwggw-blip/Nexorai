# Panduan Migrasi Database (Incremental & Aman)

NEXORA AI menyertakan skema PostgreSQL lengkap dan migrasi incremental yang **tidak menghapus tabel lama maupun data**.

## Urutan File Migrasi
1. `database/schema.sql` — Tabel inti Marketplace AI (users, sessions, balances, transactions, usage_logs, dll.)
2. `database/migrations/002_phase2_sync_metadata.sql` — Metadata sinkronisasi model 9Router
3. `database/migrations/003_phase3_auth_keys_paykita.sql` — Autentikasi mandiri, API Key, PayKita orders & webhook events
4. `database/migrations/004_phase4_pricing_and_calculator.sql` — `global_pricing` (default Rp600/1M), `model_pricing_overrides`, `price_change_history`, snapshot tarif pada `usage_logs`
5. `database/migrations/005_phase_vps_marketplace.sql` — 8 tabel VPS (`vps_categories`, `vps_products`, `vps_orders`, `vps_services`, `vps_renewals`, `vps_credentials`, `vps_activation_logs`, `vps_admin_logs`)

## Menjalankan Migrasi (Contoh)
Buat backup terlebih dahulu sebelum menjalankan migrasi pada database yang sudah berisi data:
```bash
pg_dump "$PGDATABASE" > backup_sebelum_migrasi_$(date +%Y%m%d_%H%M%S).sql
psql -v ON_ERROR_STOP=1 -d "$PGDATABASE" -f database/schema.sql
for f in database/migrations/*.sql; do
  echo "Menjalankan $f"
  psql -v ON_ERROR_STOP=1 -d "$PGDATABASE" -f "$f"
done
```

## Rollback
Rollback aplikasi dan rollback database **dipisahkan**. Jangan menurunkan versi skema atau menghapus tabel secara paksa; gunakan restore backup SQL yang diambil sebelum migrasi bila diperlukan.
