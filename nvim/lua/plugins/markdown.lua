return {
  {
    "mfussenegger/nvim-lint",
    optional = true,
    opts = {
      linters = {
        -- nvim の設定ディレクトリにある markdownlint-cli2 の設定ファイルを使う
        ["markdownlint-cli2"] = {
          args = { "--config", vim.fn.stdpath("config") .. "/.markdownlint-cli2.yaml", "--" },
        },
      },
    },
  },
  {
    "folke/snacks.nvim",
    -- マークダウンの画像や mermaid の図を nvim の画面の中に表示する
    opts = { image = { enabled = true } },
  },
  {
    "MeanderingProgrammer/render-markdown.nvim",
    -- コードブロックの最初と最後の ``` の行を隠さず、コードと同じ背景色の帯にする
    -- 隠すと、snacks.nvim が閉じ側の ``` の行の下に出す mermaid の図まで一緒に隠れてしまうため
    opts = { code = { border = "thick" } },
  },
}
