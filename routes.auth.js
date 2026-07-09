'use strict';
const express = require('express');
const bcrypt = require('bcryptjs');
const { body, validationResult } = require('express-validator');
const { v4: uuidv4 } = require('uuid');
const { queryAll, run } = require('../config/database');
const { generateToken, authenticate, authorize } = require('../middleware/auth');

const router = express.Router();

// POST /api/v1/auth/login
router.post('/login',
  [
    body('email').isEmail().normalizeEmail(),
    body('password').notEmpty().isLength({ min: 6 })
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ success: false, errors: errors.array() });

    const { email, password } = req.body;
    const rows = queryAll('SELECT * FROM users WHERE email = ? AND is_active = 1', [email]);

    if (!rows.length) {
      return res.status(401).json({ success: false, message: 'Invalid credentials' });
    }
    const user = rows[0];
    const match = await bcrypt.compare(password, user.password);
    if (!match) {
      return res.status(401).json({ success: false, message: 'Invalid credentials' });
    }

    run('UPDATE users SET last_login = datetime("now") WHERE id = ?', [user.id]);
    const token = generateToken(user);

    res.json({
      success: true,
      token,
      user: { id: user.id, uuid: user.uuid, email: user.email, name: user.name, role: user.role }
    });
  }
);

// POST /api/v1/auth/register (admin only)
router.post('/register',
  authenticate,
  authorize('admin'),
  [
    body('email').isEmail().normalizeEmail(),
    body('password').isLength({ min: 8 }).withMessage('Password must be at least 8 characters'),
    body('name').notEmpty().trim(),
    body('role').isIn(['admin', 'recruiter', 'manager'])
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ success: false, errors: errors.array() });

    const { email, password, name, role } = req.body;
    const existing = queryAll('SELECT id FROM users WHERE email = ?', [email]);
    if (existing.length) return res.status(409).json({ success: false, message: 'Email already registered' });

    const hashed = await bcrypt.hash(password, parseInt(process.env.BCRYPT_ROUNDS) || 12);
    const result = run(
      'INSERT INTO users (uuid, email, password, name, role) VALUES (?,?,?,?,?)',
      [uuidv4(), email, hashed, name, role]
    );

    res.status(201).json({
      success: true,
      message: 'User created',
      user: { id: result.lastID, email, name, role }
    });
  }
);

// GET /api/v1/auth/me
router.get('/me', authenticate, (req, res) => {
  res.json({ success: true, user: req.user });
});

// POST /api/v1/auth/change-password
router.post('/change-password',
  authenticate,
  [
    body('current_password').notEmpty(),
    body('new_password').isLength({ min: 8 })
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ success: false, errors: errors.array() });

    const rows = queryAll('SELECT password FROM users WHERE id = ?', [req.user.id]);
    const match = await bcrypt.compare(req.body.current_password, rows[0].password);
    if (!match) return res.status(401).json({ success: false, message: 'Current password incorrect' });

    const hashed = await bcrypt.hash(req.body.new_password, 12);
    run('UPDATE users SET password = ?, updated_at = datetime("now") WHERE id = ?', [hashed, req.user.id]);
    res.json({ success: true, message: 'Password updated' });
  }
);

module.exports = router;
