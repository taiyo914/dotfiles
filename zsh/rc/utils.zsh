# 雑に便利なコマンドを入れる

alias c="clear"
alias s-zsh='source ~/.zshrc'

# よく使うディレクトリへのcdエイリアス
alias vault='cd ~/vault'
alias dev='cd ~/dev'
alias dot='cd ~/dotfiles'
alias books='cd ~/books'
alias key='cd ~/keyboards'
alias cline='cd ~/keyboards/cline46/zmk-config'
alias keyball='cd ~/keyboards/keyball61'
alias ctx='cd ~/no-ctx'

# lazydocker/lazygit のエイリアス
alias lzd='lazydocker'
alias lzg='lazygit'

# 現在のディレクトリを nvim で開き、起動が終わったら lazygit の画面を開く
ngit() {
  nvim -c 'autocmd User VeryLazy ++once lua vim.schedule(function() Snacks.lazygit() end)' "$@"
}

# neovim のエイリアス
alias n='nvim'
alias nv='nvim'
alias ng='ngit'

# コマンドの履歴がグローバル&リアルタイムに共有されるzshのオプション
setopt SHARE_HISTORY

# fzf の preview を bat で色を付けて表示する
alias fzf-preview="fzf --preview 'bat --color=always {}' --preview-window '~3'"

# eza はアイコン付きのツリー表示にする。eza 2 のように階層を指定できる（デフォルトは1）
eza() {
  local level=1
  if [[ "$1" == <-> ]]; then
    level=$1
    shift
  fi
  # --icons=auto は出力がターミナルのときだけアイコンを付ける設定 
  command eza --icons=auto -T -L "$level" "$@"
}

# ~/dev にあるリポジトリを fzf で選んで移動する
repo() {
  local name
  name=$(print -l ~/dev/*(/:t) | fzf --height 40% --reverse) || return
  cd ~/dev/"$name"
}

