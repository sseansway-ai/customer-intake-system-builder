'use strict';
const $ = (id) => document.getElementById(id);
let me = null;
let editingId = null;

async function api(url, options = {}) {
  const res = await fetch(url, {
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options,
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || `HTTP ${res.status}`), { status: res.status, data });
  return data;
}

function isLocalCardImage(name) {
  return /^[A-Za-z0-9._-]+\.(jpg|jpeg|png|webp|gif|bmp)$/i.test(String(name || '')) &&
    !name.includes('..') && !/[\\/]/.test(name);
}

function showAuth() { $('auth-view').classList.remove('hidden'); $('app-view').classList.add('hidden'); }
function showApp() { $('auth-view').classList.add('hidden'); $('app-view').classList.remove('hidden'); }

async function boot() {
  try {
    const { user } = await api('/api/auth/me');
    const { name } = await api('/api/settings');
    $('app-title').textContent = name;
    document.title = name;
    if (user) { me = user; showApp(); $('who').textContent = `${user.name} (${user.role})`;
      $('tab-users').classList.toggle('hidden', user.role !== 'admin'); loadCustomers(); }
    else showAuth();
  } catch { showAuth(); }
}

async function loadCustomers() {
  const q = encodeURIComponent($('q').value || '');
  const { items } = await api(`/api/customers?q=${q}`);
  $('customer-rows').innerHTML = items.map((c) => {
    const img = isLocalCardImage(c.card_image) && c.card_image_available
      ? `<img src="/uploads/${encodeURIComponent(c.card_image)}" width="40" alt="">`
      : c.card_image ? '<span class="image-missing">图片缺失</span>' : '';
    return `<tr><td>${esc(c.name)} ${img}</td><td>${esc(c.company)}</td><td>${esc(c.phone)}</td>
      <td>${esc(c.email)}</td><td>${esc(c.follow_up_stage)}</td>
      <td><button class="ghost" data-edit="${c.id}">编辑</button>
      ${me.role === 'admin' ? `<button class="danger" data-del="${c.id}">删除</button>` : ''}</td></tr>`;
  }).join('');
}

function esc(v) { return String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

function openDrawer(item = {}) {
  editingId = item.id || null;
  $('drawer-title').textContent = editingId ? '编辑客户' : '新增客户';
  for (const key of ['name','title','company','phone','email','website','address','follow_up_stage','remark']) {
    $('customer-form').elements[key].value = item[key] || '';
  }
  $('form-error').textContent = '';
  $('drawer').classList.remove('hidden');
}

async function loadAdminPanels() {
  if (!me || me.role !== 'admin') return;
  const regs = await api('/api/registrations');
  $('registration-list').innerHTML = regs.items.map((r) =>
    `<div class="reg-item"><span>${esc(r.name)} &lt;${esc(r.email)}&gt; [${r.status}]</span>
     ${r.status === 'pending' ? `<button data-approve="${r.publicId}" data-updated="${r.updated_at}">通过</button>
     <button class="danger" data-reject="${r.publicId}" data-updated="${r.updated_at}">拒绝</button>` : ''}</div>`).join('');
  const users = await api('/api/users');
  $('user-list').innerHTML = users.items.map((u) =>
    `<div class="user-item"><span>${esc(u.name)} &lt;${esc(u.email)}&gt; [${u.role}/${u.status}]</span>
     ${u.id !== me.id ? `<button class="danger" data-deluser="${u.id}">删除</button>` : ''}</div>`).join('');
}

function bind() {
  $('show-register').onclick = () => { $('login-form').classList.add('hidden'); $('register-form').classList.remove('hidden'); };
  $('show-login').onclick = () => { $('register-form').classList.add('hidden'); $('login-form').classList.remove('hidden'); };
  $('login-form').onsubmit = async (e) => {
    e.preventDefault(); $('auth-msg').textContent = '';
    try { await api('/api/auth/login', { method: 'POST', body: { email: $('login-email').value, password: $('login-password').value } }); await boot(); }
    catch (err) { $('auth-msg').textContent = err.message; }
  };
  $('register-form').onsubmit = async (e) => {
    e.preventDefault(); $('auth-msg').textContent = '';
    try {
      const data = await api('/api/auth/register', { method: 'POST', body: { name: $('reg-name').value, email: $('reg-email').value, password: $('reg-password').value } });
      $('auth-msg').style.color = '#059669'; $('auth-msg').textContent = data.message;
    } catch (err) { $('auth-msg').textContent = err.message; }
  };
  $('logout').onclick = async () => { await api('/api/auth/logout', { method: 'POST' }); location.reload(); };
  $('search').onclick = loadCustomers;
  $('new-customer').onclick = () => openDrawer();
  $('drawer-close').onclick = () => $('drawer').classList.add('hidden');
  $('customer-form').onsubmit = async (e) => {
    e.preventDefault(); $('form-error').textContent = '';
    const body = Object.fromEntries(new FormData($('customer-form')).entries());
    try {
      await api(editingId ? `/api/customers/${editingId}` : '/api/customers', { method: editingId ? 'PUT' : 'POST', body });
      $('drawer').classList.add('hidden'); loadCustomers();
    } catch (err) { $('form-error').textContent = err.message; }
  };
  document.addEventListener('click', async (e) => {
    const t = e.target;
    if (t.dataset.edit) { const { items } = await api('/api/customers'); openDrawer(items.find(c => c.id === Number(t.dataset.edit)) || {}); }
    if (t.dataset.del && confirm('确认删除该客户？')) { await api(`/api/customers/${t.dataset.del}`, { method: 'DELETE' }); loadCustomers(); }
    if (t.dataset.approve) { await api(`/api/registrations/${t.dataset.approve}/approve`, { method: 'POST', body: { expectedStatus: 'pending', expectedUpdatedAt: t.dataset.updated } }); loadAdminPanels(); }
    if (t.dataset.reject) { await api(`/api/registrations/${t.dataset.reject}/reject`, { method: 'POST', body: { expectedStatus: 'pending', expectedUpdatedAt: t.dataset.updated } }); loadAdminPanels(); }
    if (t.dataset.deluser && confirm('确认删除该用户？账号将立即失效且不可恢复。')) {
      try { await api(`/api/users/${t.dataset.deluser}`, { method: 'DELETE' }); loadAdminPanels(); }
      catch (err) { alert(err.message); }
    }
    const tab = t.dataset.tab;
    if (tab) {
      document.querySelectorAll('nav button').forEach(b => b.classList.toggle('active', b === t));
      $('panel-customers').classList.toggle('hidden', tab !== 'customers');
      $('panel-users').classList.toggle('hidden', tab !== 'users');
      if (tab === 'users') loadAdminPanels();
    }
  });
}

boot(); bind();
