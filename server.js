'use strict';
require('dotenv').config();
require('express-async-errors');

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const compression = require('compression');
const morgan = require('morgan');
const rateLimit = require('express-rate-limit');
const path = require('path');

const { migrate, getDb } = require('./config/database');

// Routes
const authRoutes = require('./routes/auth');
const candidateRoutes = require('./routes/candidates');
const jobRoutes = require('./routes/jobs');
const formRoutes = require('./routes/forms');
const blogRoutes = require('./routes/blog');
const chatRoutes = require('./routes/chat');

const app = express();
const PORT = process.env.PORT || 5000;
const API = `/api/${process.env.API_VERSION || 'v1'}`;

// ── CORS ──
const allowedOrigins = (process.env.CORS_ORIGINS || 'http://localhost:3000').split(',').map(o => o.trim());
app.use(cors({
  origin(origin, cb) {
    if (!origin || allowedOrigins.includes(origin)) return cb(null, true);
    cb(new Error(`CORS: ${origin} not allowed`));
  },
  credentials: true,
  methods: ['GET','POST','PUT','PATCH','DELETE','OPTIONS'],
  allowedHeaders: ['Content-Type','Authorization']
}));

// ── SECURITY ──
app.use(helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' },
  contentSecurityPolicy: false
}));
app.set('trust proxy', 1);

// ── RATE LIMITING ──
const globalLimiter = rateLimit({
  windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000,
  max: parseInt(process.env.RATE_LIMIT_MAX_REQUESTS) || 200,
  message: { success: false, message: 'Too many requests, please try again later.' },
  standardHeaders: true,
  legacyHeaders: false
});

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: parseInt(process.env.AUTH_RATE_LIMIT_MAX) || 10,
  message: { success: false, message: 'Too many login attempts. Try again in 15 minutes.' }
});

const chatLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 20,
  message: { success: false, message: 'Chat rate limit exceeded. Please wait a moment.' }
});

app.use(globalLimiter);

// ── PARSING ──
app.use(compression());
app.use(express.json({ limit: '5mb' }));
app.use(express.urlencoded({ extended: true, limit: '5mb' }));

// ── LOGGING ──
if (process.env.NODE_ENV !== 'test') {
  app.use(morgan(process.env.NODE_ENV === 'production' ? 'combined' : 'dev'));
}

// ── STATIC FILES (uploaded resumes) ──
const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(__dirname, '../uploads');
app.use('/uploads', express.static(UPLOAD_DIR, {
  setHeaders(res) {
    res.set('X-Content-Type-Options', 'nosniff');
    res.set('Content-Disposition', 'attachment');
  }
}));

// ── SERVE FRONTEND ──
const FRONTEND_DIR = path.join(__dirname, '../../frontend');
if (require('fs').existsSync(FRONTEND_DIR)) {
  app.use(express.static(FRONTEND_DIR));
}

// ── HEALTH CHECK ──
app.get('/health', (req, res) => {
  res.json({
    success: true,
    status: 'healthy',
    version: '1.0.0',
    env: process.env.NODE_ENV,
    timestamp: new Date().toISOString()
  });
});

// ── API ROUTES ──
app.use(`${API}/auth`, authLimiter, authRoutes);
app.use(`${API}/candidates`, candidateRoutes);
app.use(`${API}/jobs`, jobRoutes);
app.use(`${API}/`, formRoutes);
app.use(`${API}/blog`, blogRoutes);
app.use(`${API}/chat`, chatLimiter, chatRoutes);

// ── API 404 ──
app.use(`${API}/*`, (req, res) => {
  res.status(404).json({ success: false, message: `Route ${req.method} ${req.path} not found` });
});

// ── SPA FALLBACK ──
const fs = require('fs');
app.get('*', (req, res) => {
  const indexPath = path.join(FRONTEND_DIR, 'index.html');
  if (fs.existsSync(indexPath)) {
    res.sendFile(indexPath);
  } else {
    res.json({ success: true, message: 'TalentBridge API is running', docs: `${API}/` });
  }
});

// ── GLOBAL ERROR HANDLER ──
app.use((err, req, res, next) => {
  if (err.name === 'MulterError') {
    return res.status(400).json({ success: false, message: `File upload error: ${err.message}` });
  }
  if (err.message?.includes('Only PDF')) {
    return res.status(400).json({ success: false, message: err.message });
  }
  console.error(`[ERROR] ${req.method} ${req.path}:`, err.message);
  if (process.env.NODE_ENV === 'development') console.error(err.stack);
  res.status(err.status || 500).json({
    success: false,
    message: process.env.NODE_ENV === 'production' ? 'Internal server error' : err.message
  });
});

// ── START ──
async function start() {
  try {
    await migrate();
    await seedAdminUser();
    app.listen(PORT, () => {
      console.log(`\n🚀 TalentBridge API running on port ${PORT}`);
      console.log(`📍 Health: http://localhost:${PORT}/health`);
      console.log(`📡 API:    http://localhost:${PORT}${API}`);
      console.log(`🌍 Env:    ${process.env.NODE_ENV || 'development'}\n`);
    });
  } catch (err) {
    console.error('Failed to start server:', err);
    process.exit(1);
  }
}

async function seedAdminUser() {
  const { queryAll, run } = require('./config/database');
  const { v4: uuidv4 } = require('uuid');
  const bcrypt = require('bcryptjs');

  const existing = queryAll('SELECT id FROM users WHERE email = ?', [process.env.ADMIN_EMAIL || 'admin@talentbridgestaffing.ca']);
  if (!existing.length) {
    const hash = await bcrypt.hash(process.env.ADMIN_DEFAULT_PASSWORD || 'TalentBridge@2025!', 12);
    run(
      'INSERT INTO users (uuid, email, password, name, role) VALUES (?,?,?,?,?)',
      [uuidv4(), process.env.ADMIN_EMAIL || 'admin@talentbridgestaffing.ca', hash, 'Admin User', 'admin']
    );
    console.log('✅ Default admin user created');
    console.log(`   Email: ${process.env.ADMIN_EMAIL || 'admin@talentbridgestaffing.ca'}`);
    console.log(`   Password: ${process.env.ADMIN_DEFAULT_PASSWORD || 'TalentBridge@2025!'}`);
    console.log('   ⚠️  Change this password immediately after first login!\n');
  }
}

if (require.main === module) start();

module.exports = app;
