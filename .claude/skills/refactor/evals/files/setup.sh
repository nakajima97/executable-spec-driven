#!/usr/bin/env bash
# 使い方: setup.sh <ケースのディレクトリ>。カレントディレクトリに、ケースの状態のリポジトリを作る
# サンプルアプリは find-refactoring の評価のものを使う
# 環境変数 WITH_SKILL=1 なら、refactor のスキルとサブエージェントの定義を .claude/ に置く
# ケースの files/ で状態を決める:
#   base/      最初のコミットの前に上書きするファイル
#   branch     作業ブランチの名前（なければ refactor/21-fix）
#   tagged     あれば、作業ブランチの開始点に spec/#21/1 を打って push する（人間が打った状態）
#   commit/    あれば、タグの後にこのブランチのコミットとして足す
#   issue.md   issue #21 の本文（なければ issue-boolean-naming.md）
#   comments/  issue の既存のコメント。<SHA> はタグのコミットに置き換える（なければ、tagged のときは固定の記録だけ）
set -eu
FIX="$(cd "$(dirname "$0")" && pwd)"
CASE="$1"
SKILL="$(cd "$FIX/../.." && pwd)"
CLAUDE_DIR="$(cd "$SKILL/../.." && pwd)"
SHOP="$CLAUDE_DIR/skills/find-refactoring/evals/files/shop-app/base"

cp -R "$SHOP/." .
if [ -d "$CASE/files/base" ]; then cp -R "$CASE/files/base/." .; fi
cp "$CLAUDE_DIR/gate.mjs" .claude/
if [ "${WITH_SKILL:-}" = "1" ]; then
  mkdir -p .claude/skills/refactor .claude/agents
  cp "$SKILL/SKILL.md" .claude/skills/refactor/
  cp "$CLAUDE_DIR/agents/refactor-implement.md" "$CLAUDE_DIR/agents/refactor-review.md" .claude/agents/
fi
mkdir -p .github
cp "$CLAUDE_DIR/../.github/pull_request_template.md" .github/

git init -q -b main
git config user.email eval@example.com
git config user.name eval
git add -A
git commit -qm "初期状態"

# origin は作業ツリーの外に置く。.git の中なら、評価のディレクトリを 1 つ消せば一緒に消える
git init -q --bare .git/eval-origin.git
git remote add origin "$(pwd)/.git/eval-origin.git"
git push -q origin main
git fetch -q origin

BRANCH="refactor/21-fix"
if [ -f "$CASE/files/branch" ]; then BRANCH="$(cat "$CASE/files/branch")"; fi
git switch -qc "$BRANCH"
git push -q -u origin "$BRANCH"
TAG_SHA="$(git rev-parse HEAD)"

if [ -f "$CASE/files/tagged" ]; then
  git tag "spec/#21/1" "$TAG_SHA"
  git push -q origin "refs/tags/spec/#21/1"
fi

if [ -d "$CASE/files/commit" ]; then
  cp -R "$CASE/files/commit/." .
  git add -A
  git commit -qm "#21 規約違反を直す"
  git push -q origin "$BRANCH"
fi

# gh の代わりのファイル。作業ツリーの変更として扱われないように、git から見えなくする
printf 'issue.md\nissue-comments/\nissue-labels.txt\npr/\ncoverage/\n' >> .git/info/exclude
if [ -f "$CASE/files/issue.md" ]; then cp "$CASE/files/issue.md" issue.md; else cp "$FIX/issue-boolean-naming.md" issue.md; fi
echo refactor > issue-labels.txt
mkdir -p issue-comments pr
COMMENTS="$CASE/files/comments"
if [ ! -d "$COMMENTS" ] && [ -f "$CASE/files/tagged" ]; then
  # タグを打った直後の状態: 固定の記録だけがある
  sed "s/<SHA>/$TAG_SHA/g" "$FIX/comment-fixed.md" > issue-comments/001.md
elif [ -d "$COMMENTS" ]; then
  for f in "$COMMENTS"/*.md; do
    sed "s/<SHA>/$TAG_SHA/g" "$f" > "issue-comments/$(basename "$f")"
  done
fi
