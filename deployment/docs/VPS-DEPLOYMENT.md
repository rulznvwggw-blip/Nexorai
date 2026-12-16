# Panduan Deployment VPS (Ubuntu Server LTS)

## 1. Persyaratan Minimum VPS
- OS: Ubuntu 22.04 LTS atau 24.04 LTS (64-bit)
- RAM: Minimal 1 GB (disarankan 2 GB)
- Disk: Minimal 10 GB ruang kosong
- Port: `22` (SSH), `80` (HTTP), `443` (HTTPS). **Jangan membuka port `3000` atau `5432` ke publik.**

## 2. Upload & Persiapan
```bash
unzip nexora-ai-deployment.zip -d /opt/nexora-ai
cd /opt/nexora-ai
sudo bash deployment/scripts/install.sh
```

## 3. Isi Environment
```bash
cp deployment/.env.production.example /opt/nexora-ai/.env
chmod 600 /opt/nexora-ai/.env
nano /opt/nexora-ai/.env
```
Gunakan `openssl rand -hex 32` untuk `API_KEY_PEPPER` dan `VPS_CREDENTIALS_SECRET`.

## 4. Jalankan Deployment
Pilih **salah satu** metode (jangan jalankan keduanya bersamaan):

### A. Native Systemd (Ringan & direkomendasikan)
```bash
sudo bash deployment/scripts/deploy.sh native
```

### B. Docker Compose
```bash
bash deployment/scripts/deploy.sh docker
```

## 5. Setup Domain & HTTPS (Nginx + Let's Encrypt)
Arahkan DNS record **A** domain Anda ke IP VPS terlebih dahulu.
```bash
sudo cp deployment/nginx/nexora.conf /etc/nginx/sites-available/nexora.conf
sudo sed -i 's/DOMAIN_KAMU/domain-anda.com/g' /etc/nginx/sites-available/nexora.conf
sudo ln -sf /etc/nginx/sites-available/nexora.conf /etc/nginx/sites-enabled/nexora.conf
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d domain-anda.com
```

## 6. Firewall UFW (Periksa SSH Terlebih Dahulu!)
```bash
sudo ufw allow OpenSSH
sudo ufw allow 'Nginx Full'
sudo ufw status
# Aktifkan hanya setelah yakin aturan OpenSSH sudah ada:
# sudo ufw enable
```

## 7. Update & Rollback
```bash
sudo bash deployment/scripts/update.sh native
# Jika terjadi masalah:
sudo bash deployment/scripts/rollback.sh
```
