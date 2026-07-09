# TalentBridge Staffing — Complete Hosting & Deployment Guide

## Architecture Overview

```
Internet → Cloudflare CDN → Nginx (SSL/Proxy) → Node.js API (PM2 cluster)
                                               → SQLite DB (local file)
                                               → /uploads/ (file storage)
```

---

## Option A — VPS Hosting (Recommended: DigitalOcean / Hetzner / Vultr)

### Cost: ~$12–24 CAD/month

**Recommended Specs:**
- 2 vCPU, 2–4 GB RAM, 50 GB SSD
- Ubuntu 24.04 LTS
- Region: Toronto (TOR1) or closest Canadian datacenter

---

### STEP 1 — Provision Your Server

**DigitalOcean:**
1. Go to cloud.digitalocean.com → Create → Droplets
2. Choose: Ubuntu 24.04 LTS, Basic, Regular CPU, 2GB/2vCPU ($18/mo)
3. Region: Toronto
4. Add SSH key → Create Droplet
5. Note your server IP

**Hetzner (better value):**
1. Go to hetzner.com/cloud → New Project → Add Server
2. Choose: Falkenstein or Helsinki, Ubuntu 24.04, CX22 (€4.51/mo ≈ $7 CAD)
3. Add SSH key → Create

---

### STEP 2 — Point Your Domain

In your domain registrar (Namecheap / GoDaddy):
```
A     talentbridgestaffing.ca      →  YOUR_SERVER_IP
A     www.talentbridgestaffing.ca  →  YOUR_SERVER_IP
```

Wait 5–60 minutes for DNS propagation.

---

### STEP 3 — Initial Server Setup

```bash
# SSH into your server
ssh root@YOUR_SERVER_IP

# Update system
apt update && apt upgrade -y

# Install essentials
apt install -y curl git nginx certbot python3-certbot-nginx ufw fail2ban

# Install Node.js 20
curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
apt install -y nodejs

# Install PM2
npm install -g pm2

# Verify
node --version    # v20.x.x
npm --version     # 10.x.x
nginx -v          # nginx/1.24.x

# Create app user
adduser --disabled-password --gecos "" talentbridge
usermod -aG sudo talentbridge

# Create log directory
mkdir -p /var/log/talentbridge
chown talentbridge:talentbridge /var/log/talentbridge
```

---

### STEP 4 — Firewall Setup

```bash
ufw default deny incoming
ufw default allow outgoing
ufw allow ssh
ufw allow 80/tcp
ufw allow 443/tcp
ufw enable
ufw status
```

---

### STEP 5 — Deploy Application

```bash
# Switch to app user
su - talentbridge

# Create app directory
mkdir -p /var/www/talentbridge
cd /var/www/talentbridge

# Upload your files (from your local machine run):
# scp -r /path/to/talentbridge/ talentbridge@YOUR_SERVER_IP:/var/www/talentbridge/
# OR clone from git:
# git clone https://github.com/YOUR_ORG/talentbridge.git .

# Install dependencies
cd backend
npm install --only=production

# Create .env from template
cp .env.example .env
nano .env
# ↑ Fill in all your values (SMTP, JWT_SECRET, etc.)

# Create required directories
mkdir -p uploads/resumes uploads/documents data

# Set permissions
chmod 700 uploads data
chmod 600 .env

# Run database migrations + seed
node src/config/seed.js

# Copy frontend to web root
mkdir -p /var/www/talentbridge/frontend
cp /var/www/talentbridge/index.html /var/www/talentbridge/frontend/
```

---

### STEP 6 — Configure Nginx

```bash
# As root:
exit

# Copy nginx config
cp /var/www/talentbridge/nginx/talentbridge.conf /etc/nginx/sites-available/talentbridge

# Edit to update paths
nano /etc/nginx/sites-available/talentbridge

# Enable site
ln -s /etc/nginx/sites-available/talentbridge /etc/nginx/sites-enabled/
rm -f /etc/nginx/sites-enabled/default

# Test config
nginx -t

# Start nginx
systemctl enable nginx
systemctl start nginx
```

---

### STEP 7 — SSL Certificate (Free via Let's Encrypt)

