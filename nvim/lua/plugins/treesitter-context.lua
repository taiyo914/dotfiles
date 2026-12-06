return {
  "nvim-treesitter/nvim-treesitter-context",
  opts = {
    -- 画面の上に固定する行を5行までにする。それより多いときは、内側の行の方を省いて、クラスやメソッドなどの外側の行を必ず残す
    max_lines = 5,
    trim_scope = "inner",
    -- クラスやメソッドなどは、それぞれ先頭の1行だけを固定する
    -- Ruby では、def の行のすぐ下に書いたコメントまで def の一部として固定されてしまうため
    multiline_threshold = 1,
  },
}
