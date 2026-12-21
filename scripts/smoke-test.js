#!/usr/bin/env node
'use strict';
/**
 * 本地烟测：健康、注册待审核、待审核登录拒绝、管理员登录、审核通过、通过后登录。
 * 用法：先启动服务，再执行 node scripts/smoke-test.js [baseUrl]
 * 注意：会在真实库创建测试数据；请仅在隔离/临时环境运行。
 */
const base = (process.argv[2] || 'http://127.0.0.1:3000').replace(/\/$/, '');
let cookie = '';
let failed = 0;

function check(label, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? ` — ${detail}` : ''}`);
  if (!ok) failed++;
}

async function call(method, url, body, useCookie = true) {
  const headers = { 'Content-Type': 'application/json' };
  if (useCookie && cookie) headers.Cookie = cookie;
  const res = await fetch(base + url, { method, headers, body: body ? JSON.stringify(body) : undefined, redirect: 'manual' });
  const setCookie = res.headers.get('set-cookie');
  if (setCookie) cookie = setCookie.split(';')[0];
  const text = await res.text();
  let data = {};
  try { data = JSON.parse(text); } catch { data = { raw: text.slice(0, 200) }; }
  return { status: res.status, data };
}

(async () => {
  const ts = Date.now();
  const email = `smoke-${ts}@example.com`;
  const password = 'SmokeTest#2026';

  const health = await call('GET', '/api/health', null, false);
  check('健康检查 200', health.status === 200 && health.data.ok === true, JSON.stringify(health.data));

  const reg = await call('POST', '/api/auth/register', { name: '烟测用户', email, password }, false);
  check('注册返回 201 且为 pending', reg.status === 201 && reg.data.request?.status === 'pending', JSON.stringify(reg.data));

  const dup = await call('POST', '/api/auth/register', { name: '烟测用户', email, password }, false);
  check('重复注册返回 409 ALREADY_PENDING', dup.status === 409 && dup.data.code === 'ALREADY_PENDING', JSON.stringify(dup.data));

  const pendingLogin = await call('POST', '/api/auth/login', { email, password }, false);
  check('待审核登录被拒 403', pendingLogin.status === 403 && pendingLogin.data.code === 'REGISTRATION_NOT_APPROVED', JSON.stringify(pendingLogin.data));

  // 管理员登录（必须用当前有效密码；环境变量可覆盖）
  const adminEmail = process.env.SMOKE_ADMIN_EMAIL || 'admin@example.com';
  const adminPassword = process.env.SMOKE_ADMIN_PASSWORD || 'change-this-strong-password';
  const admin = await call('POST', '/api/auth/login', { email: adminEmail, password: adminPassword }, false);
  check('管理员登录 200', admin.status === 200 && admin.data.user?.role === 'admin', JSON.stringify(admin.data));
  if (admin.status !== 200) { console.log('\n管理员登录失败，审批步骤跳过。请设置 SMOKE_ADMIN_PASSWORD。'); process.exit(failed ? 1 : 0); }

  const list = await call('GET', '/api/registrations');
  const target = Array.isArray(list.data.items) ? list.data.items.find(r => r.email === email && r.status === 'pending') : null;
  check('审核队列可见待审核申请', Boolean(target));
  if (target) {
    const approved = await call('POST', `/api/registrations/${target.public_id}/approve`,
      { expectedStatus: 'pending', expectedUpdatedAt: target.updated_at });
    check('审核通过 200', approved.status === 200, JSON.stringify(approved.data));
    const stale = await call('POST', `/api/registrations/${target.public_id}/approve`,
      { expectedStatus: 'pending', expectedUpdatedAt: target.updated_at });
    check('重复审核被拒 409', stale.status === 409, JSON.stringify(stale.data));
  }

  cookie = '';
  const finalLogin = await call('POST', '/api/auth/login', { email, password }, false);
  check('审核通过后登录 200', finalLogin.status === 200, JSON.stringify(finalLogin.data));

  console.log(failed ? `\n${failed} 项失败。` : '\n全部烟测通过。');
  process.exit(failed ? 1 : 0);
})().catch((err) => { console.error('烟测异常:', err.message); process.exit(1); });
