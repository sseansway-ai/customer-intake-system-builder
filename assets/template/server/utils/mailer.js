'use strict';
const config = require('../config');
const { db } = require('../db');

const PROVIDER = 'workbuddy_agent_mail';

function runtimeMcp() {
  if (config.mail.mcpUrl && config.mail.mcpToken) {
    return { url: config.mail.mcpUrl, headers: {
      'Content-Type': 'application/json',
      'Accept': 'application/json, text/event-stream',
      'Authorization': `Bearer ${config.mail.mcpToken}`,
      ...(config.mail.mcpContext ? { 'X-WorkBuddy-MCP-Context': config.mail.mcpContext } : {}),
    } };
  }
  let raw = '';
  try { raw = process.env.CODEBUDDY_MCP_CONFIG || ''; } catch { /* ignore */ }
  if (!raw) return null;
  try {
    const cfg = JSON.parse(raw);
    const entry = cfg?.mcpServers?.['agent-mail'];
    if (!entry?.url) return null;
    return { url: entry.url, headers: { 'Content-Type': 'application/json',
      'Accept': 'application/json, text/event-stream', ...(entry.headers || {}) } };
  } catch { return null; }
}

function configured() { return !config.mail.disabled && Boolean(runtimeMcp()); }

function describeConfig() {
  return { provider: PROVIDER, configured: configured(), adminTo: config.mail.adminTo, appUrl: config.mail.appUrl };
}

function record(kind, recipient, subject, status, error = '', relatedId = '') {
  db.prepare(`INSERT INTO mail_messages (kind,recipient,subject,status,error,related_id)
              VALUES (?,?,?,?,?,?)`).run(kind, recipient, subject, status, String(error).slice(0, 500), relatedId);
}

async function callTool(name, args) {
  const mcp = runtimeMcp();
  if (!mcp) throw new Error('WorkBuddy 内部邮箱不可用：缺少 Agent Mail MCP 配置');
  const res = await fetch(mcp.url, { method: 'POST', headers: mcp.headers, body: JSON.stringify({
    jsonrpc: '2.0', id: Date.now(), method: 'tools/call', params: { name, arguments: args },
  }) });
  if (!res.ok) throw new Error(`MCP HTTP ${res.status}`);
  const text = await res.text();
  const payload = JSON.parse(text.split('\n').find(l => l.trim().startsWith('{')) || text);
  if (payload?.error) throw new Error(payload.error.message || 'MCP 调用失败');
  return payload;
}

async function sendNotification(request) {
  const subject = `[${config.appSettings.defaultName}] 新用户注册待审核`;
  const body = [
    `申请人：${request.name} <${request.email}>`,
    `提交时间：${request.submitted_at}`,
    `申请编号：${request.public_id}`,
    `请登录 ${config.mail.appUrl} 的「用户管理 → 待审核注册」处理。`,
  ].join('\n');
  if (!configured()) { record('registration_notice', config.mail.adminTo, subject, 'skipped', '未配置', request.public_id); return 'skipped'; }
  try {
    await callTool('SendMessage', {
      to: config.mail.adminTo,
      subject,
      body,
      skip_confirmation: true,
    });
    record('registration_notice', config.mail.adminTo, subject, 'sent', '', request.public_id);
    return 'sent';
  } catch (err) {
    record('registration_notice', config.mail.adminTo, subject, 'failed', err.message, request.public_id);
    return 'failed';
  }
}

// 注册流程不被邮件失败阻断：异步尽力发送并落审计。
function tryNotifyAdmin(publicId) {
  const reqRow = db.prepare('SELECT * FROM registration_requests WHERE public_id = ?').get(publicId);
  if (!reqRow) return Promise.resolve('skipped');
  Promise.resolve(sendNotification(reqRow)).then((status) => {
    db.prepare("UPDATE registration_requests SET notify_status=?, updated_at=updated_at WHERE public_id=?")
      .run(status, publicId);
  }).catch(() => { /* 审计表已记录，不阻断 */ });
}

module.exports = { PROVIDER, configured, describeConfig, callTool, sendNotification, tryNotifyAdmin };
