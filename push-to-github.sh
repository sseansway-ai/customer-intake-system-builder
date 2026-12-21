#!/usr/bin/env bash
# 一键推送脚本：在 GitHub 网页创建空仓库后，于本地终端执行本脚本。
# 用法：bash push-to-github.sh
set -euo pipefail

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REMOTE_URL="https://github.com/sseansway-ai/customer-intake-system-builder.git"

cd "$REPO_DIR"

echo "[1/5] 检查工作区状态"
if [ -n "$(git status --porcelain)" ]; then
  echo "错误：工作区有未提交改动，请先提交或暂存。" >&2
  git status --short >&2
  exit 1
fi

echo "[2/5] 配置远端 origin"
if git remote get-url origin >/dev/null 2>&1; then
  git remote set-url origin "$REMOTE_URL"
else
  git remote add origin "$REMOTE_URL"
fi

echo "[3/5] 确保分支名为 main"
git branch -M main

echo "[4/5] 推送 main 分支"
git push -u origin main

echo "[5/5] 验证远端"
git ls-remote origin refs/heads/main

echo "完成：https://github.com/sseansway-ai/customer-intake-system-builder"
