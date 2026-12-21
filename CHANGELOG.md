# 版本说明（Changelog）

本文件记录 Skill 自身的版本演进，遵循 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/) 约定与语义化版本。

## [1.0.0] - 2026-12-21

首个正式版本，从 `proj_005_客户信息录入系统` 的实战实现中沉淀而来。

### Added（新增）

- `SKILL.md`：完整技能主文档，含适用场景、输入/输出规范、依赖条件、七阶段使用流程、关键不变量与限制。
- `references/` 五份分层参考文档：数据表结构、认证与注册审核、云同步与墓碑、XLSX 与 OCR、部署与排障。
- `assets/template/`：最小可运行脚手架（Express 4 + SQLite + 原生前端），包含注册审核、命名权限、删除墓碑、图片白名单校验、内部邮箱降级。
- `scripts/preflight.js`：发布前数据库检查（完整性、必需表、管理员、计数、WAL checkpoint）。
- `scripts/smoke-test.js`：本地端到端烟测（注册审核全链路 + 登录 + 审核并发）。
- `assets/examples/`：云库建表与 RLS 授权 SQL、审核/删除接口请求示例。
- README、LICENSE、.gitignore、RELEASE.md（GitHub 发布元数据）。

### 设计决策（Decided）

- 保留 Express 后端与本地自建认证，云数据库仅作共享存储层（路线 A）；不接入云 Auth / 云 Storage。
- 审核表与账号表分离；审核并发用 `expectedStatus` + `expectedUpdatedAt` 乐观控制。
- 删除用显式墓碑与 `revoked_at` 撤销位，不依赖时间戳容差。
- 图片字段只接受本地裸文件名，前端加载失败显示占位。
- 内部邮箱通过 Agent Mail MCP 调用，失败降级不阻断业务。

### Verified（验证）

- 脚手架在隔离临时环境实际安装依赖并启动，烟测 9 项全部通过。
- 删除用户权限三态验证：匿名 401 / 普通用户 403 / 管理员 200，墓碑落库正确。
- 发布前检查脚本 5 项全部通过。

### Known Limitations（已知限制）

- 客户库全员共享，不按创建人隔离。
- 同步为最终一致（默认 10 分钟周期），跨端立即可见需手动触发。
- 云端发信需固定域名隧道或可达反代；本机回环 MCP 端点不可直接填给云端。
- 脚手架为最小可运行版本，生产仍需补充 CSRF 防护、审计告警与备份策略。

[1.0.0]: https://github.com/sseansway-ai/customer-intake-system-builder/releases/tag/v1.0.0
