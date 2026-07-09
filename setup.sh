#!/bin/bash
# ============================================================
# TalentBridge Staffing - Automated Server Setup Script
# Run as root on a fresh Ubuntu 24.04 server
# Usage: curl -fsSL https://your-deploy-url/setup.sh | bash
# Or: chmod +x scripts/setup.sh && sudo bash scripts/setup.sh
# ============================================================

set -e  # Exit on any error

# Colors
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

log()  { echo -e "${GREEN}[✅ $(date +%H:%M:%S)]${NC} $1"; }
warn() { echo -e "${YELLOW}[⚠️  $(date +%H:%M:%S)]${NC} $1"; }
info() { echo -e "${BLUE}[ℹ️  $(date +%H:%M:%S)]${NC} $1"; }
err()  { echo -e "${RED}[❌ $(date +%H:%M:%S)]${NC} $1"; }

echo ""
echo "╔══════════════════════════════════════════╗"
echo "║   TalentBridge Staffing - Server Setup   ║"
echo "╚══════════════════════════════════════════╝"
echo ""

# ── Require root ──
if [[ $EUID -ne 0 ]]; then
  err "This script must be run as root (use: sudo bash setup.sh)"
  exit 1
fi

# ── Variables ──
APP_USER="talentbridge"
APP_DIR="/var/www/talentbridge"
LOG_DIR="/var/log/talentbridge"
DOMAIN=${DOMAIN:-"talentbridgestaffing.ca"}
NODE_VERSION="20"

# ── Update System ──
info "Updating system packages..."
apt update -qq && apt upgrade -y -qq
log "System updated"

# ── Install Dependencies ──
info "Installing required packages..."
apt install -y -qq \
  curl git nginx ufw fail2ban \
  certbot python3-certbot-nginx \
  build-essential python3 \
  htop unzip jq
log "Packages installed"

# ── Install Node.js ──
info "Installing Node.js ${NODE_VERSION}..."
curl -fsSL https://deb.nodesource.com/setup_${NODE_VERSION}.x | bash - > /dev/null 2>&1
apt install -y -qq nodejs
log "Node.js $(node --version) installed"

# ── Install PM2 ──
info "Installing PM2..."
npm install -g pm2 > /dev/null 2>&1
log "PM2 $(pm2 --version) installed"

# ── Create App User ──
if ! id "$APP_USER" &>/dev/null; then
  info "Creating application user: ${APP_USER}"
  adduser --disabled-password --gecos "" $APP_USER
  log "User ${APP_USER} created"
else
  warn "User ${APP_USER} already exists, skipping"
fi

# ── Create Directories ──
info "Creating application directories..."
mkdir -p $APP_DIR/{backend/{data,uploads/{resumes,documents}},frontend,nginx}
mkdir -p $LOG_DIR
mkdir -p /var/www/certbot
chown -R $APP_USER:$APP_USER $APP_DIR $LOG_DIR
chmod 755 $APP_DIR
log "Directories created"

# ── Firewall ──
info "Configuring UFW firewall..."
ufw --force default deny incoming > /dev/null
ufw --force default allow outgoing > /dev/null
ufw allow ssh > /dev/null
ufw allow 80/tcp > /dev/null
ufw allow 443/tcp > /dev/null
ufw --force enable > /dev/null
log "Firewall configured"

# ── Fail2ban ──
info "Configuring fail2ban..."
cat > /etc/fail2ban/jail.local << 'EOF'
[DEFAULT]
bantime  = 3600
findtime = 600
maxretry = 5

[sshd]
enabled = true

[nginx-http-auth]
enabled = true
EOF
systemctl enable fail2ban > /dev/null
systemctl restart fail2ban > /dev/null
log "Fail2ban configured"

# ── Nginx ──
info "Configuring Nginx..."
rm -f /etc/nginx/sites-enabled/default
cat > /etc/nginx/sites-available/talentbridge-temp << EOF
server {
    listen 80;
    server_name ${DOMAIN} www.${DOMAIN};
    root /var/www/talentbridge/frontend;
    index index.html;

    location /.well-known/acme-challenge/ {
        root /var/www/certbot;
    }

    location /api/ {
        proxy_pass http://127.0.0.1:5000;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
    }

    location / {
        try_files \$uri \$uri/ /index.html;
    }
}
EOF
ln -sf /etc/nginx/sites-available/talentbridge-temp /etc/nginx/sites-enabled/
nginx -t && systemctl enable nginx && systemctl restart nginx
log "Nginx configured (temporary HTTP config)"

# ── PM2 Startup ──
info "Setting up PM2 startup..."
env PATH=$PATH:/usr/bin pm2 startup systemd -u $APP_USER --hp /home/$APP_USER > /dev/null 2>&1 || true
log "PM2 startup configured"

# ── Backup Cron ──
info "Setting up database backup cron..."
(crontab -l 2>/dev/null; echo "0 3 * * * cp ${APP_DIR}/backend/data/talentbridge.db ${APP_DIR}/backend/data/backups/talentbridge_\$(date +\%Y\%m\%d).db 2>/dev/null || true") | crontab -
mkdir -p ${APP_DIR}/backend/data/backups
(crontab -l 2>/dev/null; echo "0 4 * * * find ${APP_DIR}/backend/data/backups/ -name '*.db' -mtime +30 -delete") | crontab -
log "Backup cron configured"

# ── Log Rotation ──
cat > /etc/logrotate.d/talentbridge << EOF
${LOG_DIR}/*.log {
    daily
    rotate 14
    compress
    delaycompress
    missingok
    notifempty
    copytruncate
}
EOF
log "Log rotation configured"

# ── Summary ──
echo ""
echo "╔══════════════════════════════════════════════════════════╗"
echo "║              ✅ Server Setup Complete!                   ║"
echo "╠══════════════════════════════════════════════════════════╣"
echo "║  NEXT STEPS:                                             ║"
echo "║                                                          ║"
echo "║  1. Upload your application files to:                    ║"
echo "║     ${APP_DIR}/                       ║"
echo "║                                                          ║"
echo "║  2. Create your .env file:                               ║"
echo "║     cp ${APP_DIR}/backend/.env.example \\   ║"
echo "║        ${APP_DIR}/backend/.env              ║"
echo "║     nano ${APP_DIR}/backend/.env            ║"
echo "║                                                          ║"
echo "║  3. Install dependencies & seed:                         ║"
echo "║     cd ${APP_DIR}/backend                   ║"
echo "║     npm install --only=production                        ║"
echo "║     node src/config/seed.js                             ║"
echo "║                                                          ║"
echo "║  4. Start the API:                                       ║"
echo "║     pm2 start ecosystem.config.js --env production      ║"
echo "║     pm2 save                                             ║"
echo "║                                                          ║"
echo "║  5. Get SSL certificate:                                 ║"
echo "║     certbot --nginx -d ${DOMAIN} \\     ║"
echo "║       -d www.${DOMAIN}                  ║"
echo "║                                                          ║"
echo "║  See docs/HOSTING_GUIDE.md for full instructions        ║"
echo "╚══════════════════════════════════════════════════════════╝"
echo ""