```bash
# Obtain certificate (replace with your domain)
certbot --nginx -d talentbridgestaffing.ca -d www.talentbridgestaffing.ca \
  --email hello@talentbridgestaffing.ca \
  --agree-tos \
  --no-eff-email

# Auto-renewal (already set up by certbot, verify with:)
systemctl status certbot.timer

# Test renewal
certbot renew --dry-run
```

---

### STEP 8 — Start with PM2

```bash
su - talentbridge
cd /var/www/talentbridge

# Start app
pm2 start ecosystem.config.js --env production

# Verify running
pm2 status
pm2 logs talentbridge-api --lines 20

# Test API
curl http://localhost:5000/health

# Save process list
pm2 save

# Set up auto-start on reboot
pm2 startup systemd -u talentbridge --hp /home/talentbridge
# Run the command it outputs (as root)
```

---

### STEP 9 — Verify Everything

```bash
# Health check
curl https://talentbridgestaffing.ca/health

# Test candidate registration
curl -X POST https://talentbridgestaffing.ca/api/v1/candidates/register \
  -H "Content-Type: application/json" \
  -d '{"first_name":"Test","last_name":"User","email":"test@test.com"}'

# Test auth
curl -X POST https://talentbridgestaffing.ca/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"admin@talentbridgestaffing.ca","password":"TalentBridge@2025!"}'
```

---

### STEP 10 — Connect Frontend to Backend

Update your `index.html` — find the form `submitForm()` function and replace:
```javascript
// Add at top of <script> tag:
const API_BASE = 'https://talentbridgestaffing.ca/api/v1';

// Update the submitForm function:
async function submitForm(successId, data, endpoint) {
  const res = await fetch(`${API_BASE}/${endpoint}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data)
  });
  const result = await res.json();
  if (result.success) {
    document.getElementById(successId).classList.add('show');
    setTimeout(() => document.getElementById(successId).classList.remove('show'), 5000);
  }
}
```

---

## Option B — Docker Deployment (Easier, More Portable)

```bash
# Install Docker
curl -fsSL https://get.docker.com | bash
usermod -aG docker $USER

# Clone/upload project
cd /var/www
git clone YOUR_REPO talentbridge
cd talentbridge

# Create .env
cp backend/.env.example backend/.env
nano backend/.env

# Start everything
docker compose up -d

# Check logs
docker compose logs -f api

# Get SSL first (with nginx running on port 80):
docker compose run --rm certbot certonly \
  --webroot -w /var/www/certbot \
  -d talentbridgestaffing.ca \
  -d www.talentbridgestaffing.ca

# Restart nginx to pick up certs
docker compose restart nginx
```

---

## Option C — Vercel + Railway (Easiest, Serverless)

### Frontend → Vercel (Free)
1. Push project to GitHub
2. Go to vercel.com → New Project → Import repo
3. Set root directory to `.` (root), framework: Other
4. Deploy → Get URL like `talentbridge.vercel.app`
5. Add custom domain: `talentbridgestaffing.ca`

### Backend → Railway (~$5/month)
1. Go to railway.app → New Project → Deploy from GitHub
2. Select your repo, set root to `backend/`
3. Add environment variables (copy from `.env`)
4. Railway auto-detects Node.js, sets PORT automatically
5. Get your Railway URL: `https://talentbridge-api.up.railway.app`
6. Update `CORS_ORIGINS` to include your Vercel URL

### File Uploads (Railway has ephemeral storage)
- Use **Cloudinary** (free tier) for resume storage
- Or **AWS S3** (free tier: 5GB) with `multer-s3` package

---

## Database Backup

```bash
# Add to crontab (crontab -e):
# Daily backup at 3 AM
0 3 * * * cp /var/www/talentbridge/backend/data/talentbridge.db \
  /var/www/talentbridge/backend/data/backups/talentbridge_$(date +\%Y\%m\%d).db

# Keep only last 30 days
0 4 * * * find /var/www/talentbridge/backend/data/backups/ -name "*.db" -mtime +30 -delete

# Create backup dir
mkdir -p /var/www/talentbridge/backend/data/backups
```

---

## Environment Variables Reference

