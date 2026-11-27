#!/bin/sh
set -eu

herdr="${HERDR_BIN_PATH:-herdr}"
target="$1"

case "$target" in
  pane) filter='select(.pane_id == $id)'; id="$HERDR_ACTIVE_PANE_ID" ;;
  tab) filter='select(.tab_id == $id)'; id="$HERDR_ACTIVE_TAB_ID" ;;
  workspace) filter='select(.workspace_id == $id)'; id="$HERDR_ACTIVE_WORKSPACE_ID" ;;
  *) echo "usage: $0 pane|tab|workspace" >&2; exit 2 ;;
esac

panes=$("$herdr" pane list | jq -r --arg id "$id" ".result.panes[] | $filter | .pane_id")

# 閉じるペインのうち nvim が動いているものを、「ペイン ID と nvim の pid」の組で1行ずつ出す
nvim_processes() {
  for pane in $panes; do
    "$herdr" pane process-info --pane "$pane" \
      | jq -r --arg pane "$pane" '(.result.process_info.foreground_processes // [])[] | select(.name == "nvim") | "\($pane) \(.pid)"'
  done
}

# nvim の窓口（ソケット）に :qa を送って終了させる
# キーを打ち込むと、nvim の中で開いている lazygit などが先にキーを受け取ってしまうので、窓口から nvim 本体に直接送る
# nvim は画面を描く親プロセスと本体の子プロセスに分かれていて、窓口を開いているのは子プロセスのほう
# :qa を2回送るのは、lazygit を開いていると1回目の :qa で lazygit の窓だけが閉じて、nvim の終了が取りやめになるため
quit_nvim_via_socket() {
  for server_pid in $(pgrep -P "$1" nvim); do
    socket=$(lsof -a -p "$server_pid" -U -Fn 2>/dev/null | sed -n 's|^n\(/.*\)|\1|p' | head -n 1)
    [ -n "$socket" ] && nvim --server "$socket" --remote-send '<C-\><C-n>:qa<CR>:qa<CR>' && return 0
  done
  return 1
}

# nvim を終了させる。窓口が見つからないときは、ペインにキーを打ち込んで終了させる
nvim_list=$(nvim_processes)
echo "$nvim_list" | while read -r pane pid; do
  [ -z "$pane" ] && continue
  quit_nvim_via_socket "$pid" || "$herdr" pane send-keys "$pane" esc : q a enter >/dev/null
done

# nvim が終わるまで最大 3 秒待つ。保存していない変更があって終われないときは、閉じずに終わる
if [ -n "$nvim_list" ]; then
  tries=0
  while [ -n "$(nvim_processes)" ]; do
    tries=$((tries + 1))
    [ "$tries" -gt 30 ] && exit 0
    sleep 0.1
  done
fi

"$herdr" "$target" close "$id" >/dev/null
