'use strict';
const path = require('node:path');
const express = require('express');
const cookieParser = require('cookie-parser');
const helmet = require('helmet');
const config = require('./config');
const { loadUser } = require('./middleware/auth');

const app = express();
app.disable('x-powered-by');

// 开发环境放宽 iframe 响应头以支持工作区预览；生产保持严格。
app.use(helmet({
  contentSecurityPolicy: false,
  frameguard: config.isProd ? { action: 'sameorigin' } : false,
}));

app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true, limit: '2mb' }));
app.use(cookieParser());
app.use(loadUser);

app.get('/api/health', (_req, res) => res.json({ ok: true, service: 'customer-intake', time: new Date().toISOString() }));
app.get('/api/settings', (_req, res) => {
  const { db } = require('./db');
  res.json({ name: db.prepare("SELECT value FROM app_settings WHERE key='displayName'").get()?.value || config.appSettings.defaultName });
});

app.use('/api/auth', require('./routes/auth'));
app.use('/api/customers', require('./routes/customers'));
app.use('/api/users', require('./routes/users'));
app.use('/api/registrations', require('./routes/registrations'));

// 图片读取：需登录，文件名白名单与存在性校验。
app.get('/uploads/:name', loadUser, (req, res) => {
  if (!req.user) return res.status(401).json({ error: '请先登录' });
  const { cardImagePath } = require('./utils/validate');
  const full = cardImagePath(req.params.name);
  if (!full) return res.status(400).json({ error: '非法文件名' });
  const fs = require('node:fs');
  if (!fs.existsSync(full)) return res.status(404).json({ error: '图片不存在' });
  res.sendFile(full);
});

app.use(express.static(path.join(config.root, 'public')));
app.use((_req, res) => res.status(404).json({ error: 'Not Found' }));

app.listen(config.port, config.host, () => {
  console.log(`[customer-intake] listening on http://${config.host}:${config.port}`);
});
