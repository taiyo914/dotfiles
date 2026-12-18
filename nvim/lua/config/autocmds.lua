-- Autocmds are automatically loaded on the VeryLazy event
-- Default autocmds that are always set: https://github.com/LazyVim/LazyVim/blob/main/lua/lazyvim/config/autocmds.lua
--
-- Add any additional autocmds here
-- with `vim.api.nvim_create_autocmd`
--
-- Or remove existing autocmds by their group name (which is prefixed with `lazyvim_` for the defaults)
-- e.g. vim.api.nvim_del_augroup_by_name("lazyvim_wrap_spell")

-- ファイルを開いたとき、ファイルツリーでそのファイルの行が真ん中に来るようにスクロールする
-- snacks.nvim の元の処理は、その行が画面に入る最小限しかスクロールしないので、行の位置が毎回変わる
-- ファイルツリーで選んで開いたときは、カーソルがすでにその行にあるので、スクロールしない
local explorer_actions = require("snacks.explorer.actions")
explorer_actions.reveal = function(picker, path)
  if picker.closed then
    return
  end
  for item, idx in picker:iter() do
    if item.file == path then
      if idx ~= picker.list.cursor then
        picker.list:view(idx, idx - math.floor(picker.list:height() / 2))
      end
      return true
    end
  end
end

-- nvim を起動したときに、ファイルツリーを最初から開いておく
-- カーソルはファイルツリーに移さず、編集画面に残す
-- 環境変数 NVIM_NO_EXPLORER が入っているときは開かない（Claude Code の Ctrl+G で開いたときなど）
local function on_start()
  if vim.env.NVIM_NO_EXPLORER then
    return
  end
  Snacks.explorer({ cwd = LazyVim.root(), enter = false })
end

-- main 以外のブランチで起動したときは、差分の比べる相手を main にしておく。ファイルツリーを開く前にやるのは、ファイルツリーに最初から main との差分を出すため
require("diff_against_main").setup()

-- このファイルは、引数なしで起動すると VimEnter より後に読み込まれるので、その場合はすぐに開く
if vim.v.vim_did_enter == 1 then
  on_start()
else
  vim.api.nvim_create_autocmd("VimEnter", { callback = on_start })
end

-- macOS の入力ソースを英数（英数キーを押したときと同じ ABC）に切り替える
-- nvim からは入力ソースを直接変えられないので、Hammerspoon の hs コマンドに頼む
-- Hammerspoon が動いていないと hs コマンドが終わらないので、1秒で打ち切る
-- hs コマンドは PATH に入れないと使えないので、PATH になければ Hammerspoon.app の中にある本体を直接使う
local hs_command = vim.fn.exepath("hs")
if hs_command == "" then
  hs_command = "/Applications/Hammerspoon.app/Contents/Frameworks/hs/hs"
end

local function switch_to_eisuu()
  if vim.fn.executable(hs_command) ~= 1 then
    return
  end
  vim.system({ hs_command, "-c", 'hs.keycodes.currentSourceID("com.apple.keylayout.ABC")' }, { timeout = 1000 })
end

-- ノーマルモードでは日本語入力だとキー操作が効かないので、次の4つのタイミングで英数にする
-- 1. nvim を起動したとき（このファイルは起動時に1回読み込まれる）
switch_to_eisuu()

-- 2. インサートモードを抜けたとき
vim.api.nvim_create_autocmd("InsertLeave", { callback = switch_to_eisuu })

-- 3. 別のアプリから nvim の画面に戻ってきたとき
-- インサートモードで日本語を書いている途中なら、日本語入力のままにする
vim.api.nvim_create_autocmd("FocusGained", {
  callback = function()
    if vim.api.nvim_get_mode().mode == "n" then
      switch_to_eisuu()
    end
  end,
})

-- 4. / の検索や : のコマンドラインからノーマルモードかビジュアルモードに戻ったとき
vim.api.nvim_create_autocmd("ModeChanged", { pattern = "c:[nvV]*", callback = switch_to_eisuu })

