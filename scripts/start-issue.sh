#!/usr/bin/env bash
# issue ごとにブランチ・worktree・herdr の tab を用意し、/dev か /refactor を起動する。
# Claude の外のターミナルで人間が実行する（/dev・/refactor はスキルから呼べず、タグは人間が打つため）。
#
# 使い方: scripts/start-issue.sh <issue番号>...
#   ラベル refactor の issue は refactor/<番号>-<名前>、それ以外は feature/<番号>-<名前> のブランチにする。
#   既存のブランチ・worktree があれば作り直さずに使う。
#   worktree は <リポジトリ>/../<リポジトリ名>-wt/issue-<番号> に作り、
#   作ったときに scripts/wt-setup.sh があれば `scripts/wt-setup.sh <issue番号> <worktreeのパス>` を実行する。
set -euo pipefail

SLUG_MAX=40
SLUG_PATTERN='^[a-z0-9]+(-[a-z0-9]+)*$'

die() { echo "エラー: $*" >&2; exit 1; }
info() { echo "==> $*"; }

if [[ $# -eq 0 ]]; then
  echo "使い方: $0 <issue番号>..." >&2
  exit 1
fi
for n in "$@"; do
  [[ "$n" =~ ^[1-9][0-9]*$ ]] || die "issue 番号は正の整数で指定してください: $n"
done

for cmd in git gh jq; do
  command -v "$cmd" >/dev/null || die "$cmd が見つかりません（scripts/doctor.sh で確かめてください）"
done

# worktree の中から実行しても、本体のリポジトリを基準にする
COMMON_DIR="$(git rev-parse --path-format=absolute --git-common-dir)"
MAIN_ROOT="$(dirname "$COMMON_DIR")"
WT_BASE="$(dirname "$MAIN_ROOT")/$(basename "$MAIN_ROOT")-wt"

BASE_REF="origin/main"
if [[ -f "$MAIN_ROOT/.claude/gate.config.json" ]]; then
  configured="$(jq -r '.baseRef // empty' "$MAIN_ROOT/.claude/gate.config.json")"
  [[ -n "$configured" ]] && BASE_REF="$configured"
fi

info "origin を取得する"
git -C "$MAIN_ROOT" fetch --quiet --tags origin
git -C "$MAIN_ROOT" rev-parse -q --verify "${BASE_REF}^{commit}" >/dev/null || die "$BASE_REF が見つかりません"

in_herdr() { [[ "${HERDR_ENV:-}" == 1 ]] && command -v herdr >/dev/null; }

generate_slug() {
  local title="$1" body="$2" slug
  command -v claude >/dev/null || return 0
  slug="$(claude -p --model haiku --tools "" --strict-mcp-config --no-session-persistence \
"次の GitHub issue の内容を表す、git のブランチ名に使う英語の短い名前を 1 つだけ出力してください。
- 小文字の英数字とハイフンだけのケバブケース（例: add-csv-export）
- 2〜5 語、${SLUG_MAX} 文字以内
- 名前以外は何も出力しない

タイトル: ${title}

本文:
${body}" 2>/dev/null | tr -d '[:space:]')" || return 0
  if [[ "$slug" =~ $SLUG_PATTERN && ${#slug} -le $SLUG_MAX ]]; then
    echo "$slug"
  fi
}

ask_slug() {
  local prefix="$1" suggested="$2" input
  while true; do
    read -r -e -i "$suggested" -p "ブランチ名を確定するには Enter（書き換えてもよい）: ${prefix}" input </dev/tty
    if [[ "$input" =~ $SLUG_PATTERN && ${#input} -le $SLUG_MAX ]]; then
      echo "$input"
      return
    fi
    echo "小文字の英数字とハイフンのケバブケース、${SLUG_MAX} 文字以内にしてください" >&2
    suggested="$input"
  done
}

# 既存のブランチ名を 1 つ出す。ローカルを優先し、2 つ以上あれば止まる
find_existing_branch() {
  local prefix="$1" found
  found="$(
    {
      git -C "$MAIN_ROOT" for-each-ref --format='%(refname:lstrip=2)' "refs/heads/${prefix}*"
      git -C "$MAIN_ROOT" for-each-ref --format='%(refname:lstrip=3)' "refs/remotes/origin/${prefix}*"
    } | sort -u
  )"
  [[ -z "$found" ]] && return 0
  [[ "$(wc -l <<<"$found")" -eq 1 ]] || die "${prefix}* のブランチが複数あります。1 つにしてから実行してください:
$found"
  echo "$found"
}

worktree_of_branch() {
  git -C "$MAIN_ROOT" worktree list --porcelain | awk -v ref="refs/heads/$1" '
    /^worktree / { path = substr($0, 10) }
    $0 == "branch " ref { print path; exit }'
}

launch() {
  local path="$1" command="$2" n="$3" tab pane
  if in_herdr; then
    tab="$(herdr tab create --workspace "$HERDR_WORKSPACE_ID" --cwd "$path" --label "#$n" --no-focus)"
    pane="$(jq -r '.result.root_pane.pane_id' <<<"$tab")"
    herdr pane run "$pane" "$command" >/dev/null
    info "#$n: herdr の tab（$pane）で起動した: $command"
  else
    info "#$n: herdr の中ではないので、次のコマンドで起動してください"
    echo "    cd \"$path\" && $command"
  fi
}

declare -a REFACTOR_PATHS=() REFACTOR_ISSUES=() TAG_COMMANDS=() TAG_NAMES=() TAG_SHAS=()
declare -A ISSUES=()
declare -a ORDER=()

# 途中の issue で止まると、それより前の issue だけが起動済みになるため、先に全部を確かめる
for n in "$@"; do
  [[ -n "${ISSUES[$n]:-}" ]] && continue
  ORDER+=("$n")
  issue="$(gh issue view "$n" --json title,body,labels,state)" || die "issue #$n を取得できません"
  [[ "$(jq -r .state <<<"$issue")" == OPEN ]] || die "issue #$n は open ではありません"
  ISSUES[$n]="$issue"
done

for n in "${ORDER[@]}"; do
  echo
  issue="${ISSUES[$n]}"
  title="$(jq -r .title <<<"$issue")"
  info "#$n: $title"

  if jq -e '.labels | map(.name) | index("refactor")' <<<"$issue" >/dev/null; then
    kind=refactor; skill=/refactor
  else
    kind=feature; skill=/dev
  fi
  prefix="${kind}/${n}-"

  branch="$(find_existing_branch "$prefix")"
  if [[ -n "$branch" ]]; then
    info "既存のブランチを使う: $branch"
    if ! git -C "$MAIN_ROOT" show-ref --verify --quiet "refs/heads/$branch"; then
      git -C "$MAIN_ROOT" branch --quiet --track "$branch" "origin/$branch"
    fi
  else
    info "ブランチ名を作る"
    suggested="$(generate_slug "$title" "$(jq -r .body <<<"$issue")")"
    [[ -z "$suggested" ]] && echo "名前を作れなかったので、入力してください" >&2
    branch="${prefix}$(ask_slug "$prefix" "$suggested")"
    git -C "$MAIN_ROOT" branch --quiet --no-track "$branch" "$BASE_REF"
    git -C "$MAIN_ROOT" push --quiet -u origin "$branch"
    info "ブランチを作って push した: $branch"
  fi

  path="$(worktree_of_branch "$branch")"
  if [[ -n "$path" ]]; then
    info "既存の worktree を使う: $path"
  else
    path="$WT_BASE/issue-$n"
    [[ -e "$path" ]] && die "$path が、$branch の worktree ではないのに存在します"
    mkdir -p "$WT_BASE"
    git -C "$MAIN_ROOT" worktree add --quiet "$path" "$branch"
    info "worktree を作った: $path"
    if [[ -f "$path/scripts/wt-setup.sh" ]]; then
      info "scripts/wt-setup.sh を実行する"
      (cd "$path" && bash scripts/wt-setup.sh "$n" "$path")
    fi
  fi

  if [[ "$kind" == feature ]]; then
    launch "$path" "claude \"$skill $n\"" "$n"
    continue
  fi

  REFACTOR_PATHS+=("$path")
  REFACTOR_ISSUES+=("$n")
  tag="spec/#$n/1"
  if git -C "$MAIN_ROOT" rev-parse -q --verify "refs/tags/$tag" >/dev/null; then
    info "$tag はもうある"
    continue
  fi
  sha="$(git -C "$path" rev-parse HEAD)"
  if [[ "$(git -C "$path" rev-list --count "$BASE_REF..HEAD")" -ne 0 ]]; then
    echo "注意: $branch には $BASE_REF にないコミットがあるため、/refactor は固定の前に止まります" >&2
  fi
  TAG_NAMES+=("$tag")
  TAG_SHAS+=("$sha")
  TAG_COMMANDS+=("git tag \"$tag\" $sha && git push origin \"refs/tags/$tag\"")
done

if [[ ${#REFACTOR_ISSUES[@]} -eq 0 ]]; then
  exit 0
fi

if [[ ${#TAG_COMMANDS[@]} -gt 0 ]]; then
  echo
  echo "======================================================================"
  echo " リファクタの結合テストを固定するタグを打ってください（人間の承認）"
  echo " このリポジトリで、Claude の外のターミナルから実行します"
  echo "======================================================================"
  printf '%s\n' "${TAG_COMMANDS[@]}"
  echo "======================================================================"
  while true; do
    read -r -p "実行したら Enter（やめるなら q）: " answer </dev/tty
    [[ "$answer" == q ]] && { echo "/refactor を起動せずに終わります"; exit 1; }
    git -C "$MAIN_ROOT" fetch --quiet --tags origin
    missing=()
    for i in "${!TAG_NAMES[@]}"; do
      local_sha="$(git -C "$MAIN_ROOT" rev-parse -q --verify "refs/tags/${TAG_NAMES[$i]}^{commit}" || true)"
      remote_sha="$(git -C "$MAIN_ROOT" ls-remote origin "refs/tags/${TAG_NAMES[$i]}" | cut -f1)"
      if [[ "$local_sha" != "${TAG_SHAS[$i]}" || "$remote_sha" != "${TAG_SHAS[$i]}" ]]; then
        missing+=("${TAG_NAMES[$i]}")
      fi
    done
    [[ ${#missing[@]} -eq 0 ]] && break
    echo "まだ打たれていないか、別のコミットを指しているタグ: ${missing[*]}" >&2
  done
fi

echo
for i in "${!REFACTOR_ISSUES[@]}"; do
  launch "${REFACTOR_PATHS[$i]}" "claude \"/refactor ${REFACTOR_ISSUES[$i]}\"" "${REFACTOR_ISSUES[$i]}"
done
