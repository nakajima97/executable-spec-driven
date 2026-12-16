#!/usr/bin/env bash
# executable-spec-driven v2 install
# 上の行は、指定された版が v2 の install.sh を持つかの目印。消さない。
#
# 使い方: 導入先のプロジェクトルートにこのリポジトリを clone し、中の install.sh を実行する。
#   git clone https://github.com/nakajima97/executable-spec-driven.git
#   ./executable-spec-driven/install.sh [ref]
# ref（tag など）を付けるとその版を、付けなければ main の最新を置く。
# 成功したら clone を消す。
set -euo pipefail

SRC="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
TARGET="$(dirname "$SRC")"
V2_MARKER='^# executable-spec-driven v2 install$'

die() {
  echo "エラー: $*" >&2
  echo "clone は残しています。消すときは: rm -rf \"$SRC\"" >&2
  exit 1
}
info() { echo "==> $*"; }

is_own_clone() {
  [[ -d "$SRC/.git" ]] || return 1
  git -C "$SRC" rev-parse --show-toplevel 2>/dev/null | grep -qx "$SRC" || return 1
  git -C "$SRC" remote get-url origin 2>/dev/null | grep -Eq '[/:]executable-spec-driven(\.git)?/?$'
}

switch_version() {
  local ref="$1"
  is_own_clone || die "$SRC は executable-spec-driven の clone ではないので、版を切り替えられません"
  info "$ref に切り替える"
  git -C "$SRC" fetch --quiet --tags origin || die "origin を取得できません"
  git -C "$SRC" checkout --quiet --detach "$ref" || die "$ref に切り替えられません"
  if [[ ! -f "$SRC/install.sh" ]] || ! grep -Eq "$V2_MARKER" "$SRC/install.sh"; then
    die "$ref には v2 の install.sh がありません"
  fi
  exec bash "$SRC/install.sh"
}

copy_tree() {
  tar -C "$SRC" -cf - \
    --exclude=evals --exclude='*.test.mjs' --exclude='*-workspace' \
    "$@" | tar -C "$TARGET" -xf -
}

copy_if_absent() {
  local path="$1" from="${2:-$1}"
  if [[ -e "$TARGET/$path" ]]; then
    info "すでにあるので置かない: $path"
    return 1
  fi
  mkdir -p "$(dirname "$TARGET/$path")"
  cp "$SRC/$from" "$TARGET/$path"
  info "置いた: $path"
}

main() {
  [[ $# -le 1 ]] || { echo "使い方: $0 [ref]" >&2; exit 1; }
  # 切り替え後に頭から実行し直すため、ここより前でファイルの中身に依存しない
  [[ $# -eq 1 ]] && switch_version "$1"

  git -C "$TARGET" rev-parse --show-toplevel 2>/dev/null | grep -qx "$TARGET" \
    || die "$TARGET は git のリポジトリのルートではありません。導入先のプロジェクトルートに clone してください"

  info "v2 のファイルを置く（すでにあれば上書きする）: $TARGET"
  copy_tree \
    .claude/agents .claude/skills \
    .claude/block-destructive-commands.mjs .claude/gate.mjs .claude/spec-tag.mjs \
    scripts/start-issue.sh scripts/doctor.sh \
    .github/ISSUE_TEMPLATE .github/pull_request_template.md \
    docs/templates
  chmod +x "$TARGET/scripts/start-issue.sh" "$TARGET/scripts/doctor.sh"

  info "導入先が書き換えるファイルは、なければ置く"
  copy_if_absent .claude/settings.json docs/templates/settings.json || true
  copy_if_absent .claude/gate.config.json docs/templates/gate.config.example.json || true
  copy_if_absent .claude/skills/verify-app/SKILL.md docs/templates/verify-app/SKILL.md || true
  copy_if_absent docs/architecture/frontend.md docs/templates/architecture/frontend.md || true
  copy_if_absent docs/architecture/backend.md docs/templates/architecture/backend.md || true
  copy_if_absent .github/workflows/gate.yml docs/templates/workflows/gate.yml || true
  copy_if_absent .github/workflows/delete-spec-tag.yml docs/templates/workflows/delete-spec-tag.yml || true
  copy_if_absent scripts/wt-setup.sh docs/templates/wt-setup.sh && chmod +x "$TARGET/scripts/wt-setup.sh" || true
  for rule in "$SRC"/.claude/rules/*.md; do
    copy_if_absent ".claude/rules/$(basename "$rule")" || true
  done
  if ! copy_if_absent CLAUDE.md && ! grep -q '^## セキュリティ・信頼境界ルール' "$TARGET/CLAUDE.md"; then
    echo
    echo "---- CLAUDE.md に足りない項目（v2 の CLAUDE.md の全文。必要な部分を足す） ----"
    cat "$SRC/CLAUDE.md"
    echo "---- ここまで ----"
  fi

  info "足りないものを確かめる"
  (cd "$TARGET" && bash scripts/doctor.sh) || true

  echo
  info "置き終わりました。NG・警告の項目は各行の「→」のとおりに直し、scripts/doctor.sh で確かめ直してください"

  if is_own_clone && [[ "$SRC" != "$TARGET" ]]; then
    info "clone を消す: $SRC"
    rm -rf -- "$SRC"
  else
    echo "$SRC が executable-spec-driven の clone か確かめられないので、消しません" >&2
  fi
}

main "$@"
exit
