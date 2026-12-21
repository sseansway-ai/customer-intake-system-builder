# 云数据库接入、双向同步与墓碑收敛

## 1. 采用架构（路线 A）

保留 Express 后端 + 本地自建认证（bcrypt + Session），云数据库作为**共享存储层**，由后端代理访问。

决策依据：
- 云 Auth 不提供管理员导入既有账号密码的能力，保留本地认证才能用户无感。
- OCR（Tesseract.js）与 Excel（ExcelJS）是服务端重逻辑，保留在 Express 层。
- 云 Storage 在服务端匿名通道返回 401，与本地认证不兼容；图片保留本地 `uploads/`。

数据分布：

| 数据 | 权威 | 读 | 写 |
| --- | --- | --- | --- |
| 客户主表 | 云库 `customers` | 读云库 | 双写云库 + 本地 |
| 操作历史 | 云库 + 本地 | 读云库 | 双写 |
| 系统名称 | 云库 `app_settings` | 公开接口读云库 | 本地写后镜像云库 |
| 导入 5 表 | 云库 + 本地 | 读本地 | 导入后增量同步 |
| 用户与会话 | 本地 SQLite | 本地认证 | 本地认证 |
| 角色映射 | 云库 `user_roles`（只读） | RLS 判断（纵深防御） | SQL 维护 |
| 名片图片 | 本地 `uploads/` | `/uploads/:name` | 上传写本地 |

## 2. 云库表与 RLS

表：`customers`、`customer_history`、`app_settings`、`user_roles`、`import_batches/sheets/cells/anomalies/customer_map`、`users`、`registration_requests`。

授权模式（每张需要匿名读写的表）：
```sql
ALTER TABLE public.<table> ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.<table> TO authenticated, anon;
CREATE POLICY <table>_all ON <table> FOR ALL TO authenticated, anon
  USING (true) WITH CHECK (true);
```
注意：`users` 表常常遗漏授权，导致匿名通道 42501 拒绝；必须补齐。

`is_admin()` 通过 `user_roles.cloud_uid = auth.uid()` 判断；匿名通道下恒 false。因此**实际权限完全由 Express 的 `requireAuth` / `requireAdmin` / `requirePermission` 保证**，RLS 仅纵深防御。

`assets/examples/cloud-tables.sql` 提供可直接执行的建表与授权片段。

## 3. SDK 接入

- 依赖 `@tencent-ai/workbuddy-cloud-sdk`。
- 适配层 `server/utils/cloud-db.js`：单例客户端，`anonymousTokenProvider` + `createMemoryStorage`。
- 封装 `ok(result, label)` 检查 SDK 返回的 error，失败要抛错而非静默吞掉。
- publishableKey / endpoint 可用环境变量覆盖，但不要写入日志。

## 4. 反向同步（云 → 本地）

`server/utils/reverse-sync.js` 解决两件事：
1. 云端实例新增的客户本地看不到（本地库只是 best-effort 镜像）。
2. 账号因各实例读自己的 `users` 表而漂移；发布覆盖本地库快照会丢失仅云端注册过的账号。

### 客户合并
- 分页拉取云库 `customers` 全量。
- 按 id LWW：云库 `updated_at` 严格更新才覆盖本地；未知 id 插入并保留原 id；随后重算 `search_blob`。
- **不回推本地客户**，本地独有行不删除。
- 仅当云库 `customer_history` 存在 `action='delete'` 墓碑且云库已无该 id，才删除本地对应行。

### 账号合并
1. `pushAccounts()`：本地较新的按 email 写入云库；按本地删除墓碑删除云库对应行。
2. `pullAccounts()`：复用 `user-sync.mergeRemote`，LWW + 墓碑合并。
3. 再与对端实例快照做 `user-sync.pull()` / `pushAll()` 收敛。

### 触发与可观测
- 启动后延迟 1.2 秒执行一次；之后每 10 分钟周期（`CLOUD_SYNC_INTERVAL_MS`，0 关闭周期，负数连启动也关闭）。
- 管理员可在「系统设置 → 云端数据同步」手动触发。
- 结果写 `cloud_sync_state`；失败记 `failed` 与错误文本，前端明确提示。
- 接口：`GET /api/sync/cloud/state`、`POST /api/sync/cloud/pull`，均需管理员会话。

## 5. 删除墓碑与防复活

账号同步原本只做新增与 LWW 更新，直接删除会在下一轮被对端快照或云库重新插入。因此：

- 删除时写 `user_delete_tombstones`（邮箱唯一键）。
- 墓碑随 `/api/sync/users/state` 快照与 `pushNewUser()` 载荷传播。
- 云库 `users` 对应行由 `pushAccounts()` 按墓碑删除。
- `mergeRemote()` 移除或跳过时钟早于删除时间的账号，并统计 `deletedUsers` / `skippedDeleted`。
- 同一邮箱重新登记并审核通过时，审核事务写 `revoked_at` 撤销墓碑；撤销状态同样随快照传播。

**避免时间容差陷阱**：曾因 ISO 毫秒（`2026-12-20T08:14:19.025Z`）与 SQLite 秒级（`datetime('now')`）混用，导致新账号被旧墓碑误判为更早而删除。解决方式是加入显式 `revoked_at` 状态位，而不是放宽时间比较。

## 6. 发布前的数据库处理

发布覆盖会用本地数据库文件替换云端实例库。若本地库处于 WAL 模式且未 checkpoint，可能出现 `malformed database schema (xxx) - invalid rootpage` 导致云端启动失败。

发布前必须执行：
```js
const { db } = require('./server/db');
db.prepare('PRAGMA wal_checkpoint(TRUNCATE)').all();
db.prepare('PRAGMA integrity_check').all();  // 期望 ok
```
必要时用 `VACUUM INTO` 重建干净单文件库后再发布。同时备份现网数据。

## 7. 验证清单

1. 本地与云库客户计数一致（`localCount` == `cloudCount`）。
2. 本地 SQLite、云库 `users`、云端实例 SQLite 三份账号一致（含 status）。
3. 删除账号后，下一轮同步不复活。
4. 同邮箱重新注册审核通过后，账号在墓碑合并后仍存在。
5. 云端 `syncState=synced` 且 `lastError` 为空。
6. 发布后未发生数据回退（发布前后计数对比）。
