#!/bin/sh
# Claude Code の Ctrl+G で開くエディタ。herdr の中ではペインを下に分割して、そこで nvim を開く
# Claude Code はこのスクリプトが終わるまで待ち、終わったらファイルの中身を入力欄に入れる
set -eu

herdr="${HERDR_BIN_PATH:-herdr}"
file="$1"

# herdr の外や、端末につながっていないとき（Claude が Bash から git などを動かしたとき）は、その場で nvim を開く
# どちらの場合も、ファイルツリーは開かず、最後の行の末尾から insert モードで書き始められるようにする
if [ -z "${HERDR_PANE_ID:-}" ] || [ ! -t 0 ]; then
  NVIM_NO_EXPLORER=1 exec nvim '+$' '+startinsert!' "$file"
fi

# 下に分割したペインで nvim を開き、nvim を閉じたらペインごと閉じる
# 上のペインは編集中のメッセージを出すだけなので、高さを 1 割にする
pane=$("$herdr" pane split --current --direction down --ratio 0.1 --focus --cwd "$PWD" \
  | jq -r '.result.pane.pane_id')
quoted_file=$(printf "'%s'" "$(printf '%s' "$file" | sed "s/'/'\\\\''/g")")
# zsh が ! を履歴の呼び出しとして読まないように、引数をシングルクォートで囲む
"$herdr" pane run "$pane" "NVIM_NO_EXPLORER=1 nvim '+\$' '+startinsert!' $quoted_file; exit" >/dev/null

# 上のペインに編集中だと表示し、待っている間に打ったキーやスクロールは画面に出さずに捨てる
# 捨てないと、nvim を閉じた後に Claude Code がそのキーを読んで、入力欄の履歴が切り替わってしまう
saved_tty=$(stty -g)
trap 'stty "$saved_tty"' EXIT
stty -echo -icanon min 0 time 0
printf '\033[2J\033[H下のペインで編集しています。nvim を閉じると Claude Code に戻ります。\n'

# ペインが閉じるまで待つ
while "$herdr" pane get "$pane" >/dev/null 2>&1; do
  cat >/dev/null
  sleep 0.2
done
cat >/dev/null
