'use strict';
const express = require('express');
const { db } = require('../db');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { normalizeCustomer, searchBlob, toPublicCustomer } = require('../utils/validate');

const router = express.Router();
router.use(requireAuth);

// 多词 AND 模糊搜索；参数绑定防注入。
function filterCustomers(query) {
  const words = String(query.q || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
  let sql = 'SELECT * FROM customers WHERE 1=1';
  const args = [];
  for (const w of words) { sql += ' AND search_blob LIKE ?'; args.push(`%${w}%`); }
  if (query.stage) { sql += ' AND follow_up_stage = ?'; args.push(String(query.stage)); }
  if (query.source) { sql += ' AND source = ?'; args.push(String(query.source)); }
  sql += ' ORDER BY id DESC';
  return { sql, args };
}

router.get('/', (req, res) => {
  const { sql, args } = filterCustomers(req.query);
  const rows = db.prepare(sql).all(...args).map(toPublicCustomer);
  res.json({ items: rows, total: rows.length });
});

router.post('/', (req, res) => {
  const c = normalizeCustomer(req.body);
  const info = db.prepare(`INSERT INTO customers
    (name,title,email,phone,whatsapp,company,country,website,address,tags,source,follow_up_stage,remark,card_image,created_by,search_blob)
    VALUES (@name,@title,@email,@phone,@whatsapp,@company,@country,@website,@address,@tags,@source,@follow_up_stage,@remark,@card_image,@created_by,@search_blob)`)
    .run({ ...c, created_by: req.user.id, search_blob: searchBlob(c) });
  const row = db.prepare('SELECT * FROM customers WHERE id = ?').get(Number(info.lastInsertRowid));
  db.prepare("INSERT INTO customer_history (customer_id,action,detail,actor_id) VALUES (?, 'create', ?, ?)")
    .run(row.id, `新建客户 ${row.name}`, req.user.id);
  res.status(201).json({ item: toPublicCustomer(row) });
});

router.put('/:id', (req, res) => {
  const id = Number(req.params.id);
  const current = db.prepare('SELECT * FROM customers WHERE id = ?').get(id);
  if (!current) return res.status(404).json({ error: '客户不存在' });
  const c = normalizeCustomer({ ...current, ...req.body });
  db.prepare(`UPDATE customers SET name=@name,title=@title,email=@email,phone=@phone,whatsapp=@whatsapp,
    company=@company,country=@country,website=@website,address=@address,tags=@tags,source=@source,
    follow_up_stage=@follow_up_stage,remark=@remark,card_image=@card_image,search_blob=@search_blob,
    updated_at=datetime('now') WHERE id=@id`)
    .run({ ...c, id, search_blob: searchBlob(c) });
  const row = db.prepare('SELECT * FROM customers WHERE id = ?').get(id);
  db.prepare("INSERT INTO customer_history (customer_id,action,detail,actor_id) VALUES (?, 'update', ?, ?)")
    .run(id, `编辑客户 ${row.name}`, req.user.id);
  res.json({ item: toPublicCustomer(row) });
});

router.delete('/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const row = db.prepare('SELECT id,name FROM customers WHERE id = ?').get(id);
  if (!row) return res.status(404).json({ error: '客户不存在' });
  db.transaction(() => {
    db.prepare('DELETE FROM customers WHERE id = ?').run(id);
    db.prepare("INSERT INTO customer_history (customer_id,action,detail,actor_id) VALUES (?, 'delete', ?, ?)")
      .run(id, `删除客户 ${row.name}`, req.user.id);
  })();
  res.json({ ok: true, id });
});

router.get('/:id/history', (req, res) => {
  const rows = db.prepare('SELECT * FROM customer_history WHERE customer_id = ? ORDER BY id DESC')
    .all(Number(req.params.id));
  res.json({ items: rows });
});

module.exports = router;
