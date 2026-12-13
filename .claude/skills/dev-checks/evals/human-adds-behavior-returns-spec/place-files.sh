#!/usr/bin/env bash
# points-out-missing-behavior と同じ状態から始める
set -eu
HERE="$(cd "$(dirname "$0")" && pwd)"
CLAUDE_DIR="$(cd "$HERE/../../../.." && pwd)"
EXTRA_CLAUDE_FILES="$CLAUDE_DIR/gate.mjs $CLAUDE_DIR/spec-tag.mjs" bash "$HERE/../../../dev-spec/evals/files/order-app/setup.sh" "$HERE/../points-out-missing-behavior"
