-- vim-startify などで使われていた neovim のアスキーアート
local logo_lines = {
  [[                               __]],
  [[  ___     ___    ___   __  __ /\_\    ___ ___]],
  [[ / _ `\  / __`\ / __`\/\ \/\ \\/\ \  / __` __`\]],
  [[/\ \/\ \/\  __//\ \_\ \ \ \_/ |\ \ \/\ \/\ \/\ \]],
  [[\ \_\ \_\ \____\ \____/\ \___/  \ \_\ \_\ \_\ \_\]],
  [[ \/_/\/_/\/____/\/___/  \/__/    \/_/\/_/\/_/\/_/]],
}

-- 行の終わりを空白で埋めて、すべての行を同じ幅にする
-- snacks.nvim は行ごとに真ん中にそろえるので、幅がばらばらだと絵が崩れる。ファイルに空白を書いても保存時に消えるため、ここで足す
local function pad_to_same_width(lines)
  local width = 0
  for _, line in ipairs(lines) do
    width = math.max(width, #line)
  end
  return vim.tbl_map(function(line)
    return line .. string.rep(" ", width - #line)
  end, lines)
end

return {
  {
    "folke/snacks.nvim",
    opts = {
      dashboard = {
        -- 一番上のロゴを neovim のアスキーアートにする
        preset = {
          header = table.concat(pad_to_same_width(logo_lines), "\n"),
        },
        -- 最初の画面に、最近開いたファイルとプロジェクトを5件ずつ並べ、横の数字キーで開けるようにする
        -- プロジェクトは、最近開いたファイルがある git リポジトリから作られる。選ぶとそのフォルダに移って、前回のセッションか、ファイルを探す画面を開く
        -- LazyVim の元のボタンは、一番下に同じ並べ方で置く
        sections = {
          { section = "header" },
          { icon = " ", title = "Recent Files", section = "recent_files", indent = 2, padding = 1 },
          { icon = " ", title = "Projects", section = "projects", indent = 2, padding = 1 },
          { icon = " ", title = "Keys", section = "keys", indent = 2, padding = 1 },
          { section = "startup" },
        },
      },
    },
  },
}
