# 部署、环境变量、邮件隧道与排障

## 1. 本地运行

前置：Node.js ≥ 20（推荐 22）、npm。

```bash
npm install
npm start
# 打开 http://localhost:3000
```

首次启动自动创建管理员（`admin@example.com`）与 2 条示例客户。生产必须改管理员凭据与 `SESSION_SECRET`。

### 环境变量

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `PORT` | `3000` | 单端口 HTTP 服务；平台注入 |
| `HOST` | `0.0.0.0` | 监听地址，云端发布必须绑定 0.0.0.0 |
| `SESSION_SECRET` | 开发占位 | 生产必须 32 字节以上随机串 |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` / `ADMIN_NAME` | 内置默认 | 首次启动创建管理员 |
| `DB_PATH` | `data/customers.sqlite` | 数据库路径 |
| `UPLOAD_DIR` | `uploads/` | 图片目录 |
| `OCR_LANG` | `chi_sim+eng` | 默认识别语言 |
| `OCR_CACHE_DIR` | `data/tessdata` | 模型目录 |
| `COOKIE_SECURE` | 生产自动开 | HTTPS 下 Secure Cookie |
| `SQLITE_BACKEND` | 原生 | 设 `builtin` 用 `node:sqlite`（云端无原生二进制时） |
| `NODE_OPTIONS` | 空 | 云端设 `--experimental-sqlite` |
| `AGENT_MAIL_MCP_URL` / `_TOKEN` / `_CONTEXT` | 空 | 内部邮箱 MCP 覆盖；否则读 `CODEBUDDY_MCP_CONFIG` |
| `ADMIN_NOTIFY_EMAIL` / `APP_BASE_URL` | 主邮箱别名 / 云端域名 | 审核通知收件人 / 邮件链接域名 |
| `AGENT_MAIL_DISABLED` | `0` | 设 1 关闭全部内部邮箱调用（仅测试） |
| `SYNC_SECRET` | 空 | 双端快照同步共享密钥 |
| `SYNC_TARGET_URL` | 空 | 对端实例地址 |
| `CLOUD_SYNC_INTERVAL_MS` | `600000` | 反向同步周期；0 关闭周期，负数连启动也关闭 |

## 2. 通用云部署

### Docker（推荐）
```bash
docker build -t customer-intake .
docker run -d --name customer-intake -p 3000:3000 \
  -e SESSION_SECRET="$(openssl rand -hex 32)" \
  -e ADMIN_EMAIL=you@company.com -e ADMIN_PASSWORD='强密码' \
  -v "$(pwd)/data:/app/data" -v "$(pwd)/uploads:/app/uploads" customer-intake
```

### Fly.io / Render / 自有服务器
- Fly.io：使用仓库 `fly.toml`，`fly volumes create` 持久化 `/app/data`。
- Render：使用 `render.yaml`；免费套餐重启丢数据，生产用付费磁盘。
- 自有服务器：Nginx 反代 + HTTPS，`client_max_body_size 10m`，传递 `X-Forwarded-Proto: https`，用 pm2 守护。

### 部署检查清单
1. 强 `SESSION_SECRET`，已改默认管理员凭据。
2. `data/` 与 `uploads/` 挂载持久化卷；`data/tessdata/` 可读。
3. 反代传递 `X-Forwarded-Proto: https`。
4. `GET /api/health` 返回 `{"ok":true,...}`。

## 3. WorkBuddy Sites 发布

关键约束：

1. **复用线上原有 `SESSION_SECRET` 与 `SYNC_SECRET`**，否则现有用户会话失效、双端同步中断。
2. **域名/applicationId 不变**：发布时传入同一 `appId` 与 `domainPrefix`，分享链接保持不变。
3. **发布前处理数据库**：`PRAGMA wal_checkpoint(TRUNCATE)` + `PRAGMA integrity_check`，必要时 `VACUUM INTO` 重建干净单文件库。
4. **发布会覆盖云端实例库**：确认本地与云库数据已收敛，并备份现网数据，否则可能回退。
5. `startCmd` 示例：
   ```bash
   SESSION_SECRET=<线上原值> NODE_OPTIONS=--experimental-sqlite \
   SQLITE_BACKEND=builtin SYNC_SECRET=<线上原值> \
   OCR_LANG=chi_sim+eng SYNC_TARGET_URL= npm start
   ```
6. 发布后验证：health 200、新路由存在、前端入口已更新、数据计数与同步状态一致、无回退。

## 4. 内部邮箱与固定域名隧道

Agent Mail MCP 端点通常是本机回环 `http://127.0.0.1:<port>/<id>/mcp`，**云端沙箱的 127.0.0.1 指向沙箱自身，不可达**。直接把本机配置填进云端 `startCmd` 无效。

