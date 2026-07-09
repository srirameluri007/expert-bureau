'use strict';
// ============================================================
// TalentBridge - Database Layer (sql.js pure-JS SQLite)
// For production use better-sqlite3 or PostgreSQL
// ============================================================
const initSqlJs = require('sql.js');
const fs = require('fs');
const path = require('path');

let db = null;
let SQL = null;
const DB_PATH = process.env.DB_PATH || path.join(__dirname, '../../data/talentbridge.db');

async function getDb() {
  if (db) return db;
  SQL = await initSqlJs();

  const dir = path.dirname(DB_PATH);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

  if (fs.existsSync(DB_PATH)) {
    const fileBuffer = fs.readFileSync(DB_PATH);
    db = new SQL.Database(fileBuffer);
  } else {
    db = new SQL.Database();
  }

  // Enable WAL mode equivalent + foreign keys
  db.run('PRAGMA foreign_keys = ON;');
  db.run('PRAGMA journal_mode = MEMORY;');
  return db;
}

function saveDb() {
  if (!db) return;
  const data = db.export();
  const buffer = Buffer.from(data);
  const dir = path.dirname(DB_PATH);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(DB_PATH, buffer);
}

// Wrap db methods to auto-save
function query(sql, params = []) {
  const d = db;
  try {
    const stmt = d.prepare(sql);
    const result = stmt.getAsObject(params);
    stmt.free();
    return result;
  } catch (e) {
    throw e;
  }
}

function queryAll(sql, params = []) {
  const d = db;
  const stmt = d.prepare(sql);
  const rows = [];
  stmt.bind(params);
  while (stmt.step()) {
    rows.push(stmt.getAsObject());
  }
  stmt.free();
  return rows;
}

function run(sql, params = []) {
  const d = db;
  d.run(sql, params);
  saveDb();
  // Return last insert rowid
  const row = queryAll('SELECT last_insert_rowid() as id');
  return { lastID: row[0]?.id, changes: d.getRowsModified() };
}

