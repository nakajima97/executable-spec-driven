# wt-new.sh / wt-rm.sh から source する。関数を呼ぶ前に、呼び出し側で REGISTRY を定義しておくこと。
#
# .worktree-registry の書き換えを直列化する。wt-rm.sh は対象行を除いた一時ファイルで registry を
# 置き換えるため、その間に別のプロセスが追記・削除すると更新が失われる
# （/auto-loop-parallel では複数の系統が wt-new.sh / wt-rm.sh を同時に実行しうる）。
# flock は macOS に標準で入っていないため、アトミックに作成できる mkdir をロックに使う

# registry の書き換えは一瞬で終わるため、これだけ待っても取れなければ異常終了したプロセスの残骸とみなす
REGISTRY_LOCK_TIMEOUT_SEC=30

acquire_registry_lock() {
  local lock_dir="${REGISTRY}.lock"
  local waited=0
  until mkdir "${lock_dir}" 2>/dev/null; do
    if (( waited >= REGISTRY_LOCK_TIMEOUT_SEC )); then
      echo "Error: could not acquire the registry lock within ${REGISTRY_LOCK_TIMEOUT_SEC}s: ${lock_dir}" >&2
      echo "       If no wt-new.sh / wt-rm.sh is running, remove it with 'rmdir ${lock_dir}' and retry." >&2
      return 1
    fi
    sleep 1
    waited=$((waited + 1))
  done
  # 途中で失敗して終了してもロックを残さない
  trap release_registry_lock EXIT
}

release_registry_lock() {
  rmdir "${REGISTRY}.lock" 2>/dev/null || true
  trap - EXIT
}
