#!/usr/bin/env node
'use strict';
/**
 * 发布前数据库检查：完整性、必需表、WAL 状态、数据计数。
 * 用法：SQLITE_BACKEND=builtin node scripts/preflight.js [项目目录]
 * 退出码 0 表示可发布，1 表示存在问题。
 */
const path = require('node:path');
const fs = require('node:fs');

const target = path.resolve(process.argv[2] || process.cwd());
const dbPath = path.join(target, 'data', 'customers.sqlite');
let failed = false;

function report(label, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? ` — ${detail}` : ''}`);
  if (!ok) failed = true;
}

if (!fs.existsSync(dbPath)) {
  console.error(`FAIL  数据库不存在: ${dbPath}`);
  process.exit(1);
}

// 优先使用项目自身的 db 层（自动适配 better-sqlite3 / node:sqlite）
let db;
try {
  process.chdir(target);
  db = require(path.join(target, 'server', 'db')).db;
} catch (err) {
  console.error(`FAIL  无法加载数据库层: ${err.message}`);
  process.exit(1);
}

try {
  const integrity = db.pragma('integrity_check', { simple: true });
  report('完整性检查', integrity === 'ok', String(integrity));

  const required = ['users', 'sessions', 'customers', 'customer_history',
    'registration_requests', 'user_delete_tombstones', 'app_settings', 'mail_messages'];
  const existing = db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(r => r.name);
  const missing = required.filter(t => !existing.includes(t));
  report('必需表齐全', missing.length === 0, missing.length ? `缺少: ${missing.join(', ')}` : `${required.length} 张`);

  const adminCount = db.prepare("SELECT count(*) n FROM users WHERE role='admin' AND status='active'").get().n;
  report('至少一名启用管理员', adminCount >= 1, `${adminCount} 名`);

  const counts = db.prepare(`SELECT (SELECT count(*) FROM customers) customers,
    (SELECT count(*) FROM users) users,
    (SELECT count(*) FROM registration_requests) registrations`).get();
  console.log(`INFO  数据计数: 客户=${counts.customers} 账号=${counts.users} 待审核=${counts.registrations}`);

  const wal = db.pragma('journal_mode', { simple: true });
  if (String(wal).toLowerCase() === 'wal') {
    const cp = db.prepare('PRAGMA wal_checkpoint(TRUNCATE)').all()[0];
    report('WAL checkpoint', cp && cp.busy === 0, JSON.stringify(cp || {}));
  } else {
    console.log(`INFO  journal_mode=${wal}，无需 checkpoint`);
  }
} catch (err) {
  report('检查过程异常', false, err.message);
}

console.log(failed ? '\n结论：存在问题，请修复后再发布。' : '\n结论：检查通过，可发布（发布前请另行备份现网数据）。');
process.exit(failed ? 1 : 0);
