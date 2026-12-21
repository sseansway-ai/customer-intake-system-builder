---
name: customer-intake-system-builder
description: 从零搭建或改造一个"客户信息管理系统"类全栈 Web 应用，覆盖本地优先 SQLite + WorkBuddy 云数据库双向同步、自建 bcrypt/Session 认证、管理员人工审核注册、命名权限与删除墓碑、名片 OCR 本地识别、XLSX 无损导入导出、WorkBuddy 内部邮箱通知，以及 WorkBuddy Sites 云端发布与排障。当需求涉及构建客户/联系人/名单管理后台、迁移既有单机系统到云端共享、实现注册审核与细粒度权限、或排查云同步/发布/图片加载问题时，应使用本技能。
agent_created: true
---

# 客户信息管理系统搭建

## 概述

沉淀一套经过实战验证的全栈客户信息管理系统构建范式。核心不是业务字段本身，而是七个可复用决策：本地优先存储 + 云库权威镜像的双向幂等同步、不依赖云 Auth 的自建认证、独立待审核表与乐观并发审核、命名权限与删除墓碑防复活、本地 OCR 与图片路径白名单、XLSX 全保真导入导出、单端口 HTTP 服务的云端发布与热更新。

默认技术栈：Node.js 22 + Express 4 + SQLite（原生 `better-sqlite3` / 沙箱回退 `node:sqlite`）+ ExcelJS + Tesseract.js + 原生 HTML/CSS/JS（零构建）。

**命名说明**：目录遵循用户规范 `proj_006_skill_客户信息管理系统搭建`；frontmatter `name` 遵循技能校验规范使用 hyphen-case `customer-intake-system-builder`。二者是同一技能。

## 适用场景

在下列情形使用本技能：

1. 新建客户/联系人/线索/名片管理后台，需要 CRUD、模糊搜索、阶段筛选、操作历史。
2. 将既有单机 Excel/SQLite 名单系统改造成多人协作的云端共享系统，且要求不重写认证、不迁移密码。
3. 需要"注册后管理员审核通过才能登录"的账号流程，含重复注册、陈旧确认、并发审核防护。
4. 需要仅管理员可执行的敏感操作（删除用户、删除客户），并防止同步把已删账号复活。
5. 需要名片 OCR 自动填表 + 人工校对，且要求离线、无外部 API Key。
6. 需要把源 XLSX 的全部工作表/表头/单元格无损导入并可原样导出。
7. 需要接入 WorkBuddy 内部邮箱发送审核通知，或发布到 WorkBuddy Sites 并排障（白屏、WAL 损坏、端口占用、分享码、数据回退）。

不适用场景：需要多租户数据隔离、需要数据库级行权限替代应用层鉴权、需要改用云 Auth/云 Storage、需要微服务或前端框架构建链。遇到这些需求时，应明确说明本技能范式的边界后再改造。

## 输入与输出规范

### 输入

| 输入项 | 类型 | 必需 | 来源与约定 |
| --- | --- | --- | --- |
| 系统显示名称 | 字符串 | 否 | 默认 `客户信息管理系统`；写入 `app_settings` 并云本地双写 |
| 客户字段定义 | 对象数组 | 否 | 默认取 `references/schema.md` 的字段表；可按用户源表调整 |
| 源数据文件 | `.xlsx` / `.xlsm` | 否 | 走 XLSX 无损导入，不预先拆字段 |
| 管理员凭据 | 邮箱/密码/姓名 | 是（生产） | 环境变量 `ADMIN_EMAIL` / `ADMIN_PASSWORD` / `ADMIN_NAME`；禁止硬编码 |
| 会话密钥 | 随机串 | 是（生产） | `SESSION_SECRET`，至少 32 字节随机值 |
| 云数据库标识 | applicationId | 否 | WorkBuddy 云服务应用的 `applicationId`；启用云同步时必需 |
| 邮箱通道 | MCP 配置 | 否 | `CODEBUDDY_MCP_CONFIG` 或 `AGENT_MAIL_MCP_*` 覆盖；无配置时降级不阻断 |
| 部署参数 | startCmd/domainPrefix | 否 | 发布到 WorkBuddy Sites 时复用线上原有密钥，见 `references/deployment.md` |

### 输出

