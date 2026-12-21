'use strict';
const path = require('node:path');

const root = path.resolve(__dirname, '..');

module.exports = {
  root,
  port: Number(process.env.PORT || 3000),
  host: process.env.HOST || '0.0.0.0',
  isProd: process.env.NODE_ENV === 'production',
  sessionSecret: process.env.SESSION_SECRET || 'dev-only-secret-change-me',
  dbPath: process.env.DB_PATH || path.join(root, 'data', 'customers.sqlite'),
  uploadDir: process.env.UPLOAD_DIR || path.join(root, 'uploads'),
  ocrLang: process.env.OCR_LANG || 'chi_sim+eng',
  bootstrapAdmin: {
    email: process.env.ADMIN_EMAIL || 'admin@example.com',
    password: process.env.ADMIN_PASSWORD || 'change-this-strong-password',
    name: process.env.ADMIN_NAME || '系统管理员',
  },
  appSettings: { defaultName: '客户信息管理系统' },
  mail: {
    disabled: process.env.AGENT_MAIL_DISABLED === '1',
    mcpUrl: process.env.AGENT_MAIL_MCP_URL || '',
    mcpToken: process.env.AGENT_MAIL_MCP_TOKEN || '',
    mcpContext: process.env.AGENT_MAIL_MCP_CONTEXT || '',
    adminTo: process.env.ADMIN_NOTIFY_EMAIL || '',
    appUrl: (process.env.APP_BASE_URL || 'http://localhost:3000').replace(/\/$/, ''),
  },
  sync: {
    secret: process.env.SYNC_SECRET || '',
    targetUrl: process.env.SYNC_TARGET_URL || '',
    intervalMs: Number(process.env.CLOUD_SYNC_INTERVAL_MS || 600000),
  },
};
