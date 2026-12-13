#!/usr/bin/env bash
# 使い方: setup.sh <ケースのディレクトリ>。カレントディレクトリに、ケースの状態のリポジトリを作る
# 仕様は共通の spec/ に <ケース>/files/spec を上書きしたもの。<ケース>/files/impl があれば、タグの後に実装としてコミットする
set -eu
FIX="$(cd "$(dirname "$0")" && pwd)"
CASE="$1"
CLAUDE_DIR="$(cd "$FIX/../../../../.." && pwd)"

cp -R "$FIX/base/." .
cp "$CLAUDE_DIR/gate.mjs" .claude/
git init -q -b main
git config user.email eval@example.com
git config user.name eval
git add -A
git commit -qm "初期状態"
git switch -qc 12-cart-checkout

cp -R "$FIX/spec/." .
if [ -d "$CASE/files/spec" ]; then cp -R "$CASE/files/spec/." .; fi
git add -A
git commit -qm "#12 仕様を確定する"
git tag "spec/#12"

if [ -d "$CASE/files/impl" ]; then
  cp -R "$CASE/files/impl/." .
  git add -A
  git commit -qm "#12 注文の確定を実装する"
fi

cp "$FIX/issue.md" issue.md
if [ -f "$CASE/files/issue-extra.md" ]; then cat "$CASE/files/issue-extra.md" >> issue.md; fi
mkdir -p issue-comments
