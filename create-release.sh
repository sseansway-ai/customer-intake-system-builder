#!/usr/bin/env bash
# 创建 GitHub Release v1.0.0。
# 通过本地 git HTTPS 凭据调用 GitHub API，令牌不会打印到终端。
# 用法：bash create-release.sh
set -euo pipefail

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$REPO_DIR"

OWNER="sseansway-ai"
REPO="customer-intake-system-builder"
API="https://api.github.com/repos/$OWNER/$REPO/releases"
BODY_FILE="$REPO_DIR/.release-body.json"

cleanup() { rm -f "$BODY_FILE"; }
trap cleanup EXIT

echo "[1/4] 读取本地 Git 凭据"
CREDS="$(printf 'protocol=https\nhost=github.com\n\n' | git credential fill)"
TOKEN="$(printf '%s\n' "$CREDS" | awk -F= '/^password=/{print substr($0, 10)}')"
if [ -z "$TOKEN" ]; then
  echo "错误：无法读取 GitHub 凭据" >&2
  exit 1
fi

echo "[2/4] 生成 Release 正文"
python - <<'PY' > "$BODY_FILE"
import json

body = """## 概述

首次正式发布。本 Skill 沉淀自一个经过实战验证的「客户信息管理系统」全栈项目，提供从零搭建或改造同类系统的可复用范式，而不是一份业务代码副本。

## 包含内容

- `SKILL.md`：完整技能主文档，含适用场景、输入/输出规范、依赖条件、七阶段使用流程、关键不变量与限制。
- `references/` 五份分层参考文档：数据表结构、认证与注册审核、云同步与墓碑、XLSX 与 OCR、部署与排障。
- `assets/template/`：最小可运行脚手架（Express 4 + SQLite + 原生前端），包含注册审核、命名权限、删除墓碑、图片白名单校验、内部邮箱降级。
- `scripts/preflight.js`：发布前数据库检查（完整性、必需表、管理员、计数、WAL checkpoint）。
- `scripts/smoke-test.js`：本地端到端烟测（注册审核全链路 + 登录 + 审核并发）。
- `assets/examples/`：云库建表与 RLS 授权 SQL、审核/删除接口请求示例。
- README、CHANGELOG、LICENSE、.gitignore、RELEASE.md。

## 实测验证（v1.0.0）

- 脚手架在隔离临时环境安装依赖并启动，烟测 9 项全部通过：健康检查、注册 pending、重复注册 409、待审核登录 403、管理员登录、审核队列、审核通过、重复审核 409、通过后登录 200。
- 删除用户权限三态验证：匿名 401 / 普通用户 403 / 管理员 200，墓碑正确落库。
- `scripts/preflight.js` 5 项检查全部通过。

## 设计决策

- 保留 Express 后端与本地自建认证（bcrypt + Session），云数据库仅作共享存储层（路线 A）；不接入云 Auth / 云 Storage。
- 审核表与账号表分离；审核并发用 `expectedStatus` + `expectedUpdatedAt` 乐观控制。
- 删除用显式墓碑与 `revoked_at` 撤销位，不依赖时间戳容差，已删账号不会被同步复活。
- 图片字段只接受本地裸文件名，前端加载失败显示占位。
- 内部邮箱通过 Agent Mail MCP 调用，失败降级不阻断业务。

## 快速开始

```bash
cp -r assets/template/ my-customer-app/
cd my-customer-app && npm install
cp .env.example .env   # 修改 SESSION_SECRET / ADMIN_EMAIL / ADMIN_PASSWORD
npm start              # http://localhost:3000
```

## 已知限制

- 客户库全员共享，不按创建人隔离。
- 同步为最终一致（默认 10 分钟周期），跨端立即可见需手动触发。
- 云端发信需固定域名隧道或可达反代；本机回环 MCP 端点不可直接填给云端。
- 脚手架为最小可运行版本，生产仍需补充 CSRF 防护、审计告警与备份策略。

完整说明见 [README.md](https://github.com/sseansway-ai/customer-intake-system-builder/blob/main/README.md) 与 [CHANGELOG.md](https://github.com/sseansway-ai/customer-intake-system-builder/blob/main/CHANGELOG.md)。许可：MIT。"""

payload = {
    "tag_name": "v1.0.0",
    "name": "v1.0.0 - 首个正式版本",
    "body": body,
    "draft": False,
    "prerelease": False,
}
print(json.dumps(payload, ensure_ascii=False))
PY

echo "[3/4] 调用 GitHub API 创建 Release"
HTTP_STATUS="$(curl -sS -o "$REPO_DIR/.release-response.json" -w '%{http_code}' \
  -X POST \
  -H "Accept: application/vnd.github+json" \
  -H "Authorization: Bearer $TOKEN" \
  -H "X-GitHub-Api-Version: 2022-11-28" \
  "$API" \
  --data-binary @"$BODY_FILE")"

if [ "$HTTP_STATUS" = "201" ]; then
  echo "[4/4] 创建成功（HTTP 201）"
  python -c "import json; d=json.load(open('.release-response.json',encoding='utf-8')); print('Release:', d.get('html_url'))"
elif [ "$HTTP_STATUS" = "422" ]; then
  echo "[4/4] Release 可能已存在（HTTP 422），检查现有 Release："
  curl -sS -H "Authorization: Bearer $TOKEN" -H "Accept: application/vnd.github+json" \
    "https://api.github.com/repos/$OWNER/$REPO/releases/tags/v1.0.0" \
    | python -c "import json,sys; d=json.load(sys.stdin); print('Release:', d.get('html_url'))"
else
  echo "错误：HTTP $HTTP_STATUS" >&2
  cat "$REPO_DIR/.release-response.json" >&2
  exit 1
fi

rm -f "$REPO_DIR/.release-response.json"