async function migrate() {
  const d = await getDb();

  // ── USERS (Admin Portal) ──
  d.run(`CREATE TABLE IF NOT EXISTS users (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    uuid        TEXT UNIQUE NOT NULL,
    email       TEXT UNIQUE NOT NULL,
    password    TEXT NOT NULL,
    name        TEXT NOT NULL,
    role        TEXT NOT NULL DEFAULT 'recruiter' CHECK(role IN ('admin','recruiter','manager')),
    is_active   INTEGER DEFAULT 1,
    last_login  TEXT,
    created_at  TEXT DEFAULT (datetime('now')),
    updated_at  TEXT DEFAULT (datetime('now'))
  )`);

  // ── CANDIDATES ──
  d.run(`CREATE TABLE IF NOT EXISTS candidates (
    id                INTEGER PRIMARY KEY AUTOINCREMENT,
    uuid              TEXT UNIQUE NOT NULL,
    first_name        TEXT NOT NULL,
    last_name         TEXT NOT NULL,
    email             TEXT UNIQUE NOT NULL,
    phone             TEXT,
    job_title         TEXT,
    years_experience  TEXT,
    linkedin_url      TEXT,
    availability      TEXT DEFAULT 'actively_looking',
    resume_filename   TEXT,
    resume_path       TEXT,
    resume_original   TEXT,
    status            TEXT DEFAULT 'new' CHECK(status IN ('new','screening','active','placed','inactive')),
    source            TEXT DEFAULT 'website',
    assigned_to       INTEGER REFERENCES users(id),
    notes             TEXT,
    skills            TEXT,
    desired_salary    TEXT,
    preferred_location TEXT,
    work_type         TEXT,
    created_at        TEXT DEFAULT (datetime('now')),
    updated_at        TEXT DEFAULT (datetime('now'))
  )`);

  // ── EMPLOYERS ──
  d.run(`CREATE TABLE IF NOT EXISTS employers (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    uuid            TEXT UNIQUE NOT NULL,
    company_name    TEXT NOT NULL,
    contact_name    TEXT NOT NULL,
    email           TEXT NOT NULL,
    phone           TEXT,
    industry        TEXT,
    company_size    TEXT,
    website         TEXT,
    address         TEXT,
    status          TEXT DEFAULT 'prospect' CHECK(status IN ('prospect','active','inactive','vip')),
    assigned_to     INTEGER REFERENCES users(id),
    notes           TEXT,
    created_at      TEXT DEFAULT (datetime('now')),
    updated_at      TEXT DEFAULT (datetime('now'))
  )`);

  // ── TALENT REQUESTS (from employers) ──
  d.run(`CREATE TABLE IF NOT EXISTS talent_requests (
    id                INTEGER PRIMARY KEY AUTOINCREMENT,
    uuid              TEXT UNIQUE NOT NULL,
    employer_id       INTEGER REFERENCES employers(id),
    company_name      TEXT NOT NULL,
    contact_name      TEXT NOT NULL,
    email             TEXT NOT NULL,
    phone             TEXT,
    role_title        TEXT NOT NULL,
    employment_type   TEXT,
    industry          TEXT,
    target_start_date TEXT,
    salary_range      TEXT,
    description       TEXT,
    requirements      TEXT,
    status            TEXT DEFAULT 'new' CHECK(status IN ('new','in_progress','shortlisted','filled','cancelled')),
    assigned_to       INTEGER REFERENCES users(id),
    priority          TEXT DEFAULT 'normal' CHECK(priority IN ('low','normal','high','urgent')),
    created_at        TEXT DEFAULT (datetime('now')),
    updated_at        TEXT DEFAULT (datetime('now'))
  )`);

  // ── JOB OPENINGS ──
  d.run(`CREATE TABLE IF NOT EXISTS jobs (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    uuid            TEXT UNIQUE NOT NULL,
    title           TEXT NOT NULL,
    company         TEXT NOT NULL,
    location        TEXT NOT NULL,
    work_type       TEXT DEFAULT 'hybrid' CHECK(work_type IN ('remote','hybrid','onsite')),
    employment_type TEXT DEFAULT 'permanent' CHECK(employment_type IN ('permanent','contract','contract_to_hire','executive')),
    salary_min      INTEGER,
    salary_max      INTEGER,
    salary_period   TEXT DEFAULT 'year' CHECK(salary_period IN ('hour','day','month','year')),
    category        TEXT,
    description     TEXT,
    requirements    TEXT,
    benefits        TEXT,
    skills_required TEXT,
    is_active       INTEGER DEFAULT 1,
    is_featured     INTEGER DEFAULT 0,
    views           INTEGER DEFAULT 0,
    applications    INTEGER DEFAULT 0,
    employer_id     INTEGER REFERENCES employers(id),
    request_id      INTEGER REFERENCES talent_requests(id),
    posted_by       INTEGER REFERENCES users(id),
    expires_at      TEXT,
    created_at      TEXT DEFAULT (datetime('now')),
    updated_at      TEXT DEFAULT (datetime('now'))
  )`);

  // ── JOB APPLICATIONS ──
  d.run(`CREATE TABLE IF NOT EXISTS applications (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    uuid            TEXT UNIQUE NOT NULL,
    job_id          INTEGER REFERENCES jobs(id),
    candidate_id    INTEGER REFERENCES candidates(id),
    first_name      TEXT NOT NULL,
    last_name       TEXT NOT NULL,
    email           TEXT NOT NULL,
    phone           TEXT,
    cover_letter    TEXT,
    resume_filename TEXT,
    resume_path     TEXT,
    linkedin_url    TEXT,
    status          TEXT DEFAULT 'applied' CHECK(status IN ('applied','screening','interview','offer','hired','rejected','withdrawn')),
    notes           TEXT,
    assigned_to     INTEGER REFERENCES users(id),
    interview_date  TEXT,
    created_at      TEXT DEFAULT (datetime('now')),
    updated_at      TEXT DEFAULT (datetime('now'))
  )`);

  // ── CONTACT MESSAGES ──
  d.run(`CREATE TABLE IF NOT EXISTS contacts (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    uuid        TEXT UNIQUE NOT NULL,
    name        TEXT NOT NULL,
    email       TEXT NOT NULL,
    user_type   TEXT,
    subject     TEXT,
    message     TEXT NOT NULL,
    status      TEXT DEFAULT 'new' CHECK(status IN ('new','read','replied','archived')),
    ip_address  TEXT,
    created_at  TEXT DEFAULT (datetime('now'))
  )`);

  // ── BLOG POSTS ──
  d.run(`CREATE TABLE IF NOT EXISTS blog_posts (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    uuid        TEXT UNIQUE NOT NULL,
    title       TEXT NOT NULL,
    slug        TEXT UNIQUE NOT NULL,
    excerpt     TEXT,
    content     TEXT,
    category    TEXT,
    tags        TEXT,
    author_id   INTEGER REFERENCES users(id),
    is_published INTEGER DEFAULT 0,
    featured_image TEXT,
    views       INTEGER DEFAULT 0,
    published_at TEXT,
    created_at  TEXT DEFAULT (datetime('now')),
    updated_at  TEXT DEFAULT (datetime('now'))
  )`);

  // ── NEWSLETTER SUBSCRIBERS ──
  d.run(`CREATE TABLE IF NOT EXISTS subscribers (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    email       TEXT UNIQUE NOT NULL,
    name        TEXT,
    status      TEXT DEFAULT 'active' CHECK(status IN ('active','unsubscribed')),
    source      TEXT DEFAULT 'website',
    created_at  TEXT DEFAULT (datetime('now'))
  )`);

  // ── AUDIT LOG ──
  d.run(`CREATE TABLE IF NOT EXISTS audit_log (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id     INTEGER,
    action      TEXT NOT NULL,
    entity      TEXT,
    entity_id   TEXT,
    details     TEXT,
    ip_address  TEXT,
    created_at  TEXT DEFAULT (datetime('now'))
  )`);

  // ── INDEXES ──
  d.run(`CREATE INDEX IF NOT EXISTS idx_candidates_email ON candidates(email)`);
  d.run(`CREATE INDEX IF NOT EXISTS idx_candidates_status ON candidates(status)`);
  d.run(`CREATE INDEX IF NOT EXISTS idx_jobs_active ON jobs(is_active)`);
  d.run(`CREATE INDEX IF NOT EXISTS idx_jobs_category ON jobs(category)`);
  d.run(`CREATE INDEX IF NOT EXISTS idx_applications_job ON applications(job_id)`);
  d.run(`CREATE INDEX IF NOT EXISTS idx_applications_status ON applications(status)`);
  d.run(`CREATE INDEX IF NOT EXISTS idx_contacts_status ON contacts(status)`);

  saveDb();
  console.log('✅ Database migrated successfully');
}

module.exports = { getDb, saveDb, query, queryAll, run, migrate };
