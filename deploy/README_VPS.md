# BRAVE AI CCTV VPS Deploy

Production stack runs fully on the VPS with Docker Compose:

- Caddy reverse proxy + automatic HTTPS
- Next.js frontend
- FastAPI backend
- PostgreSQL
- Redis
- MediaMTX for live stream/HLS/recording gateway
- Recording worker for compressed 24-hour archives with 7-day retention

Replace `<VPS_IP>` below with the public IPv4 address of the deployment server.
When moving servers, update DNS, `WEBRTC_ADDITIONAL_HOSTS` on the VPS and the
GitHub Actions deployment secrets together.

Production domain:

```text
brave-ai.web.id
```

## 1. Domainesia DNS

In Domainesia, open `brave-ai.web.id`, then go to DNS management. Add/update this record:

```text
Type: A
Name/Host: @
Value/Target: <VPS_IP>
TTL: default
```

Wait for DNS propagation. It can be minutes, but sometimes takes longer.

Verify from your laptop:

```powershell
nslookup brave-ai.web.id.
```

The answer should include:

```text
<VPS_IP>
```

## 2. VPS firewall

Allow these ports in the cloud firewall. If UFW is already enabled, also run on the VPS:

```bash
sudo ufw allow OpenSSH
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw allow from <PI_PUBLIC_IP> to any port 8554 proto tcp
sudo ufw allow 8189/tcp
sudo ufw allow 8189/udp
```

Ports:

- `80/443`: app + HTTPS certificate challenge through Caddy
- `8554/tcp`: RTSP ingest. Restrict it to the publisher's public IP in the cloud firewall.
- `8189/tcp` and `8189/udp`: WebRTC media
- HLS, WebRTC signaling and playback use HTTPS through Caddy. Keep ports
  `8888`, `8889`, `9996` and `9997` internal to Docker.

## 3. Production env on VPS

The VPS must keep `/opt/brave-ai-cctv/.env.production`. This file is intentionally not synced by CI/CD because it contains the database password, application secret, Gemini key, and incident ingest token.

For domain HTTPS, set:

```bash
cd /opt/brave-ai-cctv
nano .env.production
chmod 600 .env.production
```

```dotenv
APP_HOST=brave-ai.web.id
WEBRTC_ADDITIONAL_HOSTS=brave-ai.web.id,<VPS_IP>
```

Do not change `POSTGRES_PASSWORD` after PostgreSQL has already been initialized unless you also update the database user password.

For centralized Gemini detection, fill these values in `.env.production`:

```dotenv
GEMINI_API_KEY=<server-side-key>
INCIDENT_INGEST_TOKEN=<long-random-token>
AI_DETECTION_ENABLED=true
```

The same `INCIDENT_INGEST_TOKEN` is injected into the API and AI worker by Compose. Keep `AI_DETECTION_ENABLED=false` until the Raspberry Pi stream is stable, then enable it and watch the worker:

```bash
docker compose --env-file .env.production -f docker-compose.prod.yml up -d --build ai-worker api
docker compose --env-file .env.production -f docker-compose.prod.yml logs -f ai-worker
```

## 4. Manual deploy/restart

```bash
cd /opt/brave-ai-cctv
docker compose --env-file .env.production -f docker-compose.prod.yml up -d --build --remove-orphans
docker compose --env-file .env.production -f docker-compose.prod.yml exec -T api alembic upgrade head
docker compose --env-file .env.production -f docker-compose.prod.yml exec -T api python -m app.db.seed
```

Open:

```text
https://brave-ai.web.id
```

Login production:

```text
admin@braveai.school / <ADMIN_PASSWORD dari .env.production>
gurubk@braveai.school / <VIEWER_PASSWORD dari .env.production>
```

## 5. GitHub Actions CI/CD

Workflow file:

```text
.github/workflows/deploy.yml
```

On every push to `main`, GitHub Actions will:

1. Install frontend dependencies.
2. Run `npx tsc --noEmit`.
3. Compile backend Python files.
4. Validate production Compose config.
5. Sync source to `/opt/brave-ai-cctv` via SSH.
6. Rebuild/restart Docker Compose.
7. Run Alembic migration and seed admin serta Guru BK.

Create these repository secrets in GitHub:

```text
VPS_HOST=<VPS_IP>
VPS_USER=ubuntu
VPS_SSH_KEY=<private deployment key matching the public key installed for ubuntu>
APP_DIR=/opt/brave-ai-cctv
```

Set `VPS_USER` explicitly. It must be able to run Docker and write to `APP_DIR`.

Do not put `POSTGRES_PASSWORD` or `SECRET_KEY` in GitHub unless you intentionally want CI to manage the whole `.env.production` file. For this MVP, those secrets stay on the VPS.

## Backup dan ruang disk sebelum demo

Scope lomba cukup memakai satu snapshot PostgreSQL manual sebelum presentasi.
Jalankan dari VPS:

```bash
cd /opt/brave-ai-cctv
sh deploy/check-storage.sh
sh deploy/backup-postgres.sh
ls -lh backups/postgres
```

Skrip backup memverifikasi file dengan `pg_restore --list` dan menjaga snapshot
lokal selama 7 hari. Karena snapshot pada VPS yang sama bukan backup terhadap
kerusakan VPS, salin file terbaru ke laptop sebelum demo:

```powershell
scp ubuntu@<VPS_IP>:/opt/brave-ai-cctv/backups/postgres/brave-ai-<waktu>.dump .
```

Pemeriksaan storage hanya memberi status `AMAN`, `PERINGATAN`, atau `KRITIS`;
skrip tidak menghentikan kamera maupun menghapus rekaman secara otomatis.
Arsip dan evidence clip aplikasi tetap dibersihkan otomatis setelah 7 hari.

## 6. MediaMTX publish test

From a machine with FFmpeg:

```bash
ffmpeg -re -f lavfi -i testsrc=size=1280x720:rate=30 -f lavfi -i anullsrc -c:v libx264 -pix_fmt yuv420p -preset veryfast -tune zerolatency -c:a aac -f rtsp -rtsp_transport tcp rtsp://brave-ai.web.id:8554/camera-1
```

Watch HLS through HTTPS:

```text
https://brave-ai.web.id/hls/camera-1/index.m3u8
```

Browser webcam publish through HTTPS:

```text
https://brave-ai.web.id/webrtc/camera-1/publish
```

Use the same path for the publisher and player. Stop the test publisher before connecting a camera to that path.
