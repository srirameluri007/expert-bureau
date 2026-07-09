'use strict';
const express = require('express');
const { body, validationResult } = require('express-validator');
const { v4: uuidv4 } = require('uuid');
const { queryAll, run } = require('../config/database');
const { authenticate } = require('../middleware/auth');

const router = express.Router();

function slugify(text) {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
}

// PUBLIC: List published posts
router.get('/', (req, res) => {
  const page = parseInt(req.query.page) || 1;
  const limit = parseInt(req.query.limit) || 10;
  const offset = (page - 1) * limit;
  const category = req.query.category;

  let where = ['is_published = 1'];
  let params = [];
  if (category) { where.push('category = ?'); params.push(category); }

  const whereClause = `WHERE ${where.join(' AND ')}`;
  const total = queryAll(`SELECT COUNT(*) as cnt FROM blog_posts ${whereClause}`, params)[0]?.cnt || 0;
  const posts = queryAll(
    `SELECT p.id, p.uuid, p.title, p.slug, p.excerpt, p.category, p.tags, p.views, p.published_at, p.created_at,
            u.name as author_name
     FROM blog_posts p LEFT JOIN users u ON p.author_id = u.id
     ${whereClause} ORDER BY p.published_at DESC LIMIT ? OFFSET ?`,
    [...params, limit, offset]
  );

  res.json({ success: true, data: posts, pagination: { total, page, limit, pages: Math.ceil(total / limit) } });
});

// PUBLIC: Get single post by slug
router.get('/:slug', (req, res) => {
  const rows = queryAll(
    `SELECT p.*, u.name as author_name FROM blog_posts p
     LEFT JOIN users u ON p.author_id = u.id
     WHERE p.slug = ? AND p.is_published = 1`,
    [req.params.slug]
  );
  if (!rows.length) return res.status(404).json({ success: false, message: 'Post not found' });
  run('UPDATE blog_posts SET views = views + 1 WHERE slug = ?', [req.params.slug]);
  res.json({ success: true, data: rows[0] });
});

// ADMIN: Create post
router.post('/', authenticate,
  [
    body('title').notEmpty().trim(),
    body('content').notEmpty(),
    body('excerpt').optional().trim(),
    body('category').optional().trim()
  ],
  (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ success: false, errors: errors.array() });

    const { title, content, excerpt, category, tags, is_published } = req.body;
    let slug = slugify(title);
    const existing = queryAll('SELECT id FROM blog_posts WHERE slug = ?', [slug]);
    if (existing.length) slug = `${slug}-${Date.now()}`;

    const result = run(
      `INSERT INTO blog_posts (uuid, title, slug, content, excerpt, category, tags, author_id, is_published, published_at)
       VALUES (?,?,?,?,?,?,?,?,?,?)`,
      [uuidv4(), title, slug, content, excerpt || null, category || null, tags || null,
       req.user.id, is_published ? 1 : 0, is_published ? "datetime('now')" : null]
    );

    res.status(201).json({ success: true, message: 'Post created', id: result.lastID, slug });
  }
);

// ADMIN: Update post
router.put('/:uuid', authenticate, (req, res) => {
  const allowed = ['title','content','excerpt','category','tags','is_published','featured_image'];
  const updates = ['updated_at = datetime("now")'];
  const params = [];

  allowed.forEach(f => {
    if (req.body[f] !== undefined) { updates.push(`${f} = ?`); params.push(req.body[f]); }
  });

  if (req.body.is_published === true || req.body.is_published === 1) {
    updates.push('published_at = COALESCE(published_at, datetime("now"))');
  }

  params.push(req.params.uuid);
  run(`UPDATE blog_posts SET ${updates.join(', ')} WHERE uuid = ?`, params);
  res.json({ success: true, message: 'Post updated' });
});

// ADMIN: Delete post
router.delete('/:uuid', authenticate, (req, res) => {
  run('DELETE FROM blog_posts WHERE uuid = ?', [req.params.uuid]);
  res.json({ success: true, message: 'Post deleted' });
});

// ADMIN: All posts (including drafts)
router.get('/admin/all', authenticate, (req, res) => {
  const posts = queryAll(
    `SELECT p.id, p.uuid, p.title, p.slug, p.category, p.is_published, p.views, p.published_at, p.created_at,
            u.name as author_name
     FROM blog_posts p LEFT JOIN users u ON p.author_id = u.id ORDER BY p.created_at DESC`
  );
  res.json({ success: true, data: posts });
});

module.exports = router;
