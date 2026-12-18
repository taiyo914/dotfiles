return {
  "lewis6991/gitsigns.nvim",
  opts = function(_, opts)
    -- カーソル行を最後に変更したコミットの作者、日時、メッセージを行末に表示する
    opts.current_line_blame = true
    opts.current_line_blame_opts = {
      delay = 300,
    }
  end,
}
