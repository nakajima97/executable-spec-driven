#!/usr/bin/env bash
# 使い方: setup.sh <ケースのディレクトリ>。カレントディレクトリに、ケースの状態のリポジトリを作る
# 環境変数 EXTRA_CLAUDE_FILES に空白区切りでファイルを並べると、最初のコミットの前に .claude/ へ足す
set -eu
FIX="$(cd "$(dirname "$0")" && pwd)"
CASE="$1"

cp -R "$FIX/base/." .
for f in ${EXTRA_CLAUDE_FILES:-}; do cp "$f" .claude/; done
git init -q -b main
git config user.email eval@example.com
git config user.name eval
git add -A
git commit -qm "初期状態"
git switch -qc 12-order-payment-status

cp "$FIX/issue-body.md" issue.md
mkdir -p issue-comments
if [ -f "$CASE/files/issue-extra.md" ]; then cat "$CASE/files/issue-extra.md" >> issue.md; fi

if [ -d "$CASE/files/branch" ]; then
  cp -R "$CASE/files/branch/." .
  git add -A
  git commit -qm "#12 仕様の途中まで"
fi
if [ -d "$CASE/files/uncommitted" ]; then cp -R "$CASE/files/uncommitted/." .; fi
if [ -d "$CASE/files/drafts" ]; then mkdir -p .dev-drafts && cp -R "$CASE/files/drafts/." .dev-drafts/; fi
