#!/usr/bin/env bash
# 導入するときは scripts/wt-setup.sh に置き、プロジェクトに合わせて書き換える。
# scripts/start-issue.sh が worktree を新しく作ったときだけ、worktree の中で次の形で呼ぶ:
#   scripts/wt-setup.sh <issue番号> <worktreeのパス>
# 複数の worktree を並行で動かすので、ポート・DB・コンテナ名は worktree ごとに分ける。
# 参考実装（Laravel・Sail 前提）: https://github.com/nakajima97/executable-spec-driven/blob/main/docs/scripts/wt-new.sh
set -euo pipefail

ISSUE_NUM="$1"
WORKTREE_PATH="$2"

# 例: 依存を入れる
# npm ci

# 例: issue 番号からポートをずらし、.env に書く
# OFFSET=$((ISSUE_NUM % 100))
# cp "$(git rev-parse --path-format=absolute --git-common-dir)/../.env" "$WORKTREE_PATH/.env"
# echo "APP_PORT=$((8000 + OFFSET))" >> "$WORKTREE_PATH/.env"
# echo "STORYBOOK_PORT=$((6000 + OFFSET))" >> "$WORKTREE_PATH/.env"

echo "wt-setup.sh: #${ISSUE_NUM} の準備は未設定です（${WORKTREE_PATH}）"
