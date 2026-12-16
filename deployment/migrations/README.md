# Salinan Migrasi SQL Production

Seluruh file SQL disalin dari `database/schema.sql` dan `database/migrations/` agar paket deployment bersifat mandiri (self-contained). Semua pernyataan menggunakan `CREATE TABLE IF NOT EXISTS` dan `CREATE INDEX IF NOT EXISTS` sehingga aman dijalankan secara incremental.