-- 別のペインの Claude Code などがファイルを書き換えたとき、nvim の画面から離れていなくても読み直す
-- LazyVim は nvim の画面に戻ってきたときしか読み直さないので、バッファに入ったときと、少し操作を止めたとき（updatetime の 200ms）にも確かめる
vim.api.nvim_create_autocmd({ "BufEnter", "CursorHold", "CursorHoldI" }, {
  callback = function()
    -- コマンドラインウィンドウ（q:）の中で checktime を実行するとエラーになるので避ける
    if vim.o.buftype ~= "nofile" and vim.fn.getcmdwintype() == "" then
      vim.cmd("checktime")
    end
  end,
})

-- 最後に押したキーがマウスホイールかどうかを覚えておく
local wheel_keys = {}
for _, name in ipairs({ "ScrollWheelUp", "ScrollWheelDown", "ScrollWheelLeft", "ScrollWheelRight" }) do
  wheel_keys[vim.keycode("<" .. name .. ">")] = true
end
local last_key_was_wheel = false
vim.on_key(function(_, typed)
  if typed and typed ~= "" then
    last_key_was_wheel = wheel_keys[typed] == true
  end
end)

local function is_cursor_beyond_line_end()
  return vim.fn.virtcol(".") >= vim.fn.virtcol("$")
end

-- ノーマルモードでカーソルが行末より右に行ったら、行の最後の文字に戻す
-- ホイールでスクロールしたときだけは戻さない。戻すと画面が左に戻ってしまい、横スクロールできないため
-- curswant を戻しておくと、j / k で長い行に移ったときに元の列に戻れる
vim.api.nvim_create_autocmd("CursorMoved", {
  callback = function()
    if vim.api.nvim_get_mode().mode == "n" and not last_key_was_wheel and is_cursor_beyond_line_end() then
      local view = vim.fn.winsaveview()
      vim.cmd("normal! $")
      vim.fn.winrestview({ curswant = view.curswant })
    end
  end,
})

