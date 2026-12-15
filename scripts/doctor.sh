#!/usr/bin/env bash
# v2 のワークフローを動かすのに足りないものを一覧にする。何も変更しない。
#
# 使い方: scripts/doctor.sh
#   導入先のリポジトリの中で実行する。足りないもの（NG）があれば終了コード 1。
#   警告は、なくても動くが、あったほうがよいもの。
set -uo pipefail

ng_count=0
warn_count=0
ok() { echo "  OK    $*"; }
ng() { echo "  NG    $*"; ng_count=$((ng_count + 1)); }
warn() { echo "  警告  $*"; warn_count=$((warn_count + 1)); }
section() { echo; echo "## $*"; }

has() { command -v "$1" >/dev/null; }

section "ローカルのツール"
for cmd in git gh node jq; do
  if has "$cmd"; then ok "$cmd"; else ng "$cmd がない"; fi
done
if has gh; then
  if gh auth status >/dev/null 2>&1; then ok "gh の認証"; else ng "gh が認証されていない（gh auth login）"; fi
fi
if has claude; then ok "claude"; else warn "claude がない（start-issue.sh がブランチ名を作れないので、手で入力する）"; fi
if has herdr; then ok "herdr"; else warn "herdr がない（start-issue.sh は tab を作らず、起動のコマンドを表示する）"; fi

ROOT="$(git rev-parse --show-toplevel 2>/dev/null)" || { ng "git のリポジトリの中で実行していない"; echo; echo "NG: $ng_count 件・警告: $warn_count 件"; exit 1; }

section "リポジトリのファイル"
check_file() {
  local path="$1" hint="$2"
  if [[ -f "$ROOT/$path" ]]; then ok "$path"; else ng "$path がない（$hint）"; fi
}
check_file .claude/gate.config.json "docs/templates/gate.config.example.json から作る"
check_file .claude/skills/verify-app/SKILL.md "docs/templates/verify-app/SKILL.md から作る"
check_file docs/architecture/frontend.md "docs/templates/architecture/ から作る"
check_file docs/architecture/backend.md "docs/templates/architecture/ から作る"
check_file .github/workflows/gate.yml "docs/templates/workflows/ から写す"
check_file .github/workflows/delete-spec-tag.yml "docs/templates/workflows/ から写す"
if [[ -f "$ROOT/scripts/wt-setup.sh" ]]; then
  ok "scripts/wt-setup.sh"
else
  warn "scripts/wt-setup.sh がない（start-issue.sh が worktree を作った後の準備をしない。docs/templates/wt-setup.sh から作る）"
fi

section ".claude/settings.json"
SETTINGS="$ROOT/.claude/settings.json"
if [[ ! -f "$SETTINGS" ]]; then
  ng ".claude/settings.json がない"
elif ! jq empty "$SETTINGS" 2>/dev/null; then
  ng ".claude/settings.json が JSON として読めない"
else
  if jq -e '[.hooks.PreToolUse[]?.hooks[]?.command] | any(test("block-destructive-commands\\.mjs"))' "$SETTINGS" >/dev/null; then
    ok "PreToolUse に block-destructive-commands.mjs が登録されている"
  else
    ng "hooks.PreToolUse に block-destructive-commands.mjs が登録されていない。次を足す:
          {\"matcher\": \"Bash|Edit|Write|MultiEdit|NotebookEdit\", \"hooks\": [{\"type\": \"command\", \"command\": \"node \\\"\$CLAUDE_PROJECT_DIR/.claude/block-destructive-commands.mjs\\\"\"}]}"
  fi
  if jq -e '.permissions.deny // [] | index("Edit(.github/workflows/**)")' "$SETTINGS" >/dev/null; then
    ok "permissions.deny に Edit(.github/workflows/**) がある"
  else
    ng "permissions.deny に \"Edit(.github/workflows/**)\" がない"
  fi
fi

section "GitHub の設定"
if ! has gh || ! gh auth status >/dev/null 2>&1; then
  ng "gh が使えないので確かめられない"
else
  repo_json="$(gh repo view --json nameWithOwner,defaultBranchRef 2>/dev/null)"
  if [[ -z "$repo_json" ]]; then
    ng "GitHub のリポジトリを特定できない（origin を確かめる）"
  else
    repo="$(jq -r .nameWithOwner <<<"$repo_json")"
    default_branch="$(jq -r .defaultBranchRef.name <<<"$repo_json")"

    case "$(gh api "repos/$repo" --jq .allow_auto_merge 2>/dev/null)" in
      true) ok "auto-merge が許可されている" ;;
      false) ng "auto-merge が許可されていない（Settings → General → Allow auto-merge）" ;;
      *) warn "auto-merge の許可を確かめられない（リポジトリの管理権限が要る）" ;;
    esac

    # ルールセットの一覧には中身がないので、tag のものを 1 つずつ取得する
    tag_rulesets="$(gh api "repos/$repo/rulesets?includes_parents=true" --paginate \
      --jq '.[] | select(.target == "tag") | .id' 2>/dev/null)"
    status=$?
    if [[ $status -ne 0 ]]; then
      warn "ルールセットを確かめられない（リポジトリの管理権限が要る）"
    else
      protected=false
      for id in $tag_rulesets; do
        if gh api "repos/$repo/rulesets/$id" --jq '
            select(.enforcement == "active")
            | select(.conditions.ref_name.include | any(. == "~ALL" or . == "refs/tags/spec/**" or . == "refs/tags/spec/*"))
            | select([.rules[].type] | (index("deletion") and index("update")))
            | .id' 2>/dev/null | grep -q .; then
          protected=true
        fi
      done
      if $protected; then
        ok "タグ spec/** がルールセットで移動と削除から守られている"
      else
        ng "タグ spec/** の移動と削除を禁止するルールセットがない（bypass には GitHub Actions だけを入れる）"
      fi
    fi

    required="$(
      {
        gh api "repos/$repo/rules/branches/$default_branch" \
          --jq '.[] | select(.type == "required_status_checks") | .parameters.required_status_checks[].context' 2>/dev/null
        gh api "repos/$repo/branches/$default_branch/protection/required_status_checks" \
          --jq '.contexts[]' 2>/dev/null
      } | sort -u
    )"
    if grep -qx "ゲート" <<<"$required"; then
      ok "$default_branch への PR で、チェック「ゲート」が必須になっている"
    else
      ng "$default_branch への PR で、チェック「ゲート」が必須になっていない（ブランチ保護かルールセットで設定する）"
    fi
  fi
fi

echo
echo "NG: $ng_count 件・警告: $warn_count 件"
[[ $ng_count -eq 0 ]]