1. 可运行的 Express 项目：`server/`、`public/`、`package.json`、`.env.example`、`data/`、`uploads/`。
2. SQLite 数据库文件：含 customers、customer_history、users、sessions、registration_requests、user_delete_tombstones、app_settings、导入 5 表、同步状态表。
3. 可选的云库镜像表与 RLS 策略（SQL 片段见 `references/cloud-sync.md`）。
4. 端到端验证结果：注册审核、登录拒绝、深度权限拒绝、删除墓碑防复活、数据计数一致性。
5. 部署结果：访问链接、发布参数、发布后健康与路由验证清单。

输出约定：所有生成文件写入用户指定工作区（默认 `C:\Users\xuanc\Downloads\workbuddy_Worksapce`）；不在源码中写入任何密码、令牌或凭据明文。

## 依赖条件

### 运行时

- Node.js ≥ 20（推荐 22）；npm。
- 原生模块可用时安装 `better-sqlite3`；不可用时以 `NODE_OPTIONS=--experimental-sqlite` + `SQLITE_BACKEND=builtin` 回退到 `node:sqlite`。
- npm 依赖：`express` `express-session`(或自建会话表) `bcryptjs` `cookie-parser` `helmet` `express-rate-limit` `multer` `exceljs` `tesseract.js` `@tencent-ai/workbuddy-cloud-sdk`。
- OCR 语言模型 `chi_sim.traineddata` / `eng.traineddata` 随源码置于 `data/tessdata/`，缺失时才联网下载。

### 外部能力（按功能启用）

| 能力 | 依赖 | 缺失时行为 |
| --- | --- | --- |
| 云数据库 | WorkBuddy 云服务 applicationId + SDK publishableKey | 写本地成功、云同步记 failed，不阻断业务 |
| 内部邮箱 | Agent Mail MCP 可达端点与令牌 | 邮件记 `failed`/`skipped`，申请照常入队 |
| 云端发布 | WorkBuddy Sites 权限 + 已有 appId | 本地可运行，线上需另行发布 |
| 固定域名邮件隧道 | 公网可达反代 + 凭据 | 云端发信降级，见 `references/deployment.md` |

## 使用流程

按阶段顺序执行；每个阶段完成后再进入下一阶段。详细命令、SQL 与接口路径按需加载 `references/` 下对应文档。

### 阶段 1：需求澄清与边界确认

1. 确认客户字段来源（用户源文件优先于默认字段表）。
2. 确认账号模型：是否沿用"全员共享客户库 + 本地自建认证"（默认路线 A）。
3. 确认是否需要云同步与内部邮箱；缺失凭据时明确告知降级行为，不自行假设。
4. 记录不变量：末位管理员不可删、不可删自己、待审核账号不可登录、已删账号不可被同步复活。

### 阶段 2：脚手架落地

1. 复制 `assets/template/` 到目标目录，或在现有项目中按 `references/schema.md` 补表。
2. 安装依赖，执行 `server/db.js` 的建表逻辑（幂等 `CREATE TABLE IF NOT EXISTS`）。
3. 配置 `.env.example` 中的端口、会话密钥、管理员初始账号、OCR 语言。
4. 验证 `GET /api/health` 返回 `{"ok":true,...}`。

### 阶段 3：认证与注册审核

1. 自建认证：`bcryptjs` 哈希 + HttpOnly Session Cookie + `requireAuth` / `requireAdmin` / `requirePermission`。
2. 注册提交只写 `registration_requests`（`pending`），不写 `users`、不签发 Session。
3. 登录时若 `users` 无账号但申请存在，按状态返回 `REGISTRATION_NOT_APPROVED` 或拒绝提示。
4. 管理员审核用 `expectedStatus` + `expectedUpdatedAt` 做乐观并发控制，重复/陈旧确认统一 `409`。
5. 审核通过后原子创建/激活 `users`，并撤销该邮箱的删除墓碑。
6. 细节见 `references/auth-and-registration.md`。

### 阶段 4：客户数据与导入导出

1. 客户 CRUD 双写本地 SQLite 与云库（云库为权威，本地为 best-effort 镜像）。
2. 搜索用维护字段 `search_blob`，多词 AND，参数绑定防注入。
3. XLSX 导入按"原始单元格全保真 + 业务映射"双层存储，SHA-256 去重，导入后逐单元格校验。
4. 导出支持按筛选导出客户、还原源工作簿、导出校验报告。
5. 细节见 `references/xlsx-and-ocr.md`。

### 阶段 5：OCR 与图片安全