-- インサートモードの間は virtualedit を切り、行末より右から入ったら行末から書き始める
-- こうしないと、行末からカーソルの位置までスペースが自動で入る
vim.api.nvim_create_autocmd("InsertEnter", {
  callback = function()
    local was_beyond_line_end = is_cursor_beyond_line_end()
    vim.opt.virtualedit = ""
    if was_beyond_line_end then
      vim.api.nvim_win_set_cursor(0, { vim.fn.line("."), #vim.api.nvim_get_current_line() })
    end
  end,
})
vim.api.nvim_create_autocmd("InsertLeave", {
  callback = function()
    vim.opt.virtualedit = "all"
  end,
})

-- ファイルを開いているウィンドウが1つもなければ、ダッシュボードのウィンドウを返す
local function dashboard_win_if_no_file_win()
  local dashboard_win
  for _, win in ipairs(vim.api.nvim_tabpage_list_wins(0)) do
    local buf = vim.api.nvim_win_get_buf(win)
    local is_floating = vim.api.nvim_win_get_config(win).relative ~= ""
    if not is_floating and vim.bo[buf].buftype == "" then
      return nil
    end
    if vim.bo[buf].filetype == "snacks_dashboard" then
      dashboard_win = win
    end
  end
  return dashboard_win
end

-- quickfix ウィンドウで Enter を押すかダブルクリックしたとき、項目のファイルを開いて、カーソルは quickfix ウィンドウに残す
-- ファイルを開いているウィンドウがなければ、ダッシュボードのウィンドウにファイルを開く
-- Neovim はダッシュボードを「ファイルを開けないウィンドウ」として扱い、quickfix ウィンドウを割って小さいウィンドウを作ってしまうため
-- ロケーションリストは、持ち主のウィンドウにファイルを開くので、元の動作のままにする
-- 開いたファイルでは、折りたたみを開いて、項目の行を画面の真ん中に持ってくる
local function open_quickfix_entry_keep_focus()
  local list_win = vim.api.nvim_get_current_win()
  local entry_number = vim.fn.line(".")
  local is_loclist = vim.fn.win_gettype() == "loclist"
  local dashboard_win = not is_loclist and dashboard_win_if_no_file_win()
  if dashboard_win then
    vim.api.nvim_set_current_win(dashboard_win)
  end
  vim.cmd((is_loclist and "ll " or "cc ") .. entry_number)
  vim.cmd("normal! zvzz")
  vim.api.nvim_set_current_win(list_win)
end

vim.api.nvim_create_autocmd("FileType", {
  pattern = "qf",
  callback = function(event)
    vim.keymap.set("n", "<CR>", open_quickfix_entry_keep_focus, { buffer = event.buf, desc = "Open Quickfix Entry" })
    vim.keymap.set("n", "<2-LeftMouse>", open_quickfix_entry_keep_focus, { buffer = event.buf, desc = "Open Quickfix Entry" })
  end,
})

-- quickfix ウィンドウの上の行に、今見ているリストが「何枚目/全部で何枚」か、何を検索したときのリストかを出す。
-- quickfix ウィンドウの中で < と > を押すと、前（古い方）と次（新しい方）のリストに切り替える
vim.api.nvim_create_autocmd("FileType", {
  pattern = "qf",
  callback = function(event)
    local quickfix_stack = require("quickfix_stack")
    vim.wo.winbar = "%{v:lua.require'quickfix_stack'.winbar()}"
    vim.keymap.set("n", "<", function()
      quickfix_stack.switch_list("older")
    end, { buffer = event.buf, nowait = true, desc = "Older Quickfix List" })
    vim.keymap.set("n", ">", function()
      quickfix_stack.switch_list("newer")
    end, { buffer = event.buf, nowait = true, desc = "Newer Quickfix List" })
  end,
})

-- quickfix ウィンドウの中で x を押すと、その項目に済んだ印（✓ と取り消し線）を付け外しする。
-- dd を押すと、その項目をリストから消す。どちらもビジュアルモードで選んだ行や、数を付けて押した分の行にも使える
vim.api.nvim_create_autocmd("FileType", {
  pattern = "qf",
  callback = function(event)
    local quickfix_edit = require("quickfix_edit")
    quickfix_edit.highlight_checked_lines()
    vim.keymap.set({ "n", "x" }, "x", quickfix_edit.toggle_check, { buffer = event.buf, desc = "Toggle Quickfix Check" })
    vim.keymap.set("n", "dd", quickfix_edit.delete_items, { buffer = event.buf, desc = "Delete Quickfix Items" })
    vim.keymap.set("x", "d", quickfix_edit.delete_items, { buffer = event.buf, desc = "Delete Quickfix Items" })
  end,
})

-- コマンドラインで :cnext などの、quickfix やロケーションリストの項目に移るコマンドを打ったときも、移った先の行を画面の真ん中に持ってくる。
-- 項目に移ったことを知らせるイベントはないので、コマンドラインを抜けるときに打ったコマンドを見て、コマンドが動いた後に真ん中に寄せる
local LIST_JUMP_COMMAND =
  vim.regex([[\v^\s*\d*\s*(cc|ll|[cl](n%[ext]|p%[revious]|N%[ext]|r%[ewind]|fir%[st]|la%[st]|nf%[ile]|pf%[ile]|Nf%[ile]))!?\s*\d*\s*$]])
vim.api.nvim_create_autocmd("CmdlineLeave", {
  pattern = ":",
  callback = function()
    if vim.v.event.abort or not LIST_JUMP_COMMAND:match_str(vim.fn.getcmdline()) then
      return
    end
    vim.schedule(function()
      vim.cmd("normal! zvzz")
    end)
  end,
})

-- :Chistory で、quickfix リストの重なりを「何枚目/全部で何枚  何を検索したときのリストか」の形で一覧にする。:chistory の見た目は変えられないので代わりに作る
vim.api.nvim_create_user_command("Chistory", function()
  require("quickfix_stack").show_history()
end, { desc = "Show Quickfix List History" })

-- ファイルを開いているウィンドウの一番上の行に、そのファイルのパスを出す（file_winbar.lua）
require("file_winbar").setup()

-- Markdown ではスペルチェックをオフにする
-- 必要なときは <leader>us でオンにできる
vim.api.nvim_create_autocmd("FileType", {
  pattern = "markdown",
  callback = function()
    vim.opt_local.spell = false
  end,
})

-- Ruby と TypeScript / JavaScript のファイルだけ、保存時に自動整形する。それ以外のファイルは options.lua でオフにしている
-- 自動整形しないファイルも、必要なときは <leader>cf で手動で整形できる
vim.api.nvim_create_autocmd("FileType", {
  pattern = { "ruby", "typescript", "typescriptreact", "javascript", "javascriptreact" },
  callback = function()
    vim.b.autoformat = true
  end,
})
