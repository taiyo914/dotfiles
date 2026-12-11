-- quickfix リストの重なり（スタック）を使いやすくする。
-- picker の Ctrl + q で送ったリストに「picker の名前: 検索した言葉」の名前を付けて、何を検索したときのリストかわかるようにする。
-- quickfix ウィンドウの上の行と :Chistory では、リストを「何枚目/全部で何枚  名前」の形で出す

local M = {}

-- 検索した言葉を持たない LSP の picker。カーソルの下の言葉を、何を調べたかとしてリストの名前に使う
local CURSOR_WORD_SOURCES = {
  lsp_references = true,
  lsp_definitions = true,
  lsp_declarations = true,
  lsp_implementations = true,
  lsp_type_definitions = true,
  lsp_incoming_calls = true,
  lsp_outgoing_calls = true,
}

-- quickfix リストか、今のウィンドウのロケーションリストの、重なりを読む関数と、n 枚目に切り替えるコマンドの名前
local function stack_of(is_loclist)
  if is_loclist then
    return {
      get = function(what)
        return vim.fn.getloclist(0, what)
      end,
      go_to = "lhistory",
    }
  end
  return { get = vim.fn.getqflist, go_to = "chistory" }
end

-- picker を開いたときのウィンドウで、カーソルの下にある言葉を返す
---@param picker snacks.Picker
local function cursor_word_when_opened(picker)
  local win = picker.input.filter.current_win
  if not vim.api.nvim_win_is_valid(win) then
    return ""
  end
  return vim.api.nvim_win_call(win, function()
    return vim.fn.expand("<cword>")
  end)
end

-- picker から、リストに付ける「picker の名前: 検索した言葉」を作る
---@param picker snacks.Picker
function M.list_title(picker)
  local filter = picker.input.filter
  local query = vim.trim(filter.search) ~= "" and filter.search or filter.pattern
  if vim.trim(query) == "" and CURSOR_WORD_SOURCES[picker.opts.source] then
    query = cursor_word_when_opened(picker)
  end
  query = vim.trim(query)
  return query == "" and picker.title or ("%s: %s"):format(picker.title, query)
end

-- snacks のアクションで quickfix やロケーションリストに送り、picker は閉じずに検索欄に戻る。
-- snacks のアクションは送る前に picker を閉じ、picker の外のウィンドウに移ったときも picker を閉じるので、送っている間だけどちらも止める
---@param picker snacks.Picker
---@param action_name "qflist"|"qflist_all"|"loclist"
local function send_keeping_picker_open(picker, action_name)
  local picker_win = vim.api.nvim_get_current_win()
  local auto_close = picker.opts.auto_close
  picker.opts.auto_close = false
  picker.close = function() end
  -- :lopen は今いるウィンドウのロケーションリストを開くので、picker を開く前のウィンドウに移ってから送る
  vim.api.nvim_set_current_win(picker.main)
  local ok, err = pcall(require("snacks.picker.actions")[action_name], picker)
  vim.api.nvim_set_current_win(picker_win)
  picker.close = nil
  picker.opts.auto_close = auto_close
  if not ok then
    error(err)
  end
end

-- snacks の、quickfix やロケーションリストに送るアクションを、送ったリストに名前を付けて、picker を閉じないアクションにする。
-- snacks が picker の項目を quickfix の形に直す関数は外から呼べないので、snacks のアクションで送ってから名前だけ書き足す
---@param action_name "qflist"|"qflist_all"|"loclist"
function M.titled_send_action(action_name)
  ---@param picker snacks.Picker
  return function(picker)
    local title = M.list_title(picker)
    local main_win = picker.main
    send_keeping_picker_open(picker, action_name)
    if action_name == "loclist" then
      vim.fn.setloclist(main_win, {}, "a", { title = title })
    else
      vim.fn.setqflist({}, "a", { title = title })
    end
  end
end

-- n 枚目のリストを「n/全部で何枚  名前」の 1 行にする
local function format_list(stack, nr, last)
  return ("%d/%d  %s"):format(nr, last, stack.get({ nr = nr, title = 1 }).title)
end

-- quickfix ウィンドウの上の行に出す、今見ているリストの「何枚目/全部で何枚  名前」
function M.winbar()
  local stack = stack_of(vim.fn.win_gettype() == "loclist")
  local current, last = stack.get({ nr = 0 }).nr, stack.get({ nr = "$" }).nr
  if last == 0 then
    return ""
  end
  return " " .. format_list(stack, current, last)
end

-- quickfix リストの重なりを全部、:chistory の代わりに「何枚目/全部で何枚  名前」の形で出す。今見ているリストには > を付ける
function M.show_history()
  local stack = stack_of(false)
  local current, last = stack.get({ nr = 0 }).nr, stack.get({ nr = "$" }).nr
  if last == 0 then
    return vim.notify("quickfix リストはまだありません")
  end
  local chunks = {}
  for nr = 1, last do
    local mark = nr == current and "> " or "  "
    chunks[#chunks + 1] = { mark .. format_list(stack, nr, last) .. "\n", nr == current and "Title" or "Normal" }
  end
  vim.api.nvim_echo(chunks, false, {})
end

-- 前（古い方）か次（新しい方）のリストに、数を付けて押したらその枚数分切り替える。端に着いていたら、切り替えずにそう伝える
---@param direction "older"|"newer"
function M.switch_list(direction)
  local stack = stack_of(vim.fn.win_gettype() == "loclist")
  local current, last = stack.get({ nr = 0 }).nr, stack.get({ nr = "$" }).nr
  local step = direction == "older" and -vim.v.count1 or vim.v.count1
  local target = math.max(1, math.min(last, current + step))
  if target == current then
    local message = direction == "older" and "これより古いリストはありません"
      or "これより新しいリストはありません"
    return vim.notify(message, vim.log.levels.WARN)
  end
  vim.cmd(("silent %d%s"):format(target, stack.go_to))
end

return M
