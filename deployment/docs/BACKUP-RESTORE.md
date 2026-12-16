# Panduan Backup & Restore

## Membuat Backup
```bash
sudo bash deployment/scripts/backup.sh
```
Backup tersimpan di `/var/backups/nexora-ai/nexora_backup_YYYYMMDD_HHMMSS/` dengan permission `700`/`600` sehingga tidak menimpa backup lama dan tidak menyertakan file `.env` asli secara otomatis.

## Enkripsi Backup (Disarankan)
```bash
gpg --symmetric --cipher-algo AES256 /var/backups/nexora-ai/nexora_backup_YYYYMMDD_HHMMSS/data.tar.gz
```

## Melakukan Restore
```bash
sudo bash deployment/scripts/restore.sh /var/backups/nexora-ai/nexora_backup_YYYYMMDD_HHMMSS
```
Skrip akan membuat salinan keamanan dari folder `data/` saat ini dan meminta konfirmasi ketik `RESTORE` sebelum menimpa data.
