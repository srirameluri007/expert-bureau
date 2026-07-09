'use strict';
const express = require('express');
const { body, validationResult } = require('express-validator');
const { v4: uuidv4 } = require('uuid');
const { queryAll, run } = require('../config/database');
const { authenticate, authorize } = require('../middleware/auth');
const { upload } = require('../middleware/upload');
const email = require('../services/email');

const router = express.Router();

// ── PUBLIC: List active jobs with filtering ──
router.get('/', (req, res) => {
  const page = parseInt(req.query.page) || 1;
  const limit = parseInt(req.query.limit) || 20;
  const offset = (page - 1) * limit;

  let where = ['is_active = 1'];
  let params = [];

  if (req.query.category) { where.push('category = ?'); params.push(req.query.category); }
  if (req.query.work_type) { where.push('work_type = ?'); params.push(req.query.work_type); }
  if (req.query.employment_type) { where.push('employment_type = ?'); params.push(req.query.employment_type); }
  if (req.query.search) {
    where.push('(title LIKE ? OR company LIKE ? OR skills_required LIKE ?)');
    const s = `%${req.query.search}%`;
    params.push(s, s, s);
  }

  const whereClause = `WHERE ${where.join(' AND ')}`;
  const total = queryAll(`SELECT COUNT(*) as cnt FROM jobs ${whereClause}`, params)[0]?.cnt || 0;
  const jobs = queryAll(
    `SELECT id, uuid, title, company, location, work_type, employment_type, salary_min, salary_max, salary_period,
            category, skills_required, is_featured, views, applications, created_at, expires_at
     FROM jobs ${whereClause} ORDER BY is_featured DESC, created_at DESC LIMIT ? OFFSET ?`,
    [...params, limit, offset]
  );

  res.json({ success: true, data: jobs, pagination: { total, page, limit, pages: Math.ceil(total / limit) } });
});

// ── PUBLIC: Get single job (increment view) ──
router.get('/:uuid', (req, res) => {
  const rows = queryAll('SELECT * FROM jobs WHERE uuid = ? AND is_active = 1', [req.params.uuid]);
  if (!rows.length) return res.status(404).json({ success: false, message: 'Job not found' });
  run('UPDATE jobs SET views = views + 1 WHERE uuid = ?', [req.params.uuid]);
  res.json({ success: true, data: rows[0] });
});

// ── PUBLIC: Apply to a job ──
router.post('/:uuid/apply',
  upload.single('resume'),
  [
    body('first_name').notEmpty().trim().escape(),
    body('last_name').notEmpty().trim().escape(),
    body('email').isEmail().normalizeEmail(),
    body('phone').optional().trim(),
    body('cover_letter').optional().trim()
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ success: false, errors: errors.array() });

    const job = queryAll('SELECT * FROM jobs WHERE uuid = ? AND is_active = 1', [req.params.uuid])[0];
    if (!job) return res.status(404).json({ success: false, message: 'Job not found or closed' });

    // Check duplicate application
    const dup = queryAll('SELECT id FROM applications WHERE job_id = ? AND email = ?', [job.id, req.body.email]);
    if (dup.length) return res.status(409).json({ success: false, message: 'You have already applied for this position' });

    const application = {
      uuid: uuidv4(),
      job_id: job.id,
      first_name: req.body.first_name,
      last_name: req.body.last_name,
      email: req.body.email,
      phone: req.body.phone || null,
      cover_letter: req.body.cover_letter || null,
      resume_filename: req.file?.filename || null,
      resume_path: req.file?.path || null,
      linkedin_url: req.body.linkedin_url || null
    };

    const result = run(
      `INSERT INTO applications (uuid, job_id, first_name, last_name, email, phone, cover_letter, resume_filename, resume_path, linkedin_url)
       VALUES (?,?,?,?,?,?,?,?,?,?)`,
      [application.uuid, application.job_id, application.first_name, application.last_name,
       application.email, application.phone, application.cover_letter,
       application.resume_filename, application.resume_path, application.linkedin_url]
    );

    run('UPDATE jobs SET applications = applications + 1 WHERE id = ?', [job.id]);

    email.sendApplicationConfirmation(application, job.title).catch(console.error);

    res.status(201).json({
      success: true,
      message: 'Application submitted! We will review your profile and be in touch within 5 business days.',
      application: { id: result.lastID, uuid: application.uuid }
    });
  }
);

