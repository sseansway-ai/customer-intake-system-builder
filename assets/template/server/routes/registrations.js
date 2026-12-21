'use strict';
const express = require('express');
const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');
const { db } = require('../db');
const { requireAdmin } = require('../middleware/auth');
const { sendNotification, describeConfig } = require('../utils/mailer');

const router = express.Router();
router.use(requireAdmin);

function publicRow(r) {
  const { password_hash, ...safe } = r;
  return safe;
}

router.get('/', (_req, res) => {
  res.json({ items: db.prepare('SELECT * FROM registration_requests ORDER BY id DESC').all().map(publicRow),
    mail: describeConfig() });
});

router.get('/state', (_req, res) => {
  const rows = db.prepare('SELECT status FROM registration_requests').all();
  res.json({
    pending: rows.filter(r => r.status === 'pending').length,
    approved: rows.filter(r => r.status === 'approved').length,
    rejected: rows.filter(r => r.status === 'rejected').length,
    mail: describeConfig(),
  });
});

// 乐观并发：按 public_id + status + updated_at 条件更新。
function review(action) {
  return (req, res) => {
    const id = String(req.params.id || '');
    const expectedStatus = String(req.body?.expectedStatus || 'pending');
    const expectedUpdatedAt = String(req.body?.expectedUpdatedAt || '');
    const row = db.prepare('SELECT * FROM registration_requests WHERE public_id = ?').get(id);
    if (!row) return res.status(404).json({ code: 'NOT_FOUND', error: '申请不存在' });
    if (row.status !== expectedStatus) return res.status(409).json({ code: 'ALREADY_REVIEWED', error: '申请状态已变化，请刷新' });
    if (expectedUpdatedAt && row.updated_at !== expectedUpdatedAt) {
      return res.status(409).json({ code: 'STALE_REVIEW', error: '页面数据已过期，请刷新后重试' });
    }
    const now = new Date().toISOString();
    const nextStatus = action === 'approve' ? 'approved' : 'rejected';
    let createdUserId = null;
    db.transaction(() => {
      const changed = db.prepare(`UPDATE registration_requests
        SET status=?, reviewed_at=?, reviewed_by=?, review_note=?, updated_at=?
        WHERE public_id=? AND status=? AND updated_at=?`)
        .run(nextStatus, now, String(req.user.id), String(req.body?.note || '').slice(0, 500), now,
             id, expectedStatus, expectedUpdatedAt || row.updated_at);
      if (!changed.changes) throw Object.assign(new Error('并发冲突'), { status: 409, code: 'STALE_REVIEW' });

      if (action === 'approve') {
        let user = db.prepare('SELECT * FROM users WHERE email = ? COLLATE NOCASE').get(row.email);
        if (!user) {
          const info = db.prepare(`INSERT INTO users (name,email,password_hash,role,status)
            VALUES (?,?,?,?,'active')`).run(row.name, row.email, row.password_hash, row.role || 'user');
          createdUserId = Number(info.lastInsertRowid);
        } else {
          db.prepare("UPDATE users SET status='active', updated_at=datetime('now') WHERE id=?").run(user.id);
          createdUserId = user.id;
        }
        // 撤销旧删除墓碑，允许邮箱重新注册后账号存活。
        db.prepare('UPDATE user_delete_tombstones SET revoked_at = ? WHERE email = ? AND revoked_at IS NULL')
          .run(now, row.email);
      }
    })();
    const updated = db.prepare('SELECT * FROM registration_requests WHERE public_id = ?').get(id);
    res.json({ ok: true, request: publicRow(updated), createdUserId });
  };
}

router.post('/:id/approve', review('approve'));
router.post('/:id/reject', review('reject'));

router.post('/:id/notify/retry', async (req, res) => {
  const row = db.prepare('SELECT * FROM registration_requests WHERE public_id = ?').get(String(req.params.id));
  if (!row) return res.status(404).json({ error: '申请不存在' });
  try {
    const status = await sendNotification(row);
    res.json({ ok: true, notification: status });
  } catch (err) {
    res.status(502).json({ error: err.message });
  }
});

module.exports = router;
