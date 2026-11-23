#!/bin/bash
# Claude Code の UserPromptSubmit hook から呼ぶ
# herdr の pane にまだ名前がないときに、質問の内容から「タスクの要約」の名前を Haiku に作らせて、pane の名前にする
# pane の名前は、サイドバーのエージェントの行に出る（herdr/plugins/status-icons を参照）
# space（workspace）にもまだ名前がなければ、同じ名前を space にも付ける。同じ space の 2 つ目以降の Claude は space の名前を変えない
# 一度付けた名前は変えない。pane と space の名前を付け直したいときは /retitle コマンドを使う
# 名前を作るのに数秒かかるので、裏で動かしてすぐに終わる（質問の送信を待たせない）

# 名前を作るための claude -p から呼ばれたときは何もしない
[ "${CLAUDE_SKIP_HOOKS:-}" = "1" ] && exit 0
# herdr の pane の中で動いているときだけ動かす
[ "${HERDR_ENV:-}" = "1" ] && [ -n "${HERDR_PANE_ID:-}" ] || exit 0

prompt=$(jq -r '.prompt // empty')
# スラッシュコマンドは質問ではないので名前を変えない
case "$prompt" in /*|"") exit 0 ;; esac
# 「おk」のような短い返事からは名前を作らない（次の質問で作る）
[ "${#prompt}" -lt 8 ] && exit 0

rules_file="$(dirname "$0")/workspace-title-rules.md"
log_file="${TMPDIR:-/tmp}/claude-auto-title.log"
log() { printf '%s %s %s\n' "$(date '+%m-%d %H:%M:%S')" "$HERDR_PANE_ID" "$1" >>"$log_file"; }

# space の名前が、herdr が最初に付ける名前（space を作ったフォルダの名前）のままかを調べる
# space を作ったフォルダは herdr から取れないので、pane のフォルダとその親フォルダの名前と比べる
has_default_label() {
  label=$1
  dir=$2
  [ -z "$label" ] && return 0
  while [ -n "$dir" ] && [ "$dir" != "/" ]; do
    [ "$label" = "$(basename "$dir")" ] && return 0
    dir=$(dirname "$dir")
  done
  return 1
}

(
  herdr="${HERDR_BIN_PATH:-herdr}"
  pane_info=$("$herdr" pane get "$HERDR_PANE_ID") || exit 0
  # pane が別の workspace に移動していることがあるので、今いる workspace を調べる
  workspace=$(printf '%s' "$pane_info" | jq -r '.result.pane.workspace_id')
  cwd=$(printf '%s' "$pane_info" | jq -r '.result.pane.cwd // empty')
  pane_label=$(printf '%s' "$pane_info" | jq -r '.result.pane.label // empty')
  current=$("$herdr" workspace get "$workspace" | jq -r '.result.workspace.label // empty') || exit 0
  needs_pane_title=false
  needs_space_title=false
  [ -z "$pane_label" ] && needs_pane_title=true
  has_default_label "$current" "$cwd" && needs_space_title=true
  [ "$needs_pane_title" = true ] || [ "$needs_space_title" = true ] || exit 0

  [ -f "$rules_file" ] || { log "error: $rules_file がない"; exit 0; }
  system="あなたは、ターミナルの space に付ける短い名前を作る係です。
次のルールに従って名前を作ってください。

$(cat "$rules_file")"
  # 文章で答えさせると Haiku が質問そのものに答えてしまうので、{"title": "..."} の形でしか答えられないようにする
  schema='{"type":"object","properties":{"title":{"type":"string","maxLength":30}},"required":["title"],"additionalProperties":false}'

  answer=$(cd "${TMPDIR:-/tmp}" && CLAUDE_SKIP_HOOKS=1 claude -p \
    --model haiku \
    --settings '{"disableAllHooks": true}' \
    --no-session-persistence \
    --tools "" \
    --output-format json \
    --json-schema "$schema" \
    --system-prompt "$system" \
    "質問:
${prompt:0:1000}") || { log "error: claude -p が失敗した"; exit 0; }

  # 名前から改行・前後の空白・引用符を取り除く
  title=$(printf '%s' "$answer" | jq -r '.structured_output.title // empty' | tr '\n' ' ' | sed -E 's/^[[:space:]`"「]+//; s/[[:space:]`"」]+$//')
  title=${title:0:40}

  if [ -z "$title" ]; then
    log "skip (名前が空): $answer"
    exit 0
  fi
  if [ "$needs_pane_title" = true ]; then
    "$herdr" pane rename "$HERDR_PANE_ID" "$title" >/dev/null
    log "rename pane: $title"
  fi
  if [ "$needs_space_title" = true ]; then
    "$herdr" workspace rename "$workspace" "$title" >/dev/null
    log "rename space: $current -> $title"
  fi
) </dev/null >/dev/null 2>&1 &

exit 0
