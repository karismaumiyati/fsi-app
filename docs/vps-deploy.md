# VPS Deployment

This repo is a pnpm monorepo with React/Vite frontend, Express backend, Prisma, MySQL/MariaDB, and optional Redis-backed jobs.

## Required Versions

- Ubuntu 22.04/24.04 or another current Linux VPS
- Node.js 22.x
- pnpm 11.x via Corepack
- MySQL 8 or MariaDB 11
- Nginx
- PM2, if running directly without Docker

## Option A: Docker Compose

```bash
git clone https://github.com/karismaumiyati/fsi-app.git
cd fsi-app
cp .env.production.example .env.production
nano .env.production
```

Set `APP_URL`, `DATABASE_URL`, `MYSQL_PASSWORD`, `MYSQL_ROOT_PASSWORD`, `JWT_SECRET`, `JWT_REFRESH_SECRET`, and `INTEGRATION_ENCRYPTION_KEY`. Do not use the example secrets.

```bash
docker compose --env-file .env.production -f docker-compose.prod.yml build
docker compose --env-file .env.production -f docker-compose.prod.yml up -d mysql redis
docker compose --env-file .env.production -f docker-compose.prod.yml run --rm migrate
docker compose --env-file .env.production -f docker-compose.prod.yml up -d
docker compose --env-file .env.production -f docker-compose.prod.yml ps
docker compose --env-file .env.production -f docker-compose.prod.yml logs -f backend
```

For a demo database only, seed after schema sync:

```bash
docker compose --env-file .env.production -f docker-compose.prod.yml run --rm migrate pnpm --filter @isp/backend prisma:seed
```

Open the app at `http://YOUR_VPS_IP` or the configured domain. Login with `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD` only when you intentionally ran the seed command.

## Option B: Node + PM2 + Nginx

Install runtime:

```bash
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt-get install -y nodejs nginx mysql-server redis-server
sudo corepack enable
corepack prepare pnpm@11.16.0 --activate
sudo npm install -g pm2
```

Create database:

```bash
sudo mysql
```

```sql
CREATE DATABASE isp_management CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'isp_user'@'localhost' IDENTIFIED BY 'REPLACE_WITH_STRONG_PASSWORD';
GRANT ALL PRIVILEGES ON isp_management.* TO 'isp_user'@'localhost';
FLUSH PRIVILEGES;
EXIT;
```

Prepare app:

```bash
git clone https://github.com/karismaumiyati/fsi-app.git /var/www/fsi-app
cd /var/www/fsi-app
cp .env.production.example .env
nano .env
pnpm install --frozen-lockfile
pnpm db:generate
pnpm db:validate
pnpm db:push
pnpm build
```

For direct PM2 deployment on the same VPS as MySQL, set:

```bash
DATABASE_URL=mysql://isp_user:REPLACE_WITH_STRONG_PASSWORD@127.0.0.1:3306/isp_management
REDIS_URL=redis://127.0.0.1:6379
APP_URL=http://YOUR_DOMAIN_OR_IP
```

For demo data only:

```bash
pnpm db:seed
```

Start backend:

```bash
pm2 start apps/backend/dist/server.js --name fsi-backend --cwd /var/www/fsi-app --env production
pm2 save
pm2 status
pm2 logs fsi-backend
```

Serve frontend and proxy API:

```bash
sudo tee /etc/nginx/sites-available/fsi-app >/dev/null <<'NGINX'
server {
    listen 80;
    server_name YOUR_DOMAIN_OR_IP;

    root /var/www/fsi-app/apps/frontend/dist;
    index index.html;

    location /api/v1/ {
        proxy_pass http://127.0.0.1:3000/api/v1/;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    location / {
        try_files $uri $uri/ /index.html;
    }
}
NGINX
sudo ln -sf /etc/nginx/sites-available/fsi-app /etc/nginx/sites-enabled/fsi-app
sudo nginx -t
sudo systemctl reload nginx
```

Firewall:

```bash
sudo ufw allow OpenSSH
sudo ufw allow 'Nginx Full'
sudo ufw enable
```

Restart:

```bash
cd /var/www/fsi-app
git pull
pnpm install --frozen-lockfile
pnpm db:generate
pnpm db:validate
pnpm db:push
pnpm build
pm2 restart fsi-backend
sudo systemctl reload nginx
```

Rollback:

```bash
cd /var/www/fsi-app
git log --oneline -5
git checkout PREVIOUS_COMMIT_SHA
pnpm install --frozen-lockfile
pnpm db:generate
pnpm build
pm2 restart fsi-backend
sudo systemctl reload nginx
```

Check health:

```bash
curl -i http://127.0.0.1:3000/health
curl -i http://YOUR_DOMAIN_OR_IP/api/v1/auth/refresh
pm2 logs fsi-backend --lines 100
sudo tail -n 100 /var/log/nginx/error.log
```
