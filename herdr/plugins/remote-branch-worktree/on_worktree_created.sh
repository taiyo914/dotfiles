#!/bin/sh
# herdr で worktree を作ったときに動くスクリプト
# herdr は同じイベントに付いたコマンドを同時に動かすので、ブランチを合わせてから準備するように、1つのスクリプトの中で順に動かしている

# ブランチを GitHub 上の同じ名前のブランチに合わせる。失敗しても、この後の準備は進める
sh sync_remote_branch.sh || true

# dotfiles-local に worktree を準備するスクリプトがあれば動かす
local_hook="${LOCAL_DOTFILES:-$HOME/dotfiles-local}/herdr/worktree-created.sh"
[ -f "$local_hook" ] || exit 0
exec sh "$local_hook"
