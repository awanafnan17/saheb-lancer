#!/bin/bash
# =============================================================================
# EMM Backend - One-Command Server Setup Script
# Run on fresh Ubuntu 22.04 VPS: bash setup.sh
# =============================================================================
set -e

echo "============================================"
echo "  EMM Backend - Server Setup"
echo "  Target: Ubuntu 22.04 VPS"
echo "============================================"

# ─── 1. System Update ───────────────────────────────────────────────────────
echo "[1/9] Updating system packages..."
apt update -y && apt upgrade -y

# ─── 2. Install Node.js 20 LTS ──────────────────────────────────────────────
echo "[2/9] Installing Node.js 20 LTS..."
if ! command -v node &> /dev/null || [[ $(node -v | cut -d. -f1 | tr -d v) -lt 20 ]]; then
    curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
    apt install -y nodejs
fi
echo "Node.js: $(node -v)"
echo "npm: $(npm -v)"

# ─── 3. Install MongoDB 7 ───────────────────────────────────────────────────
echo "[3/9] Installing MongoDB 7..."
if ! command -v mongod &> /dev/null; then
    curl -fsSL https://www.mongodb.org/static/pgp/server-7.0.asc | \
        gpg -o /usr/share/keyrings/mongodb-server-7.0.gpg --dearmor
    echo "deb [ arch=amd64,arm64 signed-by=/usr/share/keyrings/mongodb-server-7.0.gpg ] \
        https://repo.mongodb.org/apt/ubuntu jammy/mongodb-org/7.0 multiverse" | \
        tee /etc/apt/sources.list.d/mongodb-org-7.0.list
    apt update -y
    apt install -y mongodb-org
fi
systemctl start mongod || true
systemctl enable mongod || true
echo "MongoDB: $(mongod --version | head -1)"

# ─── 4. Install PM2 ─────────────────────────────────────────────────────────
echo "[4/9] Installing PM2..."
if ! command -v pm2 &> /dev/null; then
    npm install -g pm2
fi
echo "PM2: $(pm2 -v)"

# ─── 5. Install Nginx ───────────────────────────────────────────────────────
echo "[5/9] Installing Nginx..."
if ! command -v nginx &> /dev/null; then
    apt install -y nginx
fi
systemctl start nginx
systemctl enable nginx

# ─── 6. Setup Application ───────────────────────────────────────────────────
echo "[6/9] Setting up application..."
APP_DIR="/var/www/emm-backend"
mkdir -p "$APP_DIR"

# Check if code is already there
if [ ! -f "$APP_DIR/package.json" ]; then
    echo "⚠️  Application code not found at $APP_DIR"
    echo "    Upload your code first, then re-run this script."
    echo ""
    echo "    From your Windows machine, run:"
    echo "    scp -r ./* root@203.0.113.10:/var/www/emm-backend/"
    echo ""
    exit 1
fi

cd "$APP_DIR"

# Install dependencies
echo "Installing npm dependencies..."
npm install --production

# ─── 7. Generate Keys & Configure ───────────────────────────────────────────
echo "[7/9] Generating RSA keys..."
npm run generate-keys 2>/dev/null || echo "Keys already exist"

# Create .env from example if not exists
if [ ! -f .env ]; then
    cp .env.example .env
    # Generate a random cookie secret
    COOKIE_SECRET=$(openssl rand -hex 32)
    sed -i "s/change-this-to-a-random-string-at-least-32-characters-long/$COOKIE_SECRET/" .env
    # Set production mode
    sed -i "s/NODE_ENV=development/NODE_ENV=production/" .env
    sed -i "s/COOKIE_SECURE=false/COOKIE_SECURE=false/" .env  # false until SSL is set up
    echo "✅ .env created. Review and update MONGODB_URI if needed."
fi

# Create logs directory
mkdir -p logs

# ─── 8. Seed SuperAdmin ─────────────────────────────────────────────────────
echo "[8/9] Seeding SuperAdmin account..."
node scripts/seedAdmin.js || echo "SuperAdmin may already exist"

# ─── 9. Start with PM2 ──────────────────────────────────────────────────────
echo "[9/9] Starting application with PM2..."
pm2 delete emm-backend 2>/dev/null || true
pm2 start ecosystem.config.js --env production
pm2 save
pm2 startup systemd -u root --hp /root 2>/dev/null || true

# ─── Configure Nginx ────────────────────────────────────────────────────────
echo "Configuring Nginx..."
cat > /etc/nginx/sites-available/emm << 'NGINX_CONF'
server {
    listen 80;
    server_name 203.0.113.10;
    server_tokens off;

    client_max_body_size 10m;

    # Security headers
    add_header X-Frame-Options "SAMEORIGIN" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header X-XSS-Protection "1; mode=block" always;

    # Gzip
    gzip on;
    gzip_types text/plain application/json;

    # API routes
    location /api/ {
        proxy_pass http://127.0.0.1:3001;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_cache_bypass $http_upgrade;
        proxy_read_timeout 300s;
    }

    # Socket.io
    location /socket.io/ {
        proxy_pass http://127.0.0.1:3001;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_read_timeout 86400s;
        proxy_send_timeout 86400s;
    }

    # Root
    location / {
        proxy_pass http://127.0.0.1:3001;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    }
}
NGINX_CONF

ln -sf /etc/nginx/sites-available/emm /etc/nginx/sites-enabled/emm
rm -f /etc/nginx/sites-enabled/default
nginx -t && systemctl reload nginx

# ─── Firewall ────────────────────────────────────────────────────────────────
echo "Configuring firewall..."
ufw allow 22/tcp
ufw allow 80/tcp
ufw allow 443/tcp
ufw --force enable 2>/dev/null || true

# ─── Done ────────────────────────────────────────────────────────────────────
echo ""
echo "============================================"
echo "  ✅ EMM Backend Deployed Successfully!"
echo "============================================"
echo ""
echo "  Health Check:  curl http://203.0.113.10/api/v1/health"
echo "  Direct:        curl http://203.0.113.10:3001/api/v1/health"
echo "  PM2 Status:    pm2 status"
echo "  PM2 Logs:      pm2 logs emm-backend"
echo ""
echo "  SuperAdmin Login:"
echo "    Email:    admin@emm.local"
echo "    Password: ChangeMe@123456"
echo ""
echo "  ⚠️  Change the default password after first login!"
echo "============================================"
