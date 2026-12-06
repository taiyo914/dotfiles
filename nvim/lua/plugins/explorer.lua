return {
  {
    "folke/snacks.nvim",
    -- <leader>b でファイルツリーを開く・閉じる。ほかのアプリの Cmd + B（サイドバーの開閉）にそろえる
    -- <leader>b から始まるバッファ操作のキーは、<leader>b を押してすぐ動くように、すべて <leader>t（タブの t）に移している
    keys = {
      { "<leader>b", function() Snacks.explorer({ cwd = LazyVim.root() }) end, desc = "Explorer Snacks (root dir)" },
    },
    opts = {
      picker = {
        sources = {
          explorer = {
            -- . から始まるファイルとフォルダも表示する
            hidden = true,
            -- .gitignore に書かれたファイルと .git フォルダも表示する
            ignored = true,
            -- ファイルツリーを画面の右側に、幅 25 文字で出す。snacks.nvim の初期値は左側・幅 40
            layout = { layout = { width = 25, position = "right" } },
          },
          files = {
            -- ファイル検索でも . から始まるファイルを検索の対象にする
            hidden = true,
          },
        },
      },
    },
  },
  {
    "akinsho/bufferline.nvim",
    keys = {
      { "<leader>bp", false },
      { "<leader>bP", false },
      { "<leader>br", false },
      { "<leader>bl", false },
      { "<leader>bj", false },
      { "<leader>tp", "<Cmd>BufferLineTogglePin<CR>", desc = "Toggle Pin" },
      { "<leader>tP", "<Cmd>BufferLineGroupClose ungrouped<CR>", desc = "Delete Non-Pinned Buffers" },
      { "<leader>tr", "<Cmd>BufferLineCloseRight<CR>", desc = "Delete Buffers to the Right" },
      { "<leader>tl", "<Cmd>BufferLineCloseLeft<CR>", desc = "Delete Buffers to the Left" },
      { "<leader>tj", "<Cmd>BufferLinePick<CR>", desc = "Pick Buffer" },
    },
  },
  {
    "folke/which-key.nvim",
    -- LazyVim の <leader>b の「buffer」グループを <leader>t に移す
    -- グループが <leader>b に残っていると、Space を押してしばらく待ってから b を押したときに、ファイルツリーではなくバッファの一覧が出てしまう
    opts = function(_, opts)
      for _, group in ipairs(opts.spec) do
        for _, item in ipairs(group) do
          if type(item) == "table" and item[1] == "<leader>b" then
            item[1] = "<leader>t"
          end
        end
      end
    end,
  },
}
