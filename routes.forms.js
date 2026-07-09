'use strict';
const express = require('express');
const { body, validationResult } = require('express-validator');
const { v4: uuidv4 } = require('uuid');
const { queryAll, run } = require('../config/database');
const { authenticate, authorize } = require('../middleware/auth');
const emailSvc = require('../services/email');

const router = express.Router();

// ═══════════════════════════════════════
// TALENT REQUESTS (Employer Hire Form)
// ═══════════════════════════════════════

// PUBLIC: Submit talent request
router.post('/talent-requests',
  [
    body('company_name').notEmpty().trim().escape(),
    body('contact_name').notEmpty().trim().escape(),
    body('email').isEmail().normalizeEmail(),
    body('phone').optional().trim(),
    body('role_title').notEmpty().trim().escape(),
    body('employment_type').optional().trim(),
    body('industry').optional().trim(),
    body('description').optional().trim()
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ success: false, errors: errors.array() });

    const request = {
      uuid: uuidv4(),
      company_name: req.body.company_name,
      contact_name: req.body.contact_name,
      email: req.body.email,
      phone: req.body.phone || null,
      role_title: req.body.role_title,
      employment_type: req.body.employment_type || null,
      industry: req.body.industry || null,
      target_start_date: req.body.target_start_date || null,
      salary_range: req.body.salary_range || null,
      description: req.body.description || null
    };

    const result = run(
      `INSERT INTO talent_requests (uuid, company_name, contact_name, email, phone, role_title,
        employment_type, industry, target_start_date, salary_range, description)
       VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
      [request.uuid, request.company_name, request.contact_name, request.email, request.phone,
       request.role_title, request.employment_type, request.industry, request.target_start_date,
       request.salary_range, request.description]
    );

    emailSvc.sendTalentRequestConfirmation(request).catch(console.error);
    emailSvc.sendTalentRequestToAdmin(request).catch(console.error);

    res.status(201).json({
      success: true,
      message: 'Talent request submitted! A recruiter will follow up within 24 hours.',
      id: result.lastID
    });
  }
);

// ADMIN: Get all talent requests
router.get('/talent-requests', authenticate, (req, res) => {
  const page = parseInt(req.query.page) || 1;
  const limit = parseInt(req.query.limit) || 20;
  const offset = (page - 1) * limit;
  const status = req.query.status;

  let where = status ? ['status = ?'] : [];
  let params = status ? [status] : [];

  const whereClause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const total = queryAll(`SELECT COUNT(*) as cnt FROM talent_requests ${whereClause}`, params)[0]?.cnt || 0;
  const requests = queryAll(
    `SELECT * FROM talent_requests ${whereClause} ORDER BY created_at DESC LIMIT ? OFFSET ?`,
    [...params, limit, offset]
  );

  res.json({ success: true, data: requests, pagination: { total, page, limit, pages: Math.ceil(total / limit) } });
});

// ADMIN: Update talent request
router.patch('/talent-requests/:uuid', authenticate, (req, res) => {
  const allowed = ['status', 'priority', 'notes', 'assigned_to'];
  const updates = ['updated_at = datetime("now")'];
  const params = [];

  allowed.forEach(f => {
    if (req.body[f] !== undefined) { updates.push(`${f} = ?`); params.push(req.body[f]); }
  });

  if (updates.length === 1) return res.status(400).json({ success: false, message: 'Nothing to update' });
  params.push(req.params.uuid);
  run(`UPDATE talent_requests SET ${updates.join(', ')} WHERE uuid = ?`, params);
  res.json({ success: true, message: 'Updated' });
});

// ═══════════════════════════════════════
// CONTACT MESSAGES
// ═══════════════════════════════════════

// PUBLIC: Submit contact form
router.post('/contact',
  [
    body('name').notEmpty().trim().escape(),
    body('email').isEmail().normalizeEmail(),
    body('message').notEmpty().trim().isLength({ min: 10, max: 2000 }),
    body('user_type').optional().trim(),
    body('subject').optional().trim()
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ success: false, errors: errors.array() });

    const contact = {
      uuid: uuidv4(),
      name: req.body.name,
      email: req.body.email,
      user_type: req.body.user_type || null,
      subject: req.body.subject || null,
      message: req.body.message,
      ip_address: req.ip
    };

    run(
      'INSERT INTO contacts (uuid, name, email, user_type, subject, message, ip_address) VALUES (?,?,?,?,?,?,?)',
      [contact.uuid, contact.name, contact.email, contact.user_type, contact.subject, contact.message, contact.ip_address]
    );

    emailSvc.sendContactConfirmation(contact).catch(console.error);
    emailSvc.send(
      process.env.EMAIL_ADMIN,
      `📬 New Contact: ${contact.subject || 'No subject'} from ${contact.name}`,
      `<p><strong>From:</strong> ${contact.name} (${contact.email})</p><p><strong>Type:</strong> ${contact.user_type}</p><p>${contact.message}</p>`
    ).catch(console.error);

    res.status(201).json({ success: true, message: 'Message received! We will reply within 4 business hours.' });
  }
);

// ADMIN: Get contacts
router.get('/contact', authenticate, (req, res) => {
  const status = req.query.status;
  const params = status ? [status] : [];
  const where = status ? 'WHERE status = ?' : '';
  const messages = queryAll(`SELECT * FROM contacts ${where} ORDER BY created_at DESC LIMIT 100`, params);
  res.json({ success: true, data: messages });
});

// ADMIN: Update contact status
router.patch('/contact/:uuid', authenticate, (req, res) => {
  if (!req.body.status) return res.status(400).json({ success: false, message: 'Status required' });
  run('UPDATE contacts SET status = ? WHERE uuid = ?', [req.body.status, req.params.uuid]);
  res.json({ success: true, message: 'Updated' });
});

// ═══════════════════════════════════════
// APPLICATIONS (Admin management)
// ═══════════════════════════════════════

router.get('/applications', authenticate, (req, res) => {
  const status = req.query.status;
  const where = status ? 'WHERE a.status = ?' : '';
  const params = status ? [status] : [];
  const apps = queryAll(
    `SELECT a.*, j.title as job_title, j.company FROM applications a
     LEFT JOIN jobs j ON a.job_id = j.id ${where} ORDER BY a.created_at DESC LIMIT 100`,
    params
  );
  res.json({ success: true, data: apps });
});

router.patch('/applications/:uuid', authenticate, (req, res) => {
  const allowed = ['status', 'notes', 'interview_date', 'assigned_to'];
  const updates = ['updated_at = datetime("now")'];
  const params = [];
  allowed.forEach(f => {
    if (req.body[f] !== undefined) { updates.push(`${f} = ?`); params.push(req.body[f]); }
  });
  params.push(req.params.uuid);
  run(`UPDATE applications SET ${updates.join(', ')} WHERE uuid = ?`, params);
  res.json({ success: true, message: 'Application updated' });
});

// ═══════════════════════════════════════
// NEWSLETTER SUBSCRIBE
// ═══════════════════════════════════════

router.post('/subscribe',
  [body('email').isEmail().normalizeEmail(), body('name').optional().trim()],
  (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ success: false, errors: errors.array() });

    const existing = queryAll('SELECT id, status FROM subscribers WHERE email = ?', [req.body.email]);
    if (existing.length) {
      if (existing[0].status === 'unsubscribed') {
        run('UPDATE subscribers SET status = "active" WHERE email = ?', [req.body.email]);
        return res.json({ success: true, message: 'Welcome back! You are resubscribed.' });
      }
      return res.json({ success: true, message: 'You are already subscribed.' });
    }

    run('INSERT INTO subscribers (email, name) VALUES (?,?)', [req.body.email, req.body.name || null]);
    res.status(201).json({ success: true, message: 'Subscribed successfully!' });
  }
);

// ═══════════════════════════════════════
// DASHBOARD STATS
// ═══════════════════════════════════════

router.get('/dashboard/stats', authenticate, (req, res) => {
  const stats = {
    candidates: {
      total: queryAll('SELECT COUNT(*) as c FROM candidates')[0]?.c || 0,
      new: queryAll('SELECT COUNT(*) as c FROM candidates WHERE status = "new"')[0]?.c || 0,
      active: queryAll('SELECT COUNT(*) as c FROM candidates WHERE status = "active"')[0]?.c || 0,
      placed: queryAll('SELECT COUNT(*) as c FROM candidates WHERE status = "placed"')[0]?.c || 0,
      thisWeek: queryAll('SELECT COUNT(*) as c FROM candidates WHERE created_at >= date("now","-7 days")')[0]?.c || 0
    },
    jobs: {
      active: queryAll('SELECT COUNT(*) as c FROM jobs WHERE is_active = 1')[0]?.c || 0,
      total: queryAll('SELECT COUNT(*) as c FROM jobs')[0]?.c || 0,
      totalApplications: queryAll('SELECT COUNT(*) as c FROM applications')[0]?.c || 0,
      newApplications: queryAll('SELECT COUNT(*) as c FROM applications WHERE status = "applied"')[0]?.c || 0
    },
    requests: {
      total: queryAll('SELECT COUNT(*) as c FROM talent_requests')[0]?.c || 0,
      new: queryAll('SELECT COUNT(*) as c FROM talent_requests WHERE status = "new"')[0]?.c || 0,
      inProgress: queryAll('SELECT COUNT(*) as c FROM talent_requests WHERE status = "in_progress"')[0]?.c || 0
    },
    contacts: {
      unread: queryAll('SELECT COUNT(*) as c FROM contacts WHERE status = "new"')[0]?.c || 0,
      total: queryAll('SELECT COUNT(*) as c FROM contacts')[0]?.c || 0
    },
    subscribers: queryAll('SELECT COUNT(*) as c FROM subscribers WHERE status = "active"')[0]?.c || 0,
    recentCandidates: queryAll(
      'SELECT first_name, last_name, email, job_title, created_at FROM candidates ORDER BY created_at DESC LIMIT 5'
    ),
    recentRequests: queryAll(
      'SELECT company_name, contact_name, role_title, status, created_at FROM talent_requests ORDER BY created_at DESC LIMIT 5'
    )
  };
  res.json({ success: true, data: stats });
});

module.exports = router;
