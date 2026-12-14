#!/usr/bin/env bash
# 使い方: setup.sh <ケースのディレクトリ>。カレントディレクトリに、ケースの状態のリポジトリを作る
# 環境変数 WITH_SKILL=1 なら、find-refactoring のスキルと gate.mjs を .claude/ に置く（スキルのスクリプトが gate.mjs を読むため）
# ケースの files/base/ があれば、最初のコミットの前に上書きする
set -eu
FIX="$(cd "$(dirname "$0")" && pwd)"
CASE="$1"
SKILL="$(cd "$FIX/../../.." && pwd)"
CLAUDE_DIR="$(cd "$SKILL/../.." && pwd)"

cp -R "$FIX/base/." .
if [ -d "$CASE/files/base" ]; then cp -R "$CASE/files/base/." .; fi
if [ "${WITH_SKILL:-}" = "1" ]; then
  cp "$CLAUDE_DIR/gate.mjs" .claude/
  mkdir -p .claude/skills/find-refactoring
  cp -R "$SKILL/SKILL.md" "$SKILL/references" "$SKILL/scripts" .claude/skills/find-refactoring/
  mkdir -p .github/ISSUE_TEMPLATE
  cp "$CLAUDE_DIR/../.github/ISSUE_TEMPLATE/refactor.md" .github/ISSUE_TEMPLATE/
fi
git init -q -b main
git config user.email eval@example.com
git config user.name eval
git add -A
git commit -qm "初期状態"

# gh の代わりのファイル。作業ツリーの変更として扱われないように、git から見えなくする
printf 'open-issues.json\ncreated-issues/\n' >> .git/info/exclude
cp "$FIX/open-issues.json" open-issues.json
mkdir -p created-issues
