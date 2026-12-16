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
# 導入先が直す前提のテンプレートは、置かれているだけでは OK にしない
template_unfilled() {
  local path="$1" template="$2" marker="$3"
  if [[ -n "$marker" ]]; then
    grep -qF -- "$marker" "$ROOT/$path"
  else
    [[ -f "$ROOT/$template" ]] && cmp -s "$ROOT/$path" "$ROOT/$template"
  fi
}
check_template() {
  local level="$1" path="$2" template="$3" marker="$4" todo="$5"
  if [[ ! -f "$ROOT/$path" ]]; then
    "$level" "$path がない
          → mkdir -p $(dirname "$path") && cp $template $path"
  elif [[ -n "$todo" ]] && template_unfilled "$path" "$template" "$marker"; then
    "$level" "$path がテンプレートのまま
          → $todo"
  else
    ok "$path"
  fi
}
check_template ng .claude/gate.config.json docs/templates/gate.config.example.json "" \
  "specPatterns を docs/architecture/ の [仕様: …] の置き場所に、checks をプロジェクトのコマンドに合わせる"
check_template ng .claude/skills/verify-app/SKILL.md docs/templates/verify-app/SKILL.md "導入するときに:" \
  "<...> を、実際に一度動かして確かめた手順で埋め、冒頭の「導入するときに」のコメントを消す"
check_template ng docs/architecture/frontend.md docs/templates/architecture/frontend.md "導入するときに:" \
  "構成をプロジェクトに合わせて直し、冒頭の「導入するときに」のコメントを消す"
check_template ng docs/architecture/backend.md docs/templates/architecture/backend.md "導入するときに:" \
  "<...> をプロジェクトの構成で埋め、冒頭の「導入するときに」のコメントを消す"
check_template ng .github/workflows/gate.yml docs/templates/workflows/gate.yml "" ""
check_template ng .github/workflows/delete-spec-tag.yml docs/templates/workflows/delete-spec-tag.yml "" ""
check_template warn scripts/wt-setup.sh docs/templates/wt-setup.sh "の準備は未設定です" \
  "worktree ごとの準備（依存・ポート・DB）を書く。準備が要らなければ、最後の「未設定です」の echo を消す"

section ".claude/settings.json"
SETTINGS="$ROOT/.claude/settings.json"
if [[ ! -f "$SETTINGS" ]]; then
  ng ".claude/settings.json がない
          → mkdir -p .claude && cp docs/templates/settings.json .claude/settings.json"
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
    ng "permissions.deny に \"Edit(.github/workflows/**)\" がない
          → .claude/settings.json の permissions.deny に足す"
  fi
fi

section "GitHub の設定"
if ! has gh || ! gh auth status >/dev/null 2>&1; then
  ng "gh が使えないので確かめられない"
else
  repo_json="$(gh repo view --json nameWithOwner,defaultBranchRef 2>/dev/null)"
  if [[ -z "$repo_json" ]]; then
    ng "GitHub のリポジトリを特定できない（origin がない）
          → コミットしてから gh repo create <名前> --private --source=. --push で作って push し、doctor.sh を実行し直す"
  else
    repo="$(jq -r .nameWithOwner <<<"$repo_json")"
    default_branch="$(jq -r .defaultBranchRef.name <<<"$repo_json")"

    case "$(gh api "repos/$repo" --jq .allow_auto_merge 2>/dev/null)" in
      true) ok "auto-merge が許可されている" ;;
      false) ng "auto-merge が許可されていない
          → gh repo edit --enable-auto-merge（または Settings → General → Allow auto-merge）" ;;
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
        ng "タグ spec/** の移動と削除を禁止するルールセットがない
          → Settings → Rules → Rulesets → New tag ruleset で、対象を spec/**、ルールを Restrict updates と Restrict deletions にし、bypass には GitHub Actions だけを入れる"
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
      ng "$default_branch への PR で、チェック「ゲート」が必須になっていない
          → Settings → Rules → Rulesets → New branch ruleset で、対象を $default_branch、ルールを Require status checks to pass にし、チェック「ゲート」を足す"
    fi
  fi
fi

echo
echo "NG: $ng_count 件・警告: $warn_count 件"
[[ $ng_count -eq 0 ]]
