# =============================================================================
# EMM Backend - Deployment Guide
# Ubuntu 22.04 VPS from Zero to Production
# =============================================================================

# ─── STEP 1: System Update ──────────────────────────────────────────────────
sudo apt update && sudo apt upgrade -y

# ─── STEP 2: Install Node.js 20 LTS ─────────────────────────────────────────
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs
node -v   # Should output v20.x.x
npm -v

# ─── STEP 3: Install MongoDB 7 ──────────────────────────────────────────────
# Import MongoDB GPG key
curl -fsSL https://www.mongodb.org/static/pgp/server-7.0.asc | \
  sudo gpg -o /usr/share/keyrings/mongodb-server-7.0.gpg --dearmor

# Add MongoDB repository
echo "deb [ arch=amd64,arm64 signed-by=/usr/share/keyrings/mongodb-server-7.0.gpg ] \
  https://repo.mongodb.org/apt/ubuntu jammy/mongodb-org/7.0 multiverse" | \
  sudo tee /etc/apt/sources.list.d/mongodb-org-7.0.list

sudo apt update
sudo apt install -y mongodb-org

# Start and enable MongoDB
sudo systemctl start mongod
sudo systemctl enable mongod
sudo systemctl status mongod

# Secure MongoDB (create admin user)
mongosh <<EOF
use admin
db.createUser({
  user: "emmadmin",
  pwd: "YOUR_STRONG_PASSWORD_HERE",
  roles: [{ role: "readWrite", db: "emm_db" }]
})
EOF

# Enable authentication in /etc/mongod.conf:
# security:
#   authorization: enabled
# Then restart: sudo systemctl restart mongod

# ─── STEP 4: Install PM2 ────────────────────────────────────────────────────
sudo npm install -g pm2
pm2 -v

# ─── STEP 5: Install Nginx ──────────────────────────────────────────────────
sudo apt install -y nginx
sudo systemctl start nginx
sudo systemctl enable nginx

# ─── STEP 6: Deploy Application Code ────────────────────────────────────────
# Upload your code to the server (git clone, rsync, scp, etc.)
cd /var/www
sudo mkdir emm-backend
sudo chown $USER:$USER emm-backend
# Copy or clone your code into /var/www/emm-backend

cd /var/www/emm-backend
npm install --production

# ─── STEP 7: Generate RSA Keys ──────────────────────────────────────────────
npm run generate-keys
# Secure the private key
chmod 600 keys/private.pem

# ─── STEP 8: Configure Environment ──────────────────────────────────────────
cp .env.example .env
nano .env

# CRITICAL: Update these values in .env:
# NODE_ENV=production
# MONGODB_URI=mongodb://emmadmin:YOUR_PASSWORD@localhost:27017/emm_db?authSource=admin
# COOKIE_SECRET=<generate with: openssl rand -hex 32>
# COOKIE_SECURE=true
# CORS_ALLOWED_ORIGINS=https://your-domain.com
# BCRYPT_ROUNDS=12
# API_BASE_URL=https://your-domain.com

# ─── STEP 9: Seed SuperAdmin Account ────────────────────────────────────────
# Update seed credentials in .env first, then:
node scripts/seedAdmin.js
# IMPORTANT: Change the default password after first login!

# ─── STEP 10: Configure Nginx ───────────────────────────────────────────────
sudo cp nginx.conf /etc/nginx/sites-available/emm
sudo ln -s /etc/nginx/sites-available/emm /etc/nginx/sites-enabled/
sudo rm /etc/nginx/sites-enabled/default

# Edit the config to replace 'your-domain.com' with your actual domain
sudo nano /etc/nginx/sites-available/emm

# Test Nginx config
sudo nginx -t
sudo systemctl reload nginx

# ─── STEP 11: SSL with Let's Encrypt ────────────────────────────────────────
sudo apt install -y certbot python3-certbot-nginx
sudo certbot --nginx -d your-domain.com -d www.your-domain.com

# Auto-renewal test
sudo certbot renew --dry-run

# ─── STEP 12: Start with PM2 ────────────────────────────────────────────────
cd /var/www/emm-backend
pm2 start ecosystem.config.js --env production

# Save PM2 process list (survives reboot)
pm2 save

# Setup PM2 to start on boot
pm2 startup
# Run the command it outputs (sudo env PATH=... pm2 startup ...)

# ─── STEP 13: Verify Everything Works ───────────────────────────────────────

# Health check
curl -s http://localhost:3001/api/v1/health | jq

# Login as SuperAdmin
curl -s -X POST http://localhost:3001/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"admin@emm.local","password":"ChangeMe@123456"}' | jq

# Test protected route (use the token from login response)
TOKEN="<paste access token here>"
curl -s http://localhost:3001/api/v1/users \
  -H "Authorization: Bearer $TOKEN" | jq

# Create a SuperDistributor
curl -s -X POST http://localhost:3001/api/v1/auth/register \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "fullName": "Test Distributor",
    "email": "sd@test.com",
    "phone": "+919876543210",
    "password": "SecurePass@123",
    "role": "superdistributor"
  }' | jq

# ─── STEP 14: Monitoring Commands ───────────────────────────────────────────
pm2 status
pm2 logs emm-backend --lines 50
pm2 monit
pm2 restart emm-backend

# View Nginx logs
sudo tail -f /var/log/nginx/emm_access.log
sudo tail -f /var/log/nginx/emm_error.log

# ─── STEP 15: Firewall (Optional but Recommended) ───────────────────────────
sudo ufw allow 22/tcp    # SSH
sudo ufw allow 80/tcp    # HTTP
sudo ufw allow 443/tcp   # HTTPS
sudo ufw --force enable
# PORT 3001 should NOT be exposed - only Nginx proxies to it
