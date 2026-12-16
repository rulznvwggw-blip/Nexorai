# Troubleshooting & Monitoring

## Cek Kesehatan Sistem
```bash
bash deployment/scripts/health-check.sh
```

## Melihat Log Aplikasi
- **Systemd**: `sudo journalctl -u nexora -f -n 100`
- **Docker**: `docker logs -f --tail 100 nexora-ai`
- **Nginx**: `sudo tail -f /var/log/nginx/error.log`

## Restart Aplikasi
- **Systemd**: `sudo systemctl restart nexora`
- **Docker**: `docker compose -f deployment/docker/docker-compose.yml restart`

## Masalah Umum
- **Port 3000 sudah digunakan**: Periksa dengan `sudo ss -tulpn | grep 3000`.
- **9Router tidak terhubung**: Pastikan `NEXORA_UPSTREAM_URL` dan `NEXORA_UPSTREAM_API_KEY` benar di `.env`, lalu restart service.
- **Webhook PayKita 401**: Pastikan `PAYKITA_WEBHOOK_SECRET` cocok dengan dashboard PayKita dan route `/webhook/paykita` diteruskan Nginx tanpa mengubah body JSON.
- **Error permission folder `data`**: Jalankan `sudo chown -R nexora:nexora /opt/nexora-ai/data && sudo chmod 750 /opt/nexora-ai/data`.