1. 上传校验 MIME、大小与扩展名；OCR 图片写本地 `uploads/`，仅回传校验后的裸文件名。
2. `card_image` 只接受本地文件名白名单，拒绝 URL、`//`、`../`、反斜杠、路径分隔符、查询串、控制字符。
3. 图片读取端点 `/uploads/:name` 校验名称、存在性，缺失返回 404；前端加载失败显示占位。
4. 中文 OCR 先做 CJK 空格归一化再解析字段，并给出每字段置信度供人工校对。
5. 细节见 `references/xlsx-and-ocr.md`。

### 阶段 6：云同步与账号收敛

1. 云库作为第三份持久副本：客户按 id LWW；账号按 email 大小写不敏感 LWW + 删除墓碑。
2. 启动时延迟执行一次反向同步，之后每 10 分钟周期执行；提供管理员手动触发接口。
3. 删除用户写墓碑，墓碑随共享密钥快照与云库传播；重新审核通过时标记 `revoked_at` 撤销墓碑。
4. 时钟处理：优先显式状态位（`revoked_at`）而非时间容差；统一 `updated_at` 格式。
5. 发布前执行 `PRAGMA wal_checkpoint(TRUNCATE)`，避免 WAL/schema 不同步导致启动失败。
6. 细节见 `references/cloud-sync.md`。

### 阶段 7：验证、发布与排障

1. 用独立临时数据库跑端到端脚本，禁止在真实库上做破坏性测试。
2. 发布覆盖时复用线上原有 `SESSION_SECRET` / `SYNC_SECRET`，否则用户掉线与同步中断。
3. 发布后验证健康、新路由、前端入口、数据计数与同步状态；确认无数据回退。
4. 遇到白屏、启动失败、后台任务失败时按 `references/deployment.md` 的排障表定位。
5. 工作完成后向项目工作日志追加简短结论（仅持久性信息）。

## 关键不变量与常见陷阱

1. **审核表不是账号表**：登录只查 `users`；`registration_requests` 仅是队列。
2. **诊断字段不参与 LWW 时钟**：`notify_status` / `sync_status` 更新不得推进审核并发版本。
3. **删除必须带墓碑**：否则下一次同步会把删掉的账号复活。
4. **同一邮箱重新注册要撤销墓碑**：否则新账号被旧墓碑误删。
5. **外部图片一律拒绝**：`card_image` 只存本地裸文件名。
6. **云端 MCP 回环地址不可达**：本机 `127.0.0.1` 端点不能填进云端 startCmd，需固定域名隧道或等价反代。
7. **发布不是无风险操作**：覆盖会把本地库快照带入云端；发布前必须确认数据收敛并备份。

## 资源清单

- `references/schema.md`：数据库表结构、字段与索引约定。
- `references/auth-and-registration.md`：认证、注册审核、命名权限、删除用户的接口与状态机。
- `references/cloud-sync.md`：云数据库表/RLS、双向同步、墓碑、发布前库处理。
- `references/xlsx-and-ocr.md`：XLSX 无损导入导出与 OCR/图片安全规则。
- `references/deployment.md`：本地与云端部署、环境变量、邮件隧道、排障表、发布检查清单。
- `assets/template/`：可复制的最小可运行脚手架（Express + SQLite + 前端）。
- `assets/examples/`：`.env.example`、云库建表 SQL、审核接口请求示例。
- `scripts/preflight.js`：发布前数据库检查（表、完整性、WAL、计数）。
- `scripts/smoke-test.js`：本地烟测（健康、注册、待审核登录拒绝）。

## 限制

1. 本技能不提供云 Auth / 云 Storage 集成；账号与图片留在本地，这是既有架构决策。
2. 权限为应用层控制，云数据库 RLS 仅纵深防御；不要假设 RLS 能替代 Express 鉴权。
3. 客户库全员共享，不按创建人隔离；需要隔离时须在查询与更新处显式加入 `created_by` 条件。
4. OCR 对清晰印刷体有效，手写/复杂版式必须人工校对；模型体积约 7.4 MB。
5. 邮箱通知依赖 WorkBuddy 内部邮箱可达；云端默认不可达时走降级，不会阻断注册或审核。
6. 同步周期默认 10 分钟，不是强一致；跨端立即可见需手动触发同步。
7. 示例脚手架为最小可运行版本，生产仍需补充 CSRF 防护、审计告警与备份策略。
