-- ファイルを開いているウィンドウの一番上の行に、そのファイルのパスを出す。
-- パスは白っぽい色、ファイル名は太字で出し、保存していない変更があるときは [+] を付ける

local M = {}

local WINBAR = "%{%v:lua.require'file_winbar'.render()%}"

local function escape(text)
  return (text:gsub("%%", "%%%%"))
end

-- ウィンドウの上の行に出す文字を作る
function M.render()
  local path = vim.fn.expand("%:~:.")
  local folder = vim.fn.fnamemodify(path, ":h")
  local name = vim.fn.fnamemodify(path, ":t")
  local folder_part = folder == "." and "" or (escape(folder) .. "/")

  -- ファイル名の太字は、カーソルがあるウィンドウにだけ付ける
  -- 上の行を描いている間は、描いているウィンドウが今のウィンドウになり、本当に今いるウィンドウは g:actual_curwin に入る
  if vim.api.nvim_get_current_win() ~= tonumber(vim.g.actual_curwin) then
    return " " .. folder_part .. escape(name) .. " %m"
  end
  return " " .. folder_part .. "%#FileWinbarName#" .. escape(name) .. "%* %m"
end

-- カーソルがあるウィンドウの上の行を、ふつうの文字と同じ白っぽい色にして、ファイル名は太字にする
-- カーソルがないウィンドウの上の行は、カラースキームのまま暗い色で出す
local function set_colors()
  local text_color = vim.api.nvim_get_hl(0, { name = "Normal", link = false }).fg
  local background = vim.api.nvim_get_hl(0, { name = "WinBar", link = false }).bg
  vim.api.nvim_set_hl(0, "WinBar", { fg = text_color, bg = background })
  vim.api.nvim_set_hl(0, "FileWinbarName", { fg = text_color, bg = background, bold = true })
end

-- ふつうのファイルを開いた、浮いていないウィンドウかどうか
local function shows_file(window)
  local buffer = vim.api.nvim_win_get_buf(window)
  return vim.bo[buffer].buftype == ""
    and vim.api.nvim_buf_get_name(buffer) ~= ""
    and vim.api.nvim_win_get_config(window).relative == ""
end

function M.setup()
  local group = vim.api.nvim_create_augroup("file_winbar", { clear = true })

  -- カラースキームを読み込むと色が元に戻るので、そのたびに色を付け直す
  -- LazyVim は起動時に ColorScheme の合図を出さずにカラースキームを読み込むので、起動し終わったときにも付け直す
  set_colors()
  vim.api.nvim_create_autocmd({ "ColorScheme", "VimEnter" }, { group = group, callback = set_colors })

  -- ウィンドウに出すものが変わるたびに、上の行を出すか消すかを決め直す
  vim.api.nvim_create_autocmd({ "BufWinEnter", "WinNew", "BufFilePost" }, {
    group = group,
    callback = function()
      local window = vim.api.nvim_get_current_win()
      if shows_file(window) then
        vim.wo[window].winbar = WINBAR
      -- quickfix ウィンドウなどが自分で設定した上の行は消さないように、このファイルで付けたものだけを消す
      elseif vim.wo[window].winbar == WINBAR then
        vim.wo[window].winbar = ""
      end
    end,
  })
end

return M
