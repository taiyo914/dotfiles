#!/bin/bash
input=$(cat)

MODEL_RAW=$(echo "$input" | jq -r '.model.display_name')

# "(1M context)" -> "(1M)" に短縮する
MODEL=$(echo "$MODEL_RAW" | sed -E 's/\(([0-9]+[A-Za-z]*) context\)/(\1)/')

EFFORT=$(echo "$input" | jq -r '.effort.level // empty')
EFFORT_INFO=""
[ -n "$EFFORT" ] && EFFORT_INFO=" ${EFFORT}"

DIR=$(echo "$input" | jq -r '.workspace.current_dir')
DURATION_MS=$(echo "$input" | jq -r '.cost.total_duration_ms // 0')
PCT=$(echo "$input" | jq -r '.context_window.used_percentage // 0' | cut -d. -f1)
WINDOW_SIZE=$(echo "$input" | jq -r '.context_window.context_window_size // 0')

SESSION_ID=$(echo "$input" | jq -r '.session_id // empty')

CYAN='\033[36m'; GREEN='\033[32m'; YELLOW='\033[33m'; RED='\033[31m'; RESET='\033[0m'
# ブランチ名の色を starship の git_branch と同じ太字のオレンジにする
BRANCH_COLOR='\033[1;38;2;232;160;79m'
# Nerd Font のブランチ記号（U+F418）。macOS の bash 3.2 は $'\uXXXX' を読めないのでバイトで書く
BRANCH_SYMBOL=$(printf '\357\220\230')

# git のブランチと状態を starship と同じ形（ブランチ名 *未ステージ数 ↑先行数 ↓遅れ数）で組み立てる
BRANCH_INFO=""
if git -C "$DIR" rev-parse --git-dir > /dev/null 2>&1; then
    BRANCH=$(git -C "$DIR" branch --show-current 2>/dev/null)
    [ -z "$BRANCH" ] && BRANCH=$(git -C "$DIR" rev-parse --short HEAD 2>/dev/null)
    UNSTAGED=$(git -C "$DIR" status --porcelain 2>/dev/null | awk '/^.[^ ]/{n++} END{print n+0}')
    read -r BEHIND AHEAD < <(git -C "$DIR" rev-list --left-right --count @{upstream}...HEAD 2>/dev/null)
    GIT_STATUS=""
    [ "$UNSTAGED" -gt 0 ] && GIT_STATUS="${GIT_STATUS} ${YELLOW}*${UNSTAGED}${RESET}"
    [ "${AHEAD:-0}" -gt 0 ] && GIT_STATUS="${GIT_STATUS} ${GREEN}↑${AHEAD}${RESET}"
    [ "${BEHIND:-0}" -gt 0 ] && GIT_STATUS="${GIT_STATUS} ${RED}↓${BEHIND}${RESET}"
    BRANCH_INFO=" | ${BRANCH_COLOR}${BRANCH_SYMBOL} ${BRANCH}${RESET}${GIT_STATUS}"
fi

# コンテキストの使用率を「8% /1M」の形にし、使用率が 50% 以上で黄色、90% 以上で赤にする
if [ "$PCT" -ge 90 ]; then PCT_COLOR="$RED"
elif [ "$PCT" -ge 50 ]; then PCT_COLOR="$YELLOW"
else PCT_COLOR="$GREEN"; fi

CONTEXT_INFO="${PCT_COLOR}${PCT}%${RESET}"
if [ "$WINDOW_SIZE" -ge 1000000 ]; then
    CONTEXT_INFO="${CONTEXT_INFO} /$((WINDOW_SIZE / 1000000))M"
elif [ "$WINDOW_SIZE" -gt 0 ]; then
    CONTEXT_INFO="${CONTEXT_INFO} /$((WINDOW_SIZE / 1000))k"
fi

MINS=$((DURATION_MS / 60000))
# 経過時間は1時間までは「42m」、1時間を超えたら「1h5m」の形で表示する
if [ "$MINS" -ge 60 ]; then
    DURATION_FMT="$((MINS / 60))h$((MINS % 60))m"
else
    DURATION_FMT="${MINS}m"
fi

# 画面幅を取得し、収まらなければ2行に折り返す
COLS=$(stty size </dev/tty 2>/dev/null | awk '{print $2}')
COLS=${COLS:-${COLUMNS:-$(tput cols 2>/dev/null || echo 120)}}

LINE1="${CYAN}[$MODEL]${RESET}${EFFORT_INFO} | ${DIR##*/}${BRANCH_INFO}"
LINE2="${CONTEXT_INFO} | ${SESSION_ID} | ${DURATION_FMT}"

visible_len=$(echo -e "${LINE1} | ${LINE2}" | sed 's/\x1b\[[0-9;]*m//g' | tr -d '\n' | wc -m)

if [ "$visible_len" -gt "$COLS" ]; then
    echo -e "$LINE1"
    echo -e "$LINE2"
else
    echo -e "${LINE1} | ${LINE2}"
fi
