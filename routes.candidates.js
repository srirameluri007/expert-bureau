'use strict';
const express = require('express');
const { body, query, validationResult } = require('express-validator');
const { v4: uuidv4 } = require('uuid');
const sanitizeHtml = require('sanitize-html');
const { queryAll, run } = require('../config/database');
const { authenticate, authorize } = require('../middleware/auth');
const { upload } = require('../middleware/upload');
const email = require('../services/email');

const router = express.Router();

// ── PUBLIC: Register as candidate (with optional resume) ──
router.post('/register',
  upload.single('resume'),
  [
    body('first_name').notEmpty().trim().escape(),
    body('last_name').notEmpty().trim().escape(),
    body('email').isEmail().normalizeEmail(),
    body('phone').optional().trim(),
    body('job_title').optional().trim().escape(),
    body('years_experience').optional().trim(),
    body('linkedin_url').optional().isURL(),
    body('availability').optional().isIn(['actively_looking','open','1_month','3_months'])
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ success: false, errors: errors.array() });
    }

    const { first_name, last_name, email: emailAddr, phone, job_title, years_experience, linkedin_url, availability } = req.body;

    // Check duplicate
    const existing = queryAll('SELECT id FROM candidates WHERE email = ?', [emailAddr]);
    if (existing.length) {
      return res.status(409).json({ success: false, message: 'A profile with this email already exists. Contact us to update it.' });
    }

    const candidate = {
      uuid: uuidv4(),
      first_name, last_name,
      email: emailAddr,
      phone: phone || null,
      job_title: job_title || null,
      years_experience: years_experience || null,
      linkedin_url: linkedin_url || null,
      availability: availability || 'actively_looking',
      resume_filename: req.file ? req.file.filename : null,
      resume_path: req.file ? req.file.path : null,
      resume_original: req.file ? req.file.originalname : null,
      source: 'website'
    };

    const result = run(
      `INSERT INTO candidates (uuid, first_name, last_name, email, phone, job_title, years_experience, linkedin_url, availability, resume_filename, resume_path, resume_original, source)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [candidate.uuid, candidate.first_name, candidate.last_name, candidate.email, candidate.phone,
       candidate.job_title, candidate.years_experience, candidate.linkedin_url, candidate.availability,
       candidate.resume_filename, candidate.resume_path, candidate.resume_original, candidate.source]
    );

    // Send emails (non-blocking)
    email.sendCandidateWelcome(candidate).catch(console.error);
    email.sendCandidateNotificationToAdmin({ ...candidate, id: result.lastID }).catch(console.error);

    res.status(201).json({
      success: true,
      message: 'Profile registered successfully! A recruiter will be in touch within 2 business days.',
      candidate: { id: result.lastID, uuid: candidate.uuid, email: candidate.email }
    });
  }
);

// ── ADMIN: Get all candidates (with filtering & pagination) ──
router.get('/', authenticate, (req, res) => {
  const page = parseInt(req.query.page) || 1;
  const limit = parseInt(req.query.limit) || 20;
  const offset = (page - 1) * limit;
  const status = req.query.status;
  const search = req.query.search ? `%${req.query.search}%` : null;

  let where = [];
  let params = [];

  if (status) { where.push('status = ?'); params.push(status); }
  if (search) {
    where.push('(first_name LIKE ? OR last_name LIKE ? OR email LIKE ? OR job_title LIKE ?)');
    params.push(search, search, search, search);
  }

  const whereClause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const total = queryAll(`SELECT COUNT(*) as cnt FROM candidates ${whereClause}`, params)[0]?.cnt || 0;
  const candidates = queryAll(
    `SELECT id, uuid, first_name, last_name, email, phone, job_title, years_experience, availability, status, resume_filename, resume_original, linkedin_url, source, created_at
     FROM candidates ${whereClause} ORDER BY created_at DESC LIMIT ? OFFSET ?`,
    [...params, limit, offset]
  );

  res.json({ success: true, data: candidates, pagination: { total, page, limit, pages: Math.ceil(total / limit) } });
});

// ── ADMIN: Get single candidate ──
router.get('/:uuid', authenticate, (req, res) => {
  const rows = queryAll('SELECT * FROM candidates WHERE uuid = ?', [req.params.uuid]);
  if (!rows.length) return res.status(404).json({ success: false, message: 'Candidate not found' });
  res.json({ success: true, data: rows[0] });
});

// ── ADMIN: Update candidate status/notes ──
router.patch('/:uuid', authenticate,
  [body('status').optional().isIn(['new','screening','active','placed','inactive'])],
  (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ success: false, errors: errors.array() });

    const allowed = ['status', 'notes', 'skills', 'desired_salary', 'assigned_to'];
    const updates = [];
    const params = [];

    allowed.forEach(field => {
      if (req.body[field] !== undefined) {
        updates.push(`${field} = ?`);
        params.push(req.body[field]);
      }
    });

    if (!updates.length) return res.status(400).json({ success: false, message: 'No valid fields to update' });
    updates.push('updated_at = datetime("now")');
    params.push(req.params.uuid);

    run(`UPDATE candidates SET ${updates.join(', ')} WHERE uuid = ?`, params);
    res.json({ success: true, message: 'Candidate updated' });
  }
);

// ── ADMIN: Delete candidate ──
router.delete('/:uuid', authenticate, authorize('admin'), (req, res) => {
  const rows = queryAll('SELECT id FROM candidates WHERE uuid = ?', [req.params.uuid]);
  if (!rows.length) return res.status(404).json({ success: false, message: 'Not found' });
  run('DELETE FROM candidates WHERE uuid = ?', [req.params.uuid]);
  res.json({ success: true, message: 'Candidate deleted' });
});

// ── ADMIN: Stats ──
router.get('/meta/stats', authenticate, (req, res) => {
  const total = queryAll('SELECT COUNT(*) as cnt FROM candidates')[0]?.cnt || 0;
  const byStatus = queryAll('SELECT status, COUNT(*) as cnt FROM candidates GROUP BY status');
  const recent = queryAll('SELECT COUNT(*) as cnt FROM candidates WHERE created_at >= date("now","-7 days")')[0]?.cnt || 0;
  res.json({ success: true, data: { total, byStatus, recentWeek: recent } });
});

module.exports = router;
