'use strict';
const crypto = require('node:crypto');
const { db } = require('../db');

// 命名权限集中声明；新增管理员专属操作只需在此登记。
const PERMISSIONS = { DELETE_USER: 'users:delete' };
const ADMIN_ONLY_PERMISSIONS = new Set(Object.values(PERMISSIONS));
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function issueSession(res, userId, userAgent = '') {
  const token = crypto.randomBytes(32).toString('hex');
  const expires = new Date(Date.now() + SESSION_TTL_MS).toISOString();
  db.prepare('INSERT INTO sessions (token,user_id,expires_at,user_agent) VALUES (?,?,?,?)')
    .run(token, userId, expires, String(userAgent).slice(0, 300));
  res.cookie('jdhm_session', token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production' || process.env.COOKIE_SECURE === '1',
    maxAge: SESSION_TTL_MS,
  });
  return token;
}

function clearSession(req, res) {
  const token = req.cookies?.jdhm_session;
  if (token) db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
  res.clearCookie('jdhm_session');
}

function loadUser(req, _res, next) {
  const token = req.cookies?.jdhm_session;
  req.user = null;
  if (token) {
    const row = db.prepare(`SELECT u.id,u.name,u.email,u.role,u.status
      FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token = ? AND s.expires_at > datetime('now')`).get(token);
    if (row?.status === 'active') req.user = row;
  }
  next();
}

function requireAuth(req, res, next) {
  if (!req.user) return res.status(401).json({ error: '请先登录' });
  next();
}

function requireAdmin(req, res, next) {
  if (!req.user) return res.status(401).json({ error: '请先登录' });
  if (req.user.role !== 'admin') return res.status(403).json({ error: '需要管理员权限' });
  next();
}

// 敏感端点必须由命名权限实际守卫，不能只靠隐藏前端按钮。
function requirePermission(name) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: '请先登录' });
    if (ADMIN_ONLY_PERMISSIONS.has(name) && req.user.role !== 'admin') {
      return res.status(403).json({ error: '需要管理员权限', code: 'PERMISSION_DENIED' });
    }
    next();
  };
}

module.exports = { PERMISSIONS, issueSession, clearSession, loadUser, requireAuth, requireAdmin, requirePermission };