解决路径：固定域名隧道（本项目最终方案），把本机邮箱代理通过公网可达反代暴露，再注入云端。

- 脚本 `scripts/inject-cloud-mail.js`（源项目）：
  - `--set-domain https://mail.example.com` 保存到 `data/mail-tunnel.json`（非敏感）。
  - 运行时自动读取域名，`--tunnel-url` 为一次性覆盖不改配置。
  - 支持路径前缀：`https://example.com/mail/` + `/<id>/mcp` → `https://example.com/mail/<id>/mcp`。
  - 生成 `startCmd` 注入 `AGENT_MAIL_MCP_URL` / `_TOKEN` / `_CONTEXT`。
  - 控制台只显示脱敏值；完整令牌写入 `data/cloud-mail-startcmd.txt`，用 `icacls` 限制仅当前用户，并加入 `.gitignore`。
- 搭法：Cloudflare Named Tunnel（推荐）/ 自有服务器 nginx + frp / ngrok 付费固定域名。
- 限制：隧道进程退出后公网地址失效，云端邮件退回失败降级；令牌过期需重跑脚本并重新发布。

## 5. 排障表

| 现象 | 根因 | 处理 |
| --- | --- | --- |
| 开发预览 iframe 白屏，响应头 `X-Frame-Options: SAMEORIGIN` | Helmet 默认安全头 | 仅开发环境放宽 frame 相关头，生产保持严格 |
| 云端启动失败 `malformed database schema (xxx) - invalid rootpage` | WAL/schema 不同步 | 发布前 `wal_checkpoint(TRUNCATE)` + `VACUUM INTO` |
| 云端 `better-sqlite3` 原生二进制缺失 | 沙箱无原生模块 | `NODE_OPTIONS=--experimental-sqlite SQLITE_BACKEND=builtin` |
| 后台任务反复失败但服务健康 | 重复启动 / 端口占用 | 探测健康端点，复用已运行服务，不重复启动；清理残留进程 |
| 通知邮件状态 `skipped`/`failed` | 未配置 MCP 或回环不可达 | 本地补 MCP 配置；云端走固定域名隧道；失败不阻断业务 |
| 用户改密码后登录失败 | 默认密码已被改过 | 核对本地与云库哈希是否一致，用当前密码登录，不擅自覆盖线上凭据 |
| 发布后云端数据变少 | 本地库快照覆盖云端 | 发布前确认收敛，发布后用反向同步追平并对比计数 |
| 账号被同步复活 | 缺删除墓碑 | 补 `user_delete_tombstones` 并让快照/云库传播；重新注册写 `revoked_at` |
| 图片显示占位 | 文件名非法或文件缺失 | 校验裸文件名白名单、路径限定 `uploads/`、存在性检查 |
| 中文 OCR 字段间多空格 | CJK 插入空格 | OCR 后先做 CJK 空格归一化再解析 |

## 6. 发布后验证命令模板

```bash
B="https://<domain>.app.workbuddy.host"; S="sharecode=<code>"
curl -s -o /dev/null -w '%{http_code}' "$B/api/health?$S"          # 200
curl -s "$B/api/auth/login?$S" -H 'Content-Type: application/json' \
  -d '{"email":"admin@example.com","password":"<当前密码>"}'      # 200 且 role=admin
curl -s -b cookie "$B/api/sync/cloud/state?$S"                    # synced, counts 一致
```
