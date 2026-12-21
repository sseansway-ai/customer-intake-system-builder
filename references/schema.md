# 数据库表结构与字段约定

本地 SQLite 与云数据库共用同一套逻辑结构。所有建表语句使用 `CREATE TABLE IF NOT EXISTS`，保证幂等升级。

## 1. 核心表

### users（账号）
```sql
CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  name          TEXT NOT NULL,
  email         TEXT NOT NULL COLLATE NOCASE UNIQUE,
  password_hash TEXT NOT NULL,
  role          TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('admin','user')),
  status        TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','disabled')),
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at    TEXT NOT NULL DEFAULT (datetime('now')),
  last_login_at TEXT,
  origin        TEXT NOT NULL DEFAULT 'local'
);
```
- `email` 必须 `COLLATE NOCASE`，同步按邮箱合并时大小写不敏感。
- `password_hash` 只存 bcrypt 哈希；任何接口都不得回传该字段。
- `updated_at` 是 LWW 时钟；登录、改名、改角色、重置密码都要刷新它。

### sessions（会话）
```sql
CREATE TABLE IF NOT EXISTS sessions (
  token      TEXT PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  expires_at TEXT NOT NULL,
  user_agent TEXT
);
```
- Cookie 使用 HttpOnly；生产环境 HTTPS 下启用 Secure。
- 密码重置、删除用户都必须清理该用户全部会话。

### customers（客户主表）
关键列：`id`（保留原 id）、`name` / `title` / `email` / `phone` / `whatsapp` / `company` / `country` / `website` / `address` / `tags`（JSON 数组文本） / `source`（枚举） / `follow_up_stage`（枚举） / `remark` / `card_image`（裸文件名） / `created_by` / `created_at` / `updated_at` / `search_blob`。

- `search_blob` 是搜索索引：写入/更新时由服务端重算，拼接全部可搜索字段的小写形式。
- 多值字段（tags）用 JSON 数组字符串存储，读取时解析。
- `card_image` 只存文件名，不存路径或 URL，详见 `xlsx-and-ocr.md`。

### customer_history（操作历史）
字段：`id` / `customer_id`（可为 NULL） / `action` / `detail` / `actor_id` / `created_at`。
- `action` 包括 `create` `update` `delete` `user_register` `user_delete` `ocr` 等。
- 云库反向同步把 `action='delete'` 作为客户删除墓碑来源。

### customer_delete_tombstones / user_delete_tombstones
删除墓碑表，防止同步复活已删除对象。

```sql
CREATE TABLE IF NOT EXISTS user_delete_tombstones (
  email      TEXT PRIMARY KEY COLLATE NOCASE,
  deleted_at TEXT NOT NULL,
  deleted_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  revoked_at TEXT
);
```
- `revoked_at` 非空表示墓碑已撤销：同一邮箱重新注册并审核通过时写入，新账号不会被旧墓碑误删。
- 不要用"时间容差"判断墓碑是否生效；时间戳格式混用（ISO 毫秒 vs SQLite 秒）会造成误判。用显式状态位。

### registration_requests（待审核注册）
字段：`public_id`（对外 id） / `name` / `email` / `password_hash` / `role` / `status` / `submitted_at` / `reviewed_at` / `reviewed_by` / `review_note` / `notify_status` / `notify_error` / `sync_status` / `sync_error` / `created_at` / `updated_at`。

- `status`：`pending` / `approved` / `rejected`。
- 审核并发版本由 `status + updated_at` 共同承担；`notify_status` / `sync_status` 等诊断字段更新不得推进 `updated_at`，否则陈旧页面误判为有效。
- 该表不是账号表，登录只查 `users`。

### app_settings（系统设置）
键值表，至少含系统显示名称。改名先写本地，再镜像云库；公开接口读云库。

### mail_messages（邮件审计）
字段：`kind` / `to` / `subject` / `status`（sent/failed/skipped） / `error` / `related_id` / `created_at`。
- 不存令牌、密码或凭据明文；仅存收件人与失败原因用于运维。

### cloud_sync_state（同步状态）
记录 `status` / `last_synced_at` / `last_error` / 上次统计。失败要明确落库并前端提示，不吞异常。

## 2. XLSX 无损导入表

- `import_batches`：批次、`file_sha256`（唯一去重）、文件名、大小、行数、时间。
- `import_sheets`：所属批次、sheet id/名称、表头行号、行列数。
- `import_cells`：sheet id、单元格地址、值、数据类型、数字格式、公式、超链接。
- `import_anomalies`：批次、类型（表头拼写/空表头/尾部备注行等）、位置、说明。
- `import_customer_map`：批次、源行号、生成客户 id；无法映射的行保留原始单元格但不建客户。

导入原则：**先原样存全部单元格，再做业务映射**。任何映射失败都不影响源数据保真与导出还原。

## 3. 导入数据约定

- sha256 相同视为同一批次，直接返回既有结果，不重复导入。
- 校验按单元格逐项对比：值、类型、数字格式、公式、超链接。
- 导出文本统一以字符串写入，避免表格注入（前缀 `'` 或设置 quotePrefix）。

## 4. 字段枚举

- `follow_up_stage`：如 `待处理` / `跟进中` / `已成交` / `已放弃`。
- `source`：如 `名片OCR` / `Excel导入` / `手工录入` / `网站表单`。
- 枚举值集中定义在 `server/utils/validate.js`，前后端共享时通过接口下发。

## 5. id 与序列

- 云迁移后若指定 id 导入数据，需推进云库序列：`SELECT setval(pg_get_serial_sequence('customers','id'), <max_id>)`。
- 本地 SQLite AUTOINCREMENT 与云库序列独立，必须显式推进，否则新客户 id 冲突。
