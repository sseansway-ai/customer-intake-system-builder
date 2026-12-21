'use strict';
const express = require('express');
const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');
const rateLimit = require('express-rate-limit');
const { db } = require('../db');
const { EMAIL_RE } = require('../utils/validate');
const { issueSession, clearSession } = require('../middleware/auth');
const { tryNotifyAdmin } = require('../utils/mailer');

const router = express.Router();
const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 100, standardHeaders: true, legacyHeaders: false });

// 注册只创建待审核申请，不写 users、不签发 Session。
router.post('/register', authLimiter, (req, res) => {
  const name = String(req.body?.name || '').trim().slice(0, 80);
  const email = String(req.body?.email || '').trim().toLowerCase().slice(0, 180);
  const password = String(req.body?.password || '');
  if (!name || !email || !password) return res.status(400).json({ error: '请填写姓名、邮箱和密码' });
  if (!EMAIL_RE.test(email)) return res.status(400).json({ error: '邮箱格式不正确' });
  if (password.length < 8) return res.status(400).json({ error: '密码至少 8 位' });

  const inUsers = db.prepare('SELECT id FROM users WHERE email = ? COLLATE NOCASE').get(email);
  if (inUsers) return res.status(409).json({ code: 'EMAIL_EXISTS', error: '该邮箱已注册' });
  const prior = db.prepare('SELECT status FROM registration_requests WHERE email = ? COLLATE NOCASE ORDER BY id DESC LIMIT 1').get(email);
  const conflict = {
    pending: ['ALREADY_PENDING', '该邮箱已提交申请，等待审核'],
    rejected: ['REJECTED', '该邮箱申请未通过，请联系管理员'],
    approved: ['ALREADY_APPROVED', '该邮箱已通过审核，请直接登录'],
  }[prior?.status];
  if (conflict) return res.status(409).json({ code: conflict[0], error: conflict[1] });

  const publicId = `reg_${Date.now()}_${crypto.randomBytes(6).toString('hex')}`;
  db.prepare(`INSERT INTO registration_requests (public_id,name,email,password_hash,status,submitted_at,updated_at)
              VALUES (?,?,?,?,'pending',datetime('now'),datetime('now'))`)
    .run(publicId, name, email, bcrypt.hashSync(password, 10));

  tryNotifyAdmin(publicId);
  res.status(201).json({ ok: true, request: { publicId, email, status: 'pending' },
    message: '申请已提交，等待管理员审核通过后才能登录' });
});

router.post('/login', authLimiter, (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  const user = db.prepare('SELECT * FROM users WHERE email = ? COLLATE NOCASE').get(email);
  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    const pending = db.prepare("SELECT status FROM registration_requests WHERE email = ? COLLATE NOCASE AND status IN ('pending','rejected') ORDER BY id DESC LIMIT 1").get(email);
    if (pending?.status === 'pending') return res.status(403).json({ code: 'REGISTRATION_NOT_APPROVED', error: '账号正在等待管理员审核' });
    if (pending?.status === 'rejected') return res.status(403).json({ code: 'REJECTED', error: '注册申请未通过，请联系管理员' });
    return res.status(401).json({ error: '邮箱或密码错误' });
  }
  if (user.status !== 'active') return res.status(403).json({ error: '账号已停用' });
  db.prepare("UPDATE users SET last_login_at = datetime('now'), updated_at = datetime('now') WHERE id = ?").run(user.id);
  issueSession(res, user.id, req.get('user-agent'));
  res.json({ user: { id: user.id, name: user.name, email: user.email, role: user.role, status: user.status } });
});

router.post('/logout', (req, res) => { clearSession(req, res); res.json({ ok: true }); });

router.get('/me', (req, res) => {
  const token = req.cookies?.jdhm_session;
  const user = token ? db.prepare(`SELECT u.id,u.name,u.email,u.role,u.status FROM sessions s
    JOIN users u ON u.id=s.user_id WHERE s.token=? AND s.expires_at > datetime('now')`).get(token) : null;
  res.json({ user: user || null });
});

module.exports = router;
