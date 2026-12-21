'use strict';
const fs = require('node:fs');
const path = require('node:path');
const config = require('../config');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const IMAGE_EXT = new Set(['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp']);

// 图片字段只接受本地裸文件名；任何 URL / 路径 / 控制字符都拒绝。
function safeCardImageName(value) {
  const name = String(value || '').trim();
  if (!name) return '';
  if (/[\u0000-\u001f\u007f]/.test(name)) return '';
  if (/[/\\]/.test(name)) return '';
  if (/^[a-z][a-z0-9+.-]*:/i.test(name)) return ''; // http:, data:, file:
  if (name.startsWith('//')) return '';
  if (name.includes('?') || name.includes('#')) return '';
  if (name.includes('..')) return '';
  const ext = path.extname(name).slice(1).toLowerCase();
  if (!IMAGE_EXT.has(ext)) return '';
  return name;
}

function cardImagePath(name) {
  const safe = safeCardImageName(name);
  if (!safe) return null;
  const full = path.resolve(config.uploadDir, safe);
  const base = path.resolve(config.uploadDir) + path.sep;
  if (!full.startsWith(base)) return null;
  return full;
}

function inspectCardImage(name) {
  const safe = safeCardImageName(name);
  if (!safe) return { available: false, reason: 'illegal' };
  const full = cardImagePath(safe);
  return full && fs.existsSync(full)
    ? { available: true, reason: '' }
    : { available: false, reason: 'missing' };
}

function normalizeCustomer(body) {
  const out = {};
  for (const key of ['name','title','email','phone','whatsapp','company','country','website','address','remark','source','follow_up_stage']) {
    out[key] = String(body?.[key] ?? '').trim().slice(0, 500);
  }
  if (body?.email && !EMAIL_RE.test(out.email)) throw Object.assign(new Error('邮箱格式不正确'), { status: 400 });
  let tags = [];
  if (Array.isArray(body?.tags)) tags = body.tags.map(t => String(t).trim()).filter(Boolean).slice(0, 50);
  else if (typeof body?.tags === 'string') {
    try { const parsed = JSON.parse(body.tags); if (Array.isArray(parsed)) tags = parsed.map(String).slice(0, 50); } catch { /* ignore */ }
  }
  out.tags = JSON.stringify(tags);
  const image = safeCardImageName(body?.card_image);
  if (String(body?.card_image || '') && !image) throw Object.assign(new Error('图片字段必须为本地文件名'), { status: 400 });
  out.card_image = image;
  return out;
}

function searchBlob(c) {
  return [c.name, c.title, c.email, c.phone, c.whatsapp, c.company, c.country, c.website, c.address, c.remark, c.tags]
    .join(' ').toLowerCase();
}

function toPublicCustomer(row) {
  const { password_hash, ...safe } = row;
  const img = inspectCardImage(row.card_image);
  return { ...safe, tags: (() => { try { return JSON.parse(row.tags); } catch { return []; } })(),
    card_image_available: img.available, card_image_reason: img.reason };
}

module.exports = { EMAIL_RE, safeCardImageName, cardImagePath, inspectCardImage, normalizeCustomer, searchBlob, toPublicCustomer };
