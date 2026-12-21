'use strict';
const express = require('express');
const bcrypt = require('bcryptjs');
const { db } = require('../db');
const { loadUser, requireAdmin, requirePermission, PERMISSIONS } = require('../middleware/auth');

const router = express.Router();
router.use(loadUser);

// 其余端点逐个 requireAdmin；删除端点用命名权限实际守卫。
router.get('/', requireAdmin, (_req, res) => {
  const items = db.prepare('SELECT id,name,email,role,status,created_at,updated_at FROM users ORDER BY id').all();
  res.json({ items, mail: require('../utils/mailer').describeConfig() });
});

router.patch('/:id/role', requireAdmin, (req, res) => {
  const role = String(req.body?.role || '');
  if (!['admin', 'user'].includes(role)) return res.status(400).json({ error: '角色无效' });
  const info = db.prepare("UPDATE users SET role=?, updated_at=datetime('now') WHERE id=?")
    .run(role, Number(req.params.id));
  if (!info.changes) return res.status(404).json({ error: '用户不存在' });
  res.json({ ok: true });
});

router.patch('/:id/status', requireAdmin, (req, res) => {
  const status = String(req.body?.status || '');
  if (!['active', 'disabled'].includes(status)) return res.status(400).json({ error: '状态无效' });
  const info = db.prepare("UPDATE users SET status=?, updated_at=datetime('now') WHERE id=?")
    .run(status, Number(req.params.id));
  if (!info.changes) return res.status(404).json({ error: '用户不存在' });
  if (status === 'disabled') db.prepare('DELETE FROM sessions WHERE user_id=?').run(Number(req.params.id));
  res.json({ ok: true });
});

router.post('/:id/reset-password', requireAdmin, (req, res) => {
  const password = String(req.body?.password || '');
  if (password.length < 8) return res.status(400).json({ error: '新密码至少 8 位' });
  const info = db.prepare("UPDATE users SET password_hash=?, updated_at=datetime('now') WHERE id=?")
    .run(bcrypt.hashSync(password, 10), Number(req.params.id));
  if (!info.changes) return res.status(404).json({ error: '用户不存在' });
  db.prepare('DELETE FROM sessions WHERE user_id=?').run(Number(req.params.id));
  res.json({ ok: true });
});

// 管理员专属删除：事务内写墓碑、清会话、删账号、留审计。
router.delete('/:id', requirePermission(PERMISSIONS.DELETE_USER), (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: '无效的用户 id' });
  if (id === req.user.id) return res.status(400).json({ code: 'SELF_DELETE', error: '不能删除当前账号' });
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  if (!user) return res.status(404).json({ error: '用户不存在' });
  if (user.role === 'admin' && user.status === 'active') {
    const activeAdmins = db.prepare("SELECT count(*) n FROM users WHERE role='admin' AND status='active'").get().n;
    if (activeAdmins <= 1) return res.status(400).json({ code: 'LAST_ADMIN', error: '不能删除最后一名管理员' });
  }
  const deletedAt = new Date().toISOString();
  try {
    db.transaction(() => {
      db.prepare(`INSERT INTO user_delete_tombstones (email,deleted_at,deleted_by,revoked_at)
        VALUES (?,?,?,NULL)
        ON CONFLICT(email) DO UPDATE SET deleted_at=excluded.deleted_at, deleted_by=excluded.deleted_by, revoked_at=NULL`)
        .run(user.email, deletedAt, req.user.id);
      db.prepare('DELETE FROM sessions WHERE user_id=?').run(id);
      db.prepare('DELETE FROM users WHERE id=?').run(id);
      db.prepare("INSERT INTO customer_history (customer_id,action,detail,actor_id) VALUES (NULL,'user_delete',?,?)")
        .run(`删除用户 ${user.name} <${user.email}>`, req.user.id);
    })();
    res.json({ ok: true, id, email: user.email, message: '账号已删除并立即失效' });
  } catch (err) {
    res.status(500).json({ code: 'DELETE_FAILED', error: err.message });
  }
});

module.exports = router;
