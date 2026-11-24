# gitに関する設定

# 現在のブランチをwebでみる
alias pr-view="gh pr view --web"

# fzf でブランチ選択
gco() {
  git branch --sort=-committerdate | fzf --height 40% | xargs git checkout
}
gdm() {
  git branch --sort=-committerdate | fzf --height 40% | xargs -I {} git diff main...{}
}

# 今いるリポジトリのワークツリーを ~/dev/worktrees/<リポジトリ名>/<ブランチ名の / を - にしたもの> に作って移動する
# 置き場所は、herdr がワークツリーを作る場所（herdr/config.toml の worktrees.directory）と同じにしている
# 使い方: リポジトリの中で wt-add <ブランチ名>
#   例: wt-add fix-foo → ブランチ taiyo914/fix-foo を ~/dev/worktrees/freee-payroll/taiyo914-fix-foo に作る
#   ブランチ名に / がないときは、先頭に「git の user.name/」を付ける
#   ブランチが手元か GitHub にあればそのブランチを使い、どちらにもなければ origin のデフォルトブランチから新しく作る
wt-add() {
  if [[ -z $1 ]]; then
    echo "使い方: wt-add <ブランチ名>" >&2
    return 1
  fi

  # 本家のリポジトリ・ブランチ名・ワークツリーの場所を決める
  local main_repo branch dir
  main_repo=$(git rev-parse --path-format=absolute --git-common-dir 2>/dev/null) || {
    echo "wt-add: Git リポジトリの中で実行してください" >&2
    return 1
  }
  main_repo=${main_repo:h}
  branch=$1
  [[ $branch == */* ]] || branch="$(git -C $main_repo config user.name)/$branch"
  dir=~/dev/worktrees/${main_repo:t}/${branch//\//-}
  if [[ -e $dir ]]; then
    echo "wt-add: $dir はすでにあります" >&2
    return 1
  fi

  # ブランチがある場所に合わせてワークツリーを作る
  echo "==> $branch のワークツリーを $dir に作ります"
  if git -C $main_repo show-ref --verify --quiet refs/heads/$branch; then
    git -C $main_repo worktree add $dir $branch || return 1
  elif git -C $main_repo ls-remote --exit-code --heads origin $branch >/dev/null; then
    git -C $main_repo fetch origin $branch &&
    git -C $main_repo worktree add --track -b $branch $dir origin/$branch || return 1
  else
    local base
    base=$(git -C $main_repo symbolic-ref --short refs/remotes/origin/HEAD 2>/dev/null) || base=origin/main
    git -C $main_repo fetch origin ${base#origin/} &&
    git -C $main_repo worktree add --no-track -b $branch $dir $base || return 1
  fi

  cd $dir
}

# 手元のブランチを fzf で選んで、まとめて消す。ブランチを使っているワークツリーがあれば、ワークツリーも一緒に消す
# 使い方: リポジトリの中で branch-prune
#   fzf は main 以外の全部のブランチを選んだ状態で開く。残したいブランチだけ Tab で外して Enter を押すと、確認のあとに消す
#   ワークツリーがあるブランチは、fzf の一覧でブランチ名の右にワークツリーの場所を表示する
#   ワークツリーにコミットしていない変更が残っているときは、画面が狭くても気づけるように頭に ! を付け、その後ろを全部黄色にし、場所の右に (uncommitted changes) と表示する。変更が残っていても消す
#   今いるワークツリーと本家のリポジトリは消せないので、そこで使っているブランチは一覧に出さない
branch-prune() {
  # 消せるブランチを、最後にコミットした日付が新しい順に集める
  # 1行は「ブランチ名 タブ ワークツリーの場所 タブ 画面に出す文字」。fzf では画面に出す文字だけを表示する
  # 画面に出す文字の中ではブランチ名とワークツリーの間をタブではなく空白2つにする。タブだとブランチ名の長さによって間の空白の数が変わるため
  local here main_repo branch worktree display
  local -a lines
  here=$(git rev-parse --show-toplevel) || return 1
  main_repo=$(git rev-parse --path-format=absolute --git-common-dir)
  main_repo=${main_repo:h}
  git for-each-ref --sort=-committerdate --format=$'%(refname:short)\t%(worktreepath)' refs/heads |
    while IFS=$'\t' read -r branch worktree; do
      [[ $branch == main || $worktree == $here || $worktree == $main_repo ]] && continue
      display=$branch
      if [[ -d $worktree && -n $(git -C $worktree status --porcelain) ]]; then
        display+=$'  \e[33m!worktree: '"${(D)worktree} (uncommitted changes)"$'\e[0m'
      elif [[ -n $worktree ]]; then
        display+="  worktree: ${(D)worktree}"
      fi
      lines+=("$branch"$'\t'"$worktree"$'\t'"$display")
    done
  if (( ${#lines} == 0 )); then
    echo "branch-prune: no branches to delete"
    return 0
  fi

  # 消すブランチを fzf で選んでもらう
  local selected
  # 選ばれているブランチは、行の頭に * を付けて文字を緑にする
  # start ではなく load で全部選ぶ。start のときはまだブランチの一覧を読み込んでいないことがあり、何も選ばれないため
  selected=$(print -rl -- $lines | fzf --multi --height 40% --bind 'load:select-all' \
    --ansi --delimiter $'\t' --with-nth '3' \
    --marker '* ' --color 'marker:green,selected-fg:green' \
    --header 'Tab: toggle  Enter: confirm  Esc: cancel') || return 0

  # fzf で全部外して Enter を押すと、カーソルの位置のブランチが選ばれてしまうので、消す前に一覧を見せて確認する
  echo "Branches to delete:"
  print -r -- $selected | awk -F'\t' '{ print "  " $3 }'
  if ! read -q "?Delete these branches? [y/N] "; then
    echo
    return 0
  fi
  echo

  # 選んだブランチを、ワークツリーがあればワークツリーから先に消す
  local line rest
  for line in ${(f)selected}; do
    branch=${line%%$'\t'*}
    rest=${line#*$'\t'}
    worktree=${rest%%$'\t'*}
    # サブモジュールを含むワークツリーや、フォルダがもうないワークツリーは git worktree remove で消せないので、そのときはフォルダを直接消してから git の登録を消す
    if [[ -n $worktree ]]; then
      git worktree remove --force --force $worktree 2>/dev/null || { rm -rf $worktree && git worktree prune; }
    fi
    git branch -D $branch
  done
}