| Variable | Required | Example |
|---|---|---|
| `NODE_ENV` | Yes | `production` |
| `PORT` | Yes | `5000` |
| `JWT_SECRET` | Yes | 64-char random string |
| `DB_PATH` | Yes | `./data/talentbridge.db` |
| `SMTP_HOST` | Yes | `smtp.gmail.com` |
| `SMTP_USER` | Yes | `hello@talentbridgestaffing.ca` |
| `SMTP_PASS` | Yes | Gmail App Password |
| `CORS_ORIGINS` | Yes | `https://talentbridgestaffing.ca` |
| `ANTHROPIC_API_KEY` | Optional | For AI chat |
| `ADMIN_EMAIL` | Yes | `admin@talentbridgestaffing.ca` |
| `ADMIN_DEFAULT_PASSWORD` | Yes | Change immediately! |

---

## API Endpoints Reference

### Public
| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/health` | Health check |
| POST | `/api/v1/candidates/register` | Register candidate + upload resume |
| POST | `/api/v1/talent-requests` | Submit employer talent request |
| POST | `/api/v1/contact` | Send contact message |
| POST | `/api/v1/subscribe` | Newsletter subscribe |
| GET | `/api/v1/jobs` | List active jobs |
| GET | `/api/v1/jobs/:uuid` | Single job details |
| POST | `/api/v1/jobs/:uuid/apply` | Apply to job |
| GET | `/api/v1/blog` | List blog posts |
| GET | `/api/v1/blog/:slug` | Single blog post |
| POST | `/api/v1/chat` | AI chat |

### Admin (requires JWT Bearer token)
| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/v1/auth/login` | Admin login |
| GET | `/api/v1/auth/me` | Current user |
| GET | `/api/v1/candidates` | All candidates (paginated) |
| PATCH | `/api/v1/candidates/:uuid` | Update candidate |
| GET | `/api/v1/jobs` (admin filter) | All jobs |
| POST | `/api/v1/jobs` | Create job posting |
| PUT | `/api/v1/jobs/:uuid` | Update job |
| GET | `/api/v1/talent-requests` | All talent requests |
| GET | `/api/v1/contact` | All contact messages |
| GET | `/api/v1/applications` | All applications |
| GET | `/api/v1/dashboard/stats` | Dashboard metrics |
| GET | `/api/v1/blog/admin/all` | All posts incl. drafts |

---

## Post-Launch Checklist

- [ ] Change admin password immediately after first login
- [ ] Configure real SMTP credentials (Gmail App Password or SendGrid)
- [ ] Set a strong JWT_SECRET (minimum 32 random characters)
- [ ] Enable Cloudflare proxy for DDoS protection (free plan)
- [ ] Set up database backup cron job
- [ ] Configure Google Analytics (add tracking code to index.html)
- [ ] Register with Google Search Console
- [ ] Submit sitemap.xml to Google
- [ ] Test all forms end-to-end (candidate, employer, contact)
- [ ] Test file upload (PDF resume)
- [ ] Verify email delivery for all confirmation emails
- [ ] Set up uptime monitoring (UptimeRobot free tier)
- [ ] Configure ANTHROPIC_API_KEY for live AI chat

---

## Maintenance Commands

```bash
# View API logs
pm2 logs talentbridge-api

# Restart API
pm2 restart talentbridge-api

# Update application
cd /var/www/talentbridge
git pull origin main
cd backend && npm install --only=production
pm2 restart talentbridge-api

# Check disk usage
df -h
du -sh backend/uploads/ backend/data/

# Monitor CPU/Memory
pm2 monit

# Nginx logs
tail -f /var/log/nginx/talentbridge_access.log
tail -f /var/log/nginx/talentbridge_error.log
```

---

## Estimated Monthly Costs

| Option | Server | Domain | Email | Total |
|--------|--------|--------|-------|-------|
| Hetzner VPS | $7 CAD | $15/yr | Free (Gmail) | **~$9/mo** |
| DigitalOcean | $18 CAD | $15/yr | Free (Gmail) | **~$20/mo** |
| Vercel + Railway | $5 CAD | $15/yr | Free (SendGrid) | **~$7/mo** |

*SSL certificate is FREE via Let's Encrypt. Cloudflare CDN is FREE.*
