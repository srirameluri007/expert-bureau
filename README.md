# TalentBridge Staffing — Full-Stack Application

Canada's professional staffing and recruitment platform. Built with Node.js/Express backend, SQLite database, and a fully responsive single-file HTML frontend.

## Project Structure

```
talentbridge/
├── frontend/
│   └── index.html              ← Complete responsive website (single file)
│
├── backend/
│   ├── package.json            ← Node.js dependencies
│   ├── .env.example            ← Environment variables template
│   └── src/
│       ├── server.js           ← Express app entry point
│       ├── config/
│       │   ├── database.js     ← SQLite setup + all 11 table migrations
│       │   └── seed.js         ← Sample data seeder
│       ├── middleware/
│       │   ├── auth.js         ← JWT authentication + role authorization
│       │   └── upload.js       ← Multer file upload (PDF/DOC resumes)
│       ├── routes/
│       │   ├── auth.js         ← Login, register, change password
│       │   ├── candidates.js   ← Candidate registration + admin CRUD
│       │   ├── jobs.js         ← Job listings + applications
│       │   ├── forms.js        ← Talent requests, contact, newsletter, dashboard
│       │   ├── blog.js         ← Blog posts (public + admin)
│       │   └── chat.js         ← AI chat (Anthropic API + smart fallback)
│       └── services/
│           └── email.js        ← Nodemailer email templates (6 email types)
│
├── nginx/
│   └── talentbridge.conf       ← Production Nginx config (SSL, proxy, rate limits)
│
├── scripts/
│   └── setup.sh                ← One-command server provisioning script
│
├── docs/
│   └── HOSTING_GUIDE.md        ← Complete step-by-step deployment guide
│
├── Dockerfile                  ← Multi-stage Docker build
├── docker-compose.yml          ← Full stack (API + Nginx + Certbot)
└── ecosystem.config.js         ← PM2 cluster config
```

## Quick Start (Development)

```bash
# 1. Install dependencies
cd backend
npm install

# 2. Configure environment
cp .env.example .env
# Edit .env with your SMTP credentials etc.

# 3. Seed database with sample data
node src/config/seed.js

# 4. Start the server
npm run dev
# API running at http://localhost:5000

# 5. Open frontend
# Open frontend/index.html in browser
# Or serve with: npx serve frontend/
```

## Admin Login

After running seed:
- **Email:** `admin@talentbridgestaffing.ca`
- **Password:** `TalentBridge@2025!`
- ⚠️ Change immediately in production!

## API Base URL

```
http://localhost:5000/api/v1
```

## Key Endpoints

| Endpoint | Method | Auth | Description |
|----------|--------|------|-------------|
| `/health` | GET | ❌ | Health check |
| `/api/v1/auth/login` | POST | ❌ | Admin login → JWT token |
| `/api/v1/candidates/register` | POST | ❌ | Register candidate + upload resume |
| `/api/v1/talent-requests` | POST | ❌ | Submit employer hire request |
| `/api/v1/contact` | POST | ❌ | Contact form submission |
| `/api/v1/jobs` | GET | ❌ | Browse active jobs |
| `/api/v1/jobs/:uuid/apply` | POST | ❌ | Apply to a job |
| `/api/v1/chat` | POST | ❌ | AI recruitment assistant |
| `/api/v1/blog` | GET | ❌ | Blog posts |
| `/api/v1/dashboard/stats` | GET | ✅ | Admin dashboard metrics |
| `/api/v1/candidates` | GET | ✅ | All candidates (paginated) |

## Deployment

See `docs/HOSTING_GUIDE.md` for complete instructions covering:
- **Option A:** VPS (DigitalOcean/Hetzner) with PM2 + Nginx + Let's Encrypt SSL
- **Option B:** Docker Compose deployment
- **Option C:** Vercel (frontend) + Railway (backend) serverless

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Frontend | Vanilla HTML/CSS/JS (zero dependencies) |
| Backend | Node.js 20 + Express 4 |
| Database | SQLite (via sql.js — pure JS, zero native build) |
| Auth | JWT (jsonwebtoken + bcryptjs) |
| Email | Nodemailer (SMTP) |
| File Upload | Multer |
| AI Chat | Anthropic Claude API |
| Process Manager | PM2 (cluster mode) |
| Web Server | Nginx (reverse proxy + SSL) |
| SSL | Let's Encrypt (free) |
| Container | Docker + Docker Compose |

## Database Tables

11 tables created automatically on first run:
`users` · `candidates` · `employers` · `talent_requests` · `jobs` · `applications` · `contacts` · `blog_posts` · `subscribers` · `audit_log` · `sqlite_sequence`

## License

Proprietary — TalentBridge Staffing Inc. © 2025
