-- ブランチ名以外の部分（モード、診断、差分、行番号、時計など）が使う幅の見込み
local OTHER_PARTS_WIDTH = 60
local BRANCH_MIN_LENGTH = 20

-- 長いブランチ名を、画面の幅に入りきる分だけ先頭から残して … で省略する
local function shorten_branch(branch)
  local max_length = math.max(vim.o.columns - OTHER_PARTS_WIDTH, BRANCH_MIN_LENGTH)
  if vim.fn.strchars(branch) <= max_length then
    return branch
  end
  return vim.fn.strcharpart(branch, 0, max_length - 1) .. "…"
end

return {
  "nvim-lualine/lualine.nvim",
  opts = function(_, opts)
    -- 一番下の行のブランチ名を、画面の幅に入りきらないときだけ省略して出す
    opts.sections.lualine_b = { { "branch", fmt = shorten_branch } }

    -- 一番下の行からファイルのアイコンとパスを消す。パスはウィンドウの上の行に出している（file_winbar.lua）
    -- パスの部分には名前が付いていないので、LazyVim の設定でアイコンのすぐ後ろにあることを目印にして消す
    for index, component in ipairs(opts.sections.lualine_c) do
      if component[1] == "filetype" then
        table.remove(opts.sections.lualine_c, index + 1)
        table.remove(opts.sections.lualine_c, index)
        break
      end
    end
  end,
}
