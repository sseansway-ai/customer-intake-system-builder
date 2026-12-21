# proj_006_skill_客户信息管理系统搭建

> 一套经过实战验证的可复用 Skill：从零搭建或改造「客户信息管理系统」类全栈 Web 应用。

## 目录与技能名映射

| 项 | 值 |
| --- | --- |
| 目录名（用户规范） | `proj_006_skill_客户信息管理系统搭建` |
| Skill 名（frontmatter，hyphen-case 校验规范） | `customer-intake-system-builder` |
| 版本 | `1.0.0` |
| 适用场景 | 客户/联系人/名片管理后台、单机名单上云、注册审核与细粒度权限 |

两者是同一技能：目录遵循 `proj_序号_skill技能名称` 命名规范，`SKILL.md` 的 `name` 遵循 WorkBuddy 技能校验要求。

## 它能解决什么

沉淀七个可复用决策，而不是一份业务代码副本：

1. **本地优先 + 云库权威镜像**的双向幂等同步，避免发布覆盖导致账号/客户丢失。
2. **不依赖云 Auth 的自建认证**（bcrypt + Session），既有账号密码可无缝保留。
3. **独立待审核表 + 乐观并发审核**，重复注册、陈旧确认、并发审核都有确定响应。
4. **命名权限 + 删除墓碑**，敏感操作仅管理员可执行，已删账号不会被同步复活。
5. **本地 OCR + 图片路径白名单**，离线识别、无外部 API Key、拒绝任意外部图片。
6. **XLSX 全保真导入导出**，原样存储单元格后再做业务映射。
7. **单端口 HTTP 服务云端发布**，含密钥复用、WAL 处理、邮件隧道与排障清单。

## 适用场景与边界

适用：新建客户/联系人/线索管理后台；把 Excel/SQLite 单机名单改造成多人协作云端系统；实现注册审核与仅管理员可执行的敏感操作；接入 WorkBuddy 内部邮箱；发布到 WorkBuddy Sites。

不适用：多租户数据隔离、数据库级行权限替代应用层鉴权、改用云 Auth/云 Storage、前端框架构建链。边界详见 `SKILL.md`「限制」节。

## 项目结构

```
proj_006_skill_客户信息管理系统搭建/
├── SKILL.md                       # 技能主文档（触发条件、输入输出、流程、依赖、限制）
├── README.md                      # 本文件：仓库说明与快速开始
├── CHANGELOG.md                   # 版本说明
├── LICENSE                        # MIT
├── .gitignore                     # 忽略 node_modules / 数据库 / 令牌文件
├── RELEASE.md                     # GitHub 发布内容：描述、标签、提交信息、检查清单
├── references/                    # 按需加载的详细参考（不占用主文档上下文）
│   ├── schema.md                  # 数据表结构与字段约定
│   ├── auth-and-registration.md   # 认证、注册审核、命名权限、删除用户
│   ├── cloud-sync.md              # 云库/RLS、双向同步、墓碑、发布前库处理
│   ├── xlsx-and-ocr.md            # XLSX 无损导入导出、OCR 与图片安全
│   └── deployment.md              # 部署、环境变量、邮件隧道、排障表
├── scripts/
│   ├── preflight.js               # 发布前数据库检查
│   └── smoke-test.js              # 本地烟测（注册审核全链路 + 登录）
└── assets/
    ├── template/                  # 最小可运行 Express + SQLite + 前端脚手架
    │   ├── package.json
    │   ├── .env.example
    │   ├── server/
    │   │   ├── config.js
    │   │   ├── db.js
    │   │   ├── index.js
    │   │   ├── middleware/auth.js
    │   │   ├── routes/{auth,customers,users,registrations}.js
    │   │   └── utils/{validate,mailer}.js
    │   └── public/{index.html,css/styles.css,js/app.js}
    └── examples/
        ├── cloud-tables.sql        # 云库建表与 RLS 授权片段
        └── api-examples.http       # 审核/删除接口请求示例
```

## 快速开始

```bash
# 1. 复制脚手架
cp -r assets/template/ my-customer-app/
cd my-customer-app
npm install

# 2. 配置（生产务必修改密钥与管理员密码）
cp .env.example .env
# 编辑 .env：SESSION_SECRET / ADMIN_EMAIL / ADMIN_PASSWORD

# 3. 启动
npm start
# 打开 http://localhost:3000
```

验证脚手架：

```bash
node ../scripts/smoke-test.js http://127.0.0.1:3000
# 需设置 SMOKE_ADMIN_PASSWORD 为当前管理员密码
```

发布前检查：

```bash
node ../scripts/preflight.js .
```

## 实测验证记录（v1.0.0）

在隔离临时环境中实际安装依赖、启动服务并完成端到端验证：

- 脚手架烟测 9 项全部通过：健康检查、注册 pending、重复注册 409、待审核登录 403、管理员登录、审核队列、审核通过、重复审核 409、通过后登录 200。
- 删除用户权限：匿名 401、普通用户 `403 PERMISSION_DENIED`、管理员删除 200，墓碑正确落库。
- `preflight.js` 5 项检查通过：完整性 ok、8 张必需表齐全、启用管理员存在、数据计数正常、WAL checkpoint 成功。

## 依赖

- Node.js ≥ 20（推荐 22）、npm。
- npm 包见 `assets/template/package.json`。
- 可选：WorkBuddy 云服务（云库镜像）、Agent Mail MCP（审核通知）、WorkBuddy Sites（云端发布）。缺失时均按降级处理，不阻断核心业务。

## 发布到 GitHub

仓库描述、标签建议、提交信息与发布检查清单见 [`RELEASE.md`](RELEASE.md)。

## 许可

MIT，见 [`LICENSE`](LICENSE)。
