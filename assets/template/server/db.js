'use strict';
/** 最小可运行数据库层。生产可替换为 sqlite-adapter 以支持 node:sqlite 回退。 */
const fs = require('node:fs');
const path = require('node:path');
const Database = require('better-sqlite3');
const config = require('./config');

fs.mkdirSync(path.dirname(config.dbPath), { recursive: true });
fs.mkdirSync(config.uploadDir, { recursive: true });

const db = new Database(config.dbPath);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL COLLATE NOCASE UNIQUE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('admin','user')),
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','disabled')),
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    last_login_at TEXT
  );
  CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    expires_at TEXT NOT NULL,
    user_agent TEXT
  );
  CREATE TABLE IF NOT EXISTS customers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL DEFAULT '',
    title TEXT NOT NULL DEFAULT '',
    email TEXT NOT NULL DEFAULT '',
    phone TEXT NOT NULL DEFAULT '',
    whatsapp TEXT NOT NULL DEFAULT '',
    company TEXT NOT NULL DEFAULT '',
    country TEXT NOT NULL DEFAULT '',
    website TEXT NOT NULL DEFAULT '',
    address TEXT NOT NULL DEFAULT '',
    tags TEXT NOT NULL DEFAULT '[]',
    source TEXT NOT NULL DEFAULT '手工录入',
    follow_up_stage TEXT NOT NULL DEFAULT '待处理',
    remark TEXT NOT NULL DEFAULT '',
    card_image TEXT NOT NULL DEFAULT '',
    card_image_available INTEGER NOT NULL DEFAULT 0,
    card_image_reason TEXT NOT NULL DEFAULT '',
    created_by INTEGER,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    search_blob TEXT NOT NULL DEFAULT ''
  );
  CREATE INDEX IF NOT EXISTS idx_customer_search ON customers(search_blob);
  CREATE TABLE IF NOT EXISTS customer_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    customer_id INTEGER,
    action TEXT NOT NULL,
    detail TEXT NOT NULL DEFAULT '',
    actor_id INTEGER,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS registration_requests (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    public_id TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    email TEXT NOT NULL COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'user',
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
    submitted_at TEXT NOT NULL DEFAULT (datetime('now')),
    reviewed_at TEXT,
    reviewed_by TEXT,
    review_note TEXT NOT NULL DEFAULT '',
    notify_status TEXT NOT NULL DEFAULT 'skipped',
    notify_error TEXT NOT NULL DEFAULT '',
    sync_status TEXT NOT NULL DEFAULT 'local',
    sync_error TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS idx_reg_status ON registration_requests(status);
  CREATE TABLE IF NOT EXISTS user_delete_tombstones (
    email TEXT PRIMARY KEY COLLATE NOCASE,
    deleted_at TEXT NOT NULL,
    deleted_by INTEGER,
    revoked_at TEXT
  );
  CREATE TABLE IF NOT EXISTS app_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS mail_messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    kind TEXT NOT NULL,
    recipient TEXT NOT NULL,
    subject TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL,
    error TEXT NOT NULL DEFAULT '',
    related_id TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
`);

// 首次启动创建管理员与示例客户
const bcrypt = require('bcryptjs');
if (!db.prepare('SELECT id FROM users WHERE role = ?').get('admin')) {
  db.prepare(`INSERT INTO users (name,email,password_hash,role,status)
              VALUES (?,?,?,'admin','active')`)
    .run(config.bootstrapAdmin.name, config.bootstrapAdmin.email,
         bcrypt.hashSync(config.bootstrapAdmin.password, 10));
}
if (db.prepare('SELECT count(*) n FROM customers').get().n === 0) {
  const insert = db.prepare(`INSERT INTO customers (name,company,source,search_blob) VALUES (?,?,?,?)`);
  for (const [name, company] of [['示例客户A', '示例公司'], ['示例客户B', '示例公司']]) {
    const blob = `${name} ${company}`.toLowerCase();
    insert.run(name, company, '手工录入', blob);
  }
}

db.prepare("INSERT OR IGNORE INTO app_settings (key,value) VALUES ('displayName',?)")
  .run(config.appSettings.defaultName);

module.exports = { db };