// ── ADMIN: Create job ──
router.post('/', authenticate,
  [
    body('title').notEmpty().trim(),
    body('company').notEmpty().trim(),
    body('location').notEmpty().trim(),
    body('category').optional().trim(),
    body('employment_type').optional().isIn(['permanent','contract','contract_to_hire','executive']),
    body('work_type').optional().isIn(['remote','hybrid','onsite'])
  ],
  (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ success: false, errors: errors.array() });

    const { title, company, location, work_type, employment_type, salary_min, salary_max, salary_period,
            category, description, requirements, benefits, skills_required, expires_at } = req.body;

    const result = run(
      `INSERT INTO jobs (uuid, title, company, location, work_type, employment_type, salary_min, salary_max,
        salary_period, category, description, requirements, benefits, skills_required, posted_by, expires_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [uuidv4(), title, company, location, work_type || 'hybrid', employment_type || 'permanent',
       salary_min || null, salary_max || null, salary_period || 'year',
       category || null, description || null, requirements || null, benefits || null,
       skills_required || null, req.user.id, expires_at || null]
    );

    res.status(201).json({ success: true, message: 'Job created', id: result.lastID });
  }
);

// ── ADMIN: Update job ──
router.put('/:uuid', authenticate, (req, res) => {
  const job = queryAll('SELECT id FROM jobs WHERE uuid = ?', [req.params.uuid])[0];
  if (!job) return res.status(404).json({ success: false, message: 'Job not found' });

  const allowed = ['title','company','location','work_type','employment_type','salary_min','salary_max',
                   'salary_period','category','description','requirements','benefits','skills_required',
                   'is_active','is_featured','expires_at'];
  const updates = ['updated_at = datetime("now")'];
  const params = [];

  allowed.forEach(f => {
    if (req.body[f] !== undefined) { updates.push(`${f} = ?`); params.push(req.body[f]); }
  });

  params.push(req.params.uuid);
  run(`UPDATE jobs SET ${updates.join(', ')} WHERE uuid = ?`, params);
  res.json({ success: true, message: 'Job updated' });
});

// ── ADMIN: Delete job ──
router.delete('/:uuid', authenticate, authorize('admin', 'manager'), (req, res) => {
  run('UPDATE jobs SET is_active = 0, updated_at = datetime("now") WHERE uuid = ?', [req.params.uuid]);
  res.json({ success: true, message: 'Job deactivated' });
});

// ── ADMIN: Get applications for a job ──
router.get('/:uuid/applications', authenticate, (req, res) => {
  const job = queryAll('SELECT id FROM jobs WHERE uuid = ?', [req.params.uuid])[0];
  if (!job) return res.status(404).json({ success: false, message: 'Job not found' });
  const applications = queryAll(
    'SELECT * FROM applications WHERE job_id = ? ORDER BY created_at DESC', [job.id]
  );
  res.json({ success: true, data: applications });
});

// ── ADMIN: Stats ──
router.get('/meta/stats', authenticate, (req, res) => {
  const total = queryAll('SELECT COUNT(*) as cnt FROM jobs WHERE is_active = 1')[0]?.cnt || 0;
  const byCategory = queryAll('SELECT category, COUNT(*) as cnt FROM jobs WHERE is_active = 1 GROUP BY category');
  const totalApps = queryAll('SELECT COUNT(*) as cnt FROM applications')[0]?.cnt || 0;
  res.json({ success: true, data: { activeJobs: total, byCategory, totalApplications: totalApps } });
});

module.exports = router;
