-- quickfix ウィンドウで、項目に済んだ印（✓ と取り消し線）を付けたり、項目をリストから消したりする。
-- ロケーションリストのウィンドウでも同じように使える

local M = {}

local CHECK_MARK = "✓ "

-- quickfix ウィンドウの行は「ファイル名|行 col 列| 本文」の形で出るので、本文が ✓ で始まる行を探す
local CHECKED_LINE_PATTERN = [[\v^[^|]*\|[^|]*\| ✓ .*$]]

-- 済んだ印を付けた行を、コメントと同じ薄い色にして取り消し線を引く。カラースキームを変えたときも色を合わせ直す
local function define_checked_highlight()
  local comment = vim.api.nvim_get_hl(0, { name = "Comment", link = false })
  vim.api.nvim_set_hl(0, "QuickfixChecked", { fg = comment.fg, strikethrough = true })
end
define_checked_highlight()
vim.api.nvim_create_autocmd("ColorScheme", { callback = define_checked_highlight })

-- 今いる quickfix ウィンドウが出しているリスト（quickfix リストかロケーションリスト）を、読む関数と置き換える関数
local function current_list()
  if vim.fn.win_gettype() == "loclist" then
    return {
      get = function(what)
        return vim.fn.getloclist(0, what)
      end,
      replace = function(what)
        vim.fn.setloclist(0, {}, "r", what)
      end,
    }
  end
  return {
    get = vim.fn.getqflist,
    replace = function(what)
      vim.fn.setqflist({}, "r", what)
    end,
  }
end

-- 操作する行の範囲を返す。ビジュアルモードなら選んだ行、ノーマルモードならカーソルの行から数を付けて押した分の行
local function target_lines()
  local mode = vim.fn.mode()
  if mode == "v" or mode == "V" or mode == "\22" then
    local first, last = vim.fn.line("v"), vim.fn.line(".")
    vim.api.nvim_feedkeys(vim.keycode("<Esc>"), "nx", false)
    return math.min(first, last), math.max(first, last)
  end
  local first = vim.fn.line(".")
  return first, first + vim.v.count1 - 1
end

-- リストの項目を入れ直す。入れ直すとカーソルが今の項目の行に飛んでしまうので、指定した行に戻す
local function replace_items(list, items, idx, cursor_line)
  local what = { items = items }
  if #items > 0 then
    what.idx = math.max(1, math.min(idx, #items))
  end
  list.replace(what)
  local line = math.max(1, math.min(cursor_line, vim.api.nvim_buf_line_count(0)))
  vim.api.nvim_win_set_cursor(0, { line, 0 })
end

-- 今の quickfix ウィンドウで、済んだ印を付けた行に取り消し線を引くようにする
function M.highlight_checked_lines()
  if not vim.w.quickfix_checked_match then
    vim.w.quickfix_checked_match = vim.fn.matchadd("QuickfixChecked", CHECKED_LINE_PATTERN)
  end
end

-- 選んだ項目の済んだ印を付け外しする。選んだ項目が全部済んでいれば印を外し、そうでなければ全部に印を付ける
function M.toggle_check()
  local first, last = target_lines()
  local list = current_list()
  local current = list.get({ items = 1, idx = 0 })
  local items = current.items
  last = math.min(last, #items)
  if first > last then
    return
  end

  local all_checked = true
  for i = first, last do
    all_checked = all_checked and vim.startswith(items[i].text, CHECK_MARK)
  end
  for i = first, last do
    local text = items[i].text
    if all_checked then
      items[i].text = text:sub(#CHECK_MARK + 1)
    elseif not vim.startswith(text, CHECK_MARK) then
      items[i].text = CHECK_MARK .. text
    end
  end
  replace_items(list, items, current.idx, vim.fn.line("."))
end

-- 選んだ項目をリストから消す。今の項目（:cnext で次に進む元の項目）より前を消したら、今の項目の番号をその分ずらす
function M.delete_items()
  local first, last = target_lines()
  local list = current_list()
  local current = list.get({ items = 1, idx = 0 })
  local items = current.items
  last = math.min(last, #items)
  if first > last then
    return
  end

  for i = last, first, -1 do
    table.remove(items, i)
  end
  local idx = current.idx
  if idx > last then
    idx = idx - (last - first + 1)
  elseif idx >= first then
    idx = first
  end
  replace_items(list, items, idx, first)
end

return M
