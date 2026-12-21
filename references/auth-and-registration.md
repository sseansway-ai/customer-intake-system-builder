# 认证、注册审核与细粒度权限

## 1. 认证模型

- 认证完全本地自建：`bcryptjs` 哈希 + 服务端 Session（HttpOnly Cookie）。**不使用云 Auth**。
- 理由：既有账号密码无法导入云 Auth；保留本地认证可让用户无感，OCR/Excel 等重逻辑仍在 Express 层。
- 中间件分层：
  - `loadUser`：从 Session 取 `req.user`。
  - `requireAuth`：未登录 401。
  - `requireAdmin`：非管理员 403。
  - `requirePermission(name)`：命名权限守卫，先认证再授权。

```js
const PERMISSIONS = { DELETE_USER: 'users:delete' };
const ADMIN_ONLY_PERMISSIONS = new Set([PERMISSIONS.DELETE_USER]);

function requirePermission(name) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: '请先登录' });
    if (ADMIN_ONLY_PERMISSIONS.has(name) && req.user.role !== 'admin') {
      return res.status(403).json({ error: '需要管理员权限', code: 'PERMISSION_DENIED' });
    }
    next();
  };
}
```

关键：**敏感端点必须由命名权限实际守卫**，不能仅靠前端隐藏按钮；也不要在路由层用通用 `requireAdmin` 遮蔽命名权限，否则拒绝原因无法区分。做法是将 `/api/users` 其余端点逐个加 `requireAdmin`，删除端点单独用 `requirePermission`。

## 2. 注册审核状态机

| 申请状态 | 含义 | 能否登录 |
| --- | --- | --- |
| `pending` | 已提交待审核 | 否 |
| `approved` | 审核通过，已生成/激活账号 | 是 |
| `rejected` | 管理员拒绝 | 否 |

### 提交

`POST /api/auth/register`：
1. 校验姓名、邮箱格式、密码长度（≥8）。
2. 按邮箱（大小写不敏感）同时检查 `users` 与 `registration_requests`。
3. 密码 bcrypt 后写入待审核申请，返回 `201 { request }`。
4. **不写 `users`、不签发 Session**。

重复注册响应：

| 已存在 | 响应 |
| --- | --- |
| 已生效账号 | `409 EMAIL_EXISTS` |
| 待审核申请 | `409 ALREADY_PENDING` |
| 已拒绝 | `409 REJECTED` |
| 已通过 | `409 ALREADY_APPROVED` |

### 登录校验

`POST /api/auth/login`：
- `users` 中无账号但存在申请：`pending` → `403 REGISTRATION_NOT_APPROVED`；`rejected` → 403 联系管理员。
- 有账号则按既有密码校验与 Session 签发流程。
- 待审核/已拒绝账号不得登录，这是硬约束。

### 审核

管理员接口（均需管理员 Session）：

| 接口 | 说明 |
| --- | --- |
| `GET /api/registrations` | 列表 + 邮件配置状态 |
| `GET /api/registrations/state` | 各状态计数 |
| `POST /api/registrations/:id/approve` | 通过：创建/激活账号 |
| `POST /api/registrations/:id/reject` | 拒绝：账号保持不可用 |
| `POST /api/registrations/:id/notify/retry` | 重发通知邮件 |

**乐观并发控制**：客户端提交 `expectedStatus`（默认 `pending`）与 `expectedUpdatedAt`；服务端在事务内按 `public_id + status + updated_at` 条件更新。

| 场景 | 响应 |
| --- | --- |
| 不存在申请 | `404 NOT_FOUND` |
| 已通过/已拒绝后再次确认 | `409 ALREADY_REVIEWED` / `STATUS_CHANGED` |
| 陈旧页面或并发确认 | `409 STALE_REVIEW` |
| 非管理员 | `401` / `403` |

审核通过时：
1. 若 `users` 已存在同名邮箱（跨实例同步造成），不覆盖既有密码和角色，只激活非 active 状态。
2. 新建账号用申请中的 bcrypt 密码哈希、角色 `user`、状态 `active`。
3. 撤销该邮箱的删除墓碑（`revoked_at = now`），允许重新注册后账号存活。
4. 标记申请 `approved`，记录审核人和时间。

## 3. 删除用户（管理员专属）

`DELETE /api/users/:id`，守卫为 `requirePermission(PERMISSIONS.DELETE_USER)`。

| 场景 | 响应 |
| --- | --- |
| 未登录 | `401` |
| 非管理员 | `403 PERMISSION_DENIED` |
| id 非正整数 | `400` |
| id 不存在 | `404` |
| 删除自己 | `400 SELF_DELETE` |
| 删除最后一名启用管理员 | `400 LAST_ADMIN` |
| 事务失败 | `500 DELETE_FAILED`，整体回滚 |

事务内动作：
1. 写/覆盖 `user_delete_tombstones`（邮箱为键，重置 `revoked_at`）。
2. 删除该用户全部 `sessions`。
3. 删除 `users` 行；外键将审计/审核记录引用置空，**不删客户数据**。
4. 写 `customer_history` 的 `user_delete` 审计。

前端：用户管理列表的删除按钮仅管理员且非当前账号可见；点击后二次确认显示姓名与邮箱；后端拒绝原因通过提示条展示。

## 4. 其他认证端点

- `POST /api/auth/change-password`：登录用户自行改密码。
- `POST /api/users/:id/reset-password`：管理员直接重置密码（**不依赖邮件**）。
- 邮箱找回密码流程已整体移除；登录页不得出现「忘记密码」入口。

## 5. 邮件通知调用契约

- 调用位置：`server/utils/mailer.js` 的 `notifyAdmin()` → `send()` → `callTool('SendMessage', ...)`。
- 触发：注册提交成功后的异步任务；管理员点「重发通知」。
- 方式：Node 内置 `fetch` 调用 Agent Mail MCP 的 JSON-RPC `tools/call`，**不引入 SMTP/nodemailer**。
- 配置来源：`CODEBUDDY_MCP_CONFIG.mcpServers['agent-mail']`；可由 `AGENT_MAIL_MCP_URL` / `AGENT_MAIL_MCP_TOKEN` / `AGENT_MAIL_MCP_CONTEXT` 覆盖。
- 凭据不写入源码、不打印日志；发送结果写 `mail_messages` 与 `notify_status`。
- 失败不阻断注册/审核；`AGENT_MAIL_DISABLED=1` 仅供隔离测试。

## 6. 测试要点

用独立临时 SQLite + 关闭云同步跑端到端脚本，至少覆盖：
1. 提交后不产生 `users`、不签发 Session。
2. 待审核登录被拒。
3. 四类重复注册。
4. 匿名/普通用户审核被拒。
5. 陈旧 `expectedUpdatedAt` 被拒。
6. 通过后登录成功，重复确认 409。
7. 拒绝后登录与再注册。
8. 删除用户：权限、自删、非法 id、不存在 id、会话失效、墓碑进快照、陈旧快照不复活、重新注册与审核、新账号不被旧墓碑误删。
