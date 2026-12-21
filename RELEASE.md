# GitHub 发布内容（v1.0.0）

本文件汇总发布到 GitHub 所需的全部元数据与检查项，确保内容规范、完整、可直接上传发布。

## 1. 仓库信息

| 项 | 值 |
| --- | --- |
| 仓库名 | `customer-intake-system-builder` |
| 所有者 | `sseansway-ai` |
| 仓库地址 | `https://github.com/sseansway-ai/customer-intake-system-builder` |
| 可见性 | Public（技能与脚手架为通用知识，不含任何凭据或真实客户数据） |
| 默认分支 | `main` |
| 许可证 | MIT |

### 仓库描述（Repository description，≤350 字符）

```
可复用 WorkBuddy Skill：从零搭建客户信息管理系统，含本地优先 SQLite + 云数据库双向同步、自建认证与注册人工审核、管理员命名权限与删除墓碑、名片 OCR、XLSX 无损导入导出、内部邮箱通知与云端发布排障。附最小可运行脚手架与验证脚本。
```

英文备选（便于国际检索）：

```
Reusable WorkBuddy skill for building a customer intake system: local-first SQLite with cloud-DB sync, self-hosted auth with admin-approved registration, named permissions with delete tombstones, business-card OCR, lossless XLSX import/export, internal mail notifications, and cloud deployment playbook. Includes a runnable boilerplate and verification scripts.
```

## 2. 标签建议（Topics / Tags）

```
workbuddy, workbuddy-skill, customer-management, crm, nodejs, express,
sqlite, cloud-sync, authentication, rbac, registration-review, ocr,
tesseract, xlsx, exceljs, internal-mail, agent-mail, deployment
```

建议最多使用 20 个标签；上述按核心性排序，可保留前 12 个作为精简集。

## 3. 提交信息（Commit message）

首次提交（推荐 Conventional Commits 格式）：

```
feat: 发布客户信息管理系统搭建 Skill v1.0.0

- 沉淀本地优先 + 云库权威镜像的双向幂等同步范式
- 自建 bcrypt/Session 认证、待审核注册表与乐观并发审核
- 命名权限 users:delete 与删除墓碑（revoked_at 撤销位）
- 名片 OCR、图片路径白名单与缺失降级
- XLSX 全保真导入导出与校验报告
- WorkBuddy 内部邮箱通知（MCP）与固定域名隧道方案
- 附最小可运行脚手架、发布前检查与烟测脚本（实测通过）
```

后续版本示例：
- `fix: 修正审核并发条件更新在跨实例时钟下的边界判断`
- `docs: 补充云端发布 WAL checkpoint 与数据回退排障`

## 4. Release 说明（GitHub Release）

标题：`v1.0.0 - 首个正式版本`

正文要点：
1. 首次发布，含完整 Skill 主文档、5 份参考文档、可运行脚手架与 2 个验证脚本。
2. 实测：脚手架烟测 9 项通过；删除权限三态验证通过；发布前检查 5 项通过。
3. 明确边界：不含云 Auth / 云 Storage；客户库全员共享；同步为最终一致。
4. 附带仓库描述、标签与 MIT 许可。

## 5. 发布检查清单

### 内容完整性
- [ ] `SKILL.md` frontmatter 含 `name`（hyphen-case）、`description`、`agent_created: true`。
- [ ] 目录名符合 `proj_序号_skill技能名称` 规范，README 中已说明与 frontmatter 名的映射。
- [ ] `references/` 5 份文档齐全且与实现一致。
- [ ] `assets/template/` 脚手架可运行，`assets/examples/` 示例齐全。
- [ ] README、CHANGELOG、LICENSE、.gitignore、RELEASE.md 齐全。

### 安全与合规
- [ ] 仓库内无密码、令牌、SESSION_SECRET、SYNC_SECRET 真实值。
- [ ] 无真实客户数据、无数据库二进制文件（`*.sqlite` 已被忽略）。
- [ ] `.env.example` 仅含占位值。
- [ ] LICENSE 与 CHANGELOG 中的年份/作者正确。

### 技术验证
- [ ] 所有 JS 文件 `node --check` 通过。
- [ ] 脚手架依赖可安装，`npm start` 后 `/api/health` 返回 200。
- [ ] `scripts/smoke-test.js` 在隔离环境全部通过。
- [ ] `scripts/preflight.js` 对示例库检查通过。

### GitHub 发布
- [ ] 本地 `git init` 并完成首次提交。
- [ ] 远端仓库已创建，可见性为 Public，`main` 分支已推送。
- [ ] 仓库描述已填写，Topics 已设置。
- [ ] 创建 `v1.0.0` Release 并附加说明。
- [ ] 验证 `https://github.com/sseansway-ai/customer-intake-system-builder` 可访问且 README 正常渲染。

## 6. 推荐发布命令（本地）

```bash
cd "C:\Users\xuanc\Downloads\workbuddy_Worksapce\proj_006_skill_客户信息管理系统搭建"
git init
git add .
git commit -m "feat: 发布客户信息管理系统搭建 Skill v1.0.0"
git branch -M main
git remote add origin https://github.com/sseansway-ai/customer-intake-system-builder.git
git push -u origin main
```
