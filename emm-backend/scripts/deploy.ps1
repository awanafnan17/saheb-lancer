# =============================================================================
# EMM Backend - Windows Deployment Script
# =============================================================================
# This script deploys the EMM backend to Saheb's server.
# It reads deployment variables from environment variables:
#   - $env:DEPLOY_HOST (IP address or domain name of target host)
#   - $env:DEPLOY_USER (SSH user name, default is 'root')
#   - $env:DEPLOY_PASSWORD (optional SSH password for key copy operations)
#   - $env:DEPLOY_KEY_PATH (optional path to SSH private key file)
# =============================================================================

# Dynamic directory mapping (relative to script location)
$PROJECT_DIR = Split-Path -Parent $PSScriptRoot
$REMOTE_DIR = "/var/www/emm-backend"

# Retrieve variables from environment
$SERVER = $env:DEPLOY_HOST
$USER = $env:DEPLOY_USER
$PASSWORD = $env:DEPLOY_PASSWORD
$KEY_PATH = $env:DEPLOY_KEY_PATH

if ([string]::IsNullOrEmpty($SERVER)) {
    Write-Host "Error: DEPLOY_HOST environment variable is not set." -ForegroundColor Red
    Write-Host "Please configure it before running the script:" -ForegroundColor Yellow
    Write-Host "  `$env:DEPLOY_HOST = 'your-server-host'" -ForegroundColor Yellow
    exit 1
}

if ([string]::IsNullOrEmpty($USER)) {
    $USER = "root"
}

# Construct SSH base options
$ssh_opts = "-o StrictHostKeyChecking=no"
if (![string]::IsNullOrEmpty($KEY_PATH)) {
    $ssh_opts += " -i `"$KEY_PATH`""
}

Write-Host ""
Write-Host "============================================" -ForegroundColor Cyan
Write-Host "  EMM Backend - Deploying to $SERVER" -ForegroundColor Cyan
Write-Host "============================================" -ForegroundColor Cyan
Write-Host ""

# ─── Step 1: Copy SSH Key to Server ─────────────────────────────────────────
Write-Host "[1/4] Setting up SSH key auth..." -ForegroundColor Yellow

$pubKeyPath = "$env:USERPROFILE\.ssh\id_ed25519.pub"
if (!(Test-Path $pubKeyPath)) {
    Write-Host "Error: Public key not found at $pubKeyPath." -ForegroundColor Red
    Write-Host "Please generate an SSH key using: ssh-keygen -t ed25519" -ForegroundColor Yellow
    exit 1
}

$pubKey = Get-Content $pubKeyPath
$copy_cmd = "mkdir -p ~/.ssh && echo '$pubKey' >> ~/.ssh/authorized_keys && chmod 600 ~/.ssh/authorized_keys && echo 'SSH key installed successfully'"

if (![string]::IsNullOrEmpty($PASSWORD)) {
    Write-Host "      Using DEPLOY_PASSWORD with sshpass..." -ForegroundColor Yellow
    sshpass -p "$PASSWORD" ssh $ssh_opts "${USER}@${SERVER}" "$copy_cmd"
} else {
    Write-Host "      No DEPLOY_PASSWORD configured. Running standard SSH..." -ForegroundColor Yellow
    Write-Host "      (You may be prompted to enter the SSH password for ${USER}@${SERVER})" -ForegroundColor Yellow
    ssh $ssh_opts "${USER}@${SERVER}" "$copy_cmd"
}

if ($LASTEXITCODE -ne 0) {
    Write-Host "Failed to set up SSH key. Please verify credentials." -ForegroundColor Red
    exit 1
}

Write-Host "SSH key auth configured." -ForegroundColor Green
Write-Host ""

# ─── Step 2: Upload Code ────────────────────────────────────────────────────
Write-Host "[2/4] Uploading code to server..." -ForegroundColor Yellow

# Create the remote directory
ssh $ssh_opts "${USER}@${SERVER}" "mkdir -p ${REMOTE_DIR}"

# Upload using tar over SSH (fast, excludes node_modules and cert private keys)
Write-Host "      Compressing and uploading project files..."
tar -czf - --exclude=node_modules --exclude=.git --exclude="keys/*.pem" -C "$PROJECT_DIR/.." emm-backend | ssh $ssh_opts "${USER}@${SERVER}" "cd /var/www && tar -xzf -"

if ($LASTEXITCODE -ne 0) {
    Write-Host "Upload failed." -ForegroundColor Red
    exit 1
}
Write-Host "      Code uploaded to ${REMOTE_DIR}" -ForegroundColor Green
Write-Host ""

# ─── Step 3: Run Setup Script ───────────────────────────────────────────────
Write-Host "[3/4] Running server setup (Node.js, MongoDB, PM2, Nginx)..." -ForegroundColor Yellow
Write-Host "      This may take 3-5 minutes on first run." -ForegroundColor Yellow
Write-Host ""

ssh $ssh_opts "${USER}@${SERVER}" "cd ${REMOTE_DIR} && bash scripts/setup.sh"

if ($LASTEXITCODE -ne 0) {
    Write-Host "Setup script reported errors. Check logs." -ForegroundColor Red
    exit 1
}

# ─── Step 4: Verify ─────────────────────────────────────────────────────────
Write-Host ""
Write-Host "[4/4] Verifying deployment..." -ForegroundColor Yellow

Start-Sleep -Seconds 3

# Test health endpoint
try {
    $response = Invoke-RestMethod -Uri "http://${SERVER}/api/v1/health" -Method GET -TimeoutSec 10
    if ($response.success -eq $true) {
        Write-Host ""
        Write-Host "============================================" -ForegroundColor Green
        Write-Host "  DEPLOYMENT SUCCESSFUL!" -ForegroundColor Green
        Write-Host "============================================" -ForegroundColor Green
        Write-Host ""
        Write-Host "  Health:    http://${SERVER}/api/v1/health" -ForegroundColor White
        Write-Host "  Login:     POST http://${SERVER}/api/v1/auth/login" -ForegroundColor White
        Write-Host ""
        Write-Host "  SuperAdmin Credentials:" -ForegroundColor Yellow
        Write-Host "    Email:    (Refer to SEED_ADMIN_EMAIL inside configuration)" -ForegroundColor White
        Write-Host "    Password: (Refer to SEED_ADMIN_PASSWORD inside configuration)" -ForegroundColor White
        Write-Host ""
    }
} catch {
    Write-Host "  Health check via Nginx failed, trying direct port..." -ForegroundColor Yellow
    try {
        $response = Invoke-RestMethod -Uri "http://${SERVER}:3001/api/v1/health" -Method GET -TimeoutSec 10
        Write-Host "  Server is running on port 3001 (Nginx may need configuration)" -ForegroundColor Yellow
    } catch {
        Write-Host "  Could not reach the server. Check PM2 logs:" -ForegroundColor Red
        Write-Host "  ssh $ssh_opts ${USER}@${SERVER} 'pm2 logs emm-backend --lines 20'" -ForegroundColor White
    }
}
