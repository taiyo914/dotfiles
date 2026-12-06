local BRANCH_MAX_LENGTH = 20

-- 長いブランチ名を、先頭だけ残して … で省略する
local function shorten_branch(branch)
  if vim.fn.strchars(branch) <= BRANCH_MAX_LENGTH then
    return branch
  end
  return vim.fn.strcharpart(branch, 0, BRANCH_MAX_LENGTH - 1) .. "…"
end

return {
  "nvim-lualine/lualine.nvim",
  opts = function(_, opts)
    -- 一番下の行のブランチ名を、20文字を超えたら省略して出す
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
