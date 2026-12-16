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
TEMPLATES="$SRC/docs/templates"
GITHUB_ACTIONS_APP_ID=15368

placed=()
kept=()
added=()
not_done=()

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

check_prerequisites() {
  local missing=() cmd
  for cmd in git gh node jq; do
    command -v "$cmd" >/dev/null || missing+=("$cmd がない")
  done
  if command -v gh >/dev/null && ! gh auth status >/dev/null 2>&1; then
    missing+=("gh が認証されていない（gh auth login）")
  fi
  if ! git -C "$TARGET" rev-parse --show-toplevel 2>/dev/null | grep -qx "$TARGET"; then
    missing+=("$TARGET が git のリポジトリのルートではない（導入先のプロジェクトルートに clone する）")
  fi
  if ((${#missing[@]})); then
    echo "前提が足りません:" >&2
    printf '  - %s\n' "${missing[@]}" >&2
    die "何も置かずに止めました"
  fi
}

copy_tree() {
  tar -C "$SRC" -cf - \
    --exclude=evals --exclude='*.test.mjs' --exclude='*-workspace' \
    "$@" | tar -C "$TARGET" -xf -
}

# $2 は $SRC からの相対パス
copy_if_absent() {
  local path="$1" from="$2"
  if [[ -e "$TARGET/$path" ]]; then
    kept+=("$path")
    return 1
  fi
  mkdir -p "$(dirname "$TARGET/$path")"
  cp "$SRC/$from" "$TARGET/$path"
  placed+=("$path")
}

place_project_files() {
  local rule
  copy_if_absent .claude/settings.json docs/templates/settings.json || true
  copy_if_absent .claude/gate.config.json docs/templates/gate.config.example.json || true
  copy_if_absent .claude/skills/verify-app/SKILL.md docs/templates/verify-app/SKILL.md || true
  copy_if_absent docs/architecture/frontend.md docs/templates/architecture/frontend.md || true
  copy_if_absent docs/architecture/backend.md docs/templates/architecture/backend.md || true
  copy_if_absent .github/workflows/gate.yml docs/templates/workflows/gate.yml || true
  copy_if_absent .github/workflows/delete-spec-tag.yml docs/templates/workflows/delete-spec-tag.yml || true
  if copy_if_absent scripts/wt-setup.sh docs/templates/wt-setup.sh; then
    chmod +x "$TARGET/scripts/wt-setup.sh"
  fi
  for rule in "$SRC"/.claude/rules/*.md; do
    copy_if_absent ".claude/rules/$(basename "$rule")" ".claude/rules/$(basename "$rule")" || true
  done
  copy_if_absent CLAUDE.md CLAUDE.md || true
  copy_if_absent docs/adr/README.md docs/templates/adr-readme.md || true
  copy_if_absent docs/adr/template.md docs/templates/adr-template.md || true
  copy_if_absent docs/coding-standards/README.md docs/templates/coding-standards/README.md || true
  copy_if_absent docs/er-diagram.md docs/templates/er-diagram.md || true
}

merge_settings() {
  local file="$TARGET/.claude/settings.json" hook_missing missing_deny tmp
  if ! jq empty "$file" 2>/dev/null; then
    not_done+=(".claude/settings.json: JSON として読めないので、フックと permissions.deny を足せませんでした")
    return
  fi
  hook_missing="$(jq '[.hooks.PreToolUse[]?.hooks[]?.command] | any(test("block-destructive-commands\\.mjs")) | not' "$file")"
  missing_deny="$(jq -r --slurpfile t "$TEMPLATES/settings.json" \
    '$t[0].permissions.deny - (.permissions.deny // []) | .[]' "$file")"
  if [[ "$hook_missing" == false && -z "$missing_deny" ]]; then
    return
  fi
  tmp="$(mktemp)"
  jq --slurpfile t "$TEMPLATES/settings.json" --argjson hook_missing "$hook_missing" '
    (if $hook_missing then
      .hooks.PreToolUse += [$t[0].hooks.PreToolUse[]
        | select(any(.hooks[]; .command | test("block-destructive-commands\\.mjs")))]
    else . end)
    | .permissions.deny = ((.permissions.deny // []) + ($t[0].permissions.deny - (.permissions.deny // [])))
  ' "$file" >"$tmp"
  # mv だと元のファイルの権限が変わるので、中身だけ書き戻す
  cat "$tmp" >"$file"
  rm -f "$tmp"
  if [[ "$hook_missing" == true ]]; then
    added+=(".claude/settings.json: hooks.PreToolUse に block-destructive-commands.mjs")
  fi
  if [[ -n "$missing_deny" ]]; then
    added+=(".claude/settings.json: permissions.deny に $(paste -sd ' ' <<<"$missing_deny")")
  fi
}

merge_claude_md() {
  local file="$TARGET/CLAUDE.md"
  grep -q '^## セキュリティ・信頼境界ルール' "$file" && return
  {
    echo
    # 導入先にはすでに自分の見出し（# …）があるので、v2 の CLAUDE.md の最初の ## から後ろだけを足す
    awk 'found || /^## /{found=1; print}' "$SRC/CLAUDE.md"
  } >>"$file"
  added+=("CLAUDE.md: 末尾に $(awk '/^## /{sub(/^## /,""); printf "%s「%s」", sep, $0; sep="・"}' "$SRC/CLAUDE.md")")
}

# gh のエラーは「gh: <理由> (HTTP 403)」の形で出るので、最後の行だけを見せる
gh_error() { tail -n 1 <<<"$1"; }

spec_tag_ruleset_exists() {
  local repo="$1" ids id
  ids="$(gh api "repos/$repo/rulesets?includes_parents=true" --paginate \
    --jq '.[] | select(.target == "tag") | .id' 2>&1)" || { echo "$ids"; return 2; }
  # 一覧にはルールの中身がないので、1 つずつ取得する
  for id in $ids; do
    if gh api "repos/$repo/rulesets/$id" --jq '
        select(.enforcement == "active")
        | select(.conditions.ref_name.include | any(. == "~ALL" or . == "refs/tags/spec/**" or . == "refs/tags/spec/*"))
        | select([.rules[].type] | (index("deletion") and index("update")))
        | .id' 2>/dev/null | grep -q .; then
      return 0
    fi
  done
  return 1
}

enable_auto_merge() {
  local repo="$1" out
  if ! out="$(gh api -X PATCH "repos/$repo" -F allow_auto_merge=true 2>&1 >/dev/null)"; then
    not_done+=("auto-merge の許可: $(gh_error "$out")")
    return
  fi
  # 使えないプランでは、エラーにならずに設定が無視されることがあるので、読み直して確かめる
  if [[ "$(gh api "repos/$repo" --jq .allow_auto_merge 2>/dev/null)" == true ]]; then
    added+=("GitHub: auto-merge を許可した")
  else
    not_done+=("auto-merge の許可: GitHub が設定を受け付けませんでした（プランによっては、プライベートリポジトリで使えません）")
  fi
}

create_spec_tag_ruleset() {
  local repo="$1" out status=0
  out="$(spec_tag_ruleset_exists "$repo")" || status=$?
  case $status in
    0)
      kept+=("GitHub: タグ spec/** のルールセット")
      return
      ;;
    2)
      not_done+=("タグ spec/** のルールセット: $(gh_error "$out")")
      return
      ;;
  esac
  if out="$(gh api -X POST "repos/$repo/rulesets" --input - 2>&1 >/dev/null <<JSON
{
  "name": "仕様のタグ spec/** を守る",
  "target": "tag",
  "enforcement": "active",
  "conditions": {"ref_name": {"include": ["refs/tags/spec/**"], "exclude": []}},
  "rules": [{"type": "update"}, {"type": "deletion"}],
  "bypass_actors": [{"actor_id": $GITHUB_ACTIONS_APP_ID, "actor_type": "Integration", "bypass_mode": "always"}]
}
JSON
  )"; then
    added+=("GitHub: タグ spec/** の移動と削除を禁止するルールセットを作った（bypass は GitHub Actions だけ）")
  else
    not_done+=("タグ spec/** のルールセット: $(gh_error "$out")")
  fi
}

setup_github() {
  local repo answer
  repo="$(cd "$TARGET" && gh repo view --json nameWithOwner --jq .nameWithOwner 2>/dev/null)" || repo=""
  if [[ -z "$repo" ]]; then
    not_done+=("GitHub の設定: GitHub 上のリポジトリが見つからないので、とばしました。GitHub にリポジトリを作って push した後、もう一度 install.sh を実行すると設定できます")
    return
  fi
  echo
  echo "GitHub のリポジトリ $repo に、次の設定をします:"
  echo "  - auto-merge を許可する"
  echo "  - タグ spec/** の移動と削除を禁止するルールセットを作る（bypass は GitHub Actions だけ）"
  printf '設定しますか？ [y/N] '
  if ! read -r answer 2>/dev/null </dev/tty; then
    echo
    not_done+=("GitHub の設定: 確認に答えられない（端末がない）ので、とばしました")
    return
  fi
  if [[ ! "$answer" =~ ^[Yy]([Ee][Ss])?$ ]]; then
    not_done+=("GitHub の設定: N と答えたので、とばしました")
    return
  fi
  enable_auto_merge "$repo"
  create_spec_tag_ruleset "$repo"
}

print_list() {
  local title="$1"
  shift
  (($#)) || return 0
  echo
  echo "$title"
  printf '  - %s\n' "$@"
}

print_report() {
  echo
  info "結果"
  print_list "置いた:" "${placed[@]}"
  print_list "既にあるので置かなかった:" "${kept[@]}"
  print_list "足した:" "${added[@]}"
  print_list "できなかった:" "${not_done[@]}"
}

main() {
  [[ $# -le 1 ]] || { echo "使い方: $0 [ref]" >&2; exit 1; }
  # 切り替え後に頭から実行し直すため、ここより前でファイルの中身に依存しない
  [[ $# -eq 1 ]] && switch_version "$1"

  check_prerequisites

  info "v2 のファイルを置く（すでにあれば上書きする）: $TARGET"
  copy_tree \
    .claude/agents .claude/skills \
    .claude/block-destructive-commands.mjs .claude/gate.mjs .claude/spec-tag.mjs \
    scripts/start-issue.sh \
    .github/ISSUE_TEMPLATE .github/pull_request_template.md
  chmod +x "$TARGET/scripts/start-issue.sh"

  info "プロジェクトに合わせて書き換えるファイルを、なければ置く"
  place_project_files

  info "既にあるファイルに、足りない項目を足す"
  merge_settings
  merge_claude_md

  info "GitHub を設定する"
  setup_github

  print_report

  echo
  if is_own_clone && [[ "$SRC" != "$TARGET" ]]; then
    info "clone を消す: $SRC"
    rm -rf -- "$SRC"
  else
    echo "$SRC が executable-spec-driven の clone か確かめられないので、消しません" >&2
  fi
}

main "$@"
exit
