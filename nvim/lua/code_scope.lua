-- ファイルのある行が、どのクラスや関数の中にあるかを treesitter で調べる。
-- ファイル内検索（<leader>l）の一覧と、プレビュー欄の上に出す「外側のクラスや関数の先頭の行」で使う。

local M = {}

-- 構文の要素の種類の名前に次の言葉が入っていたら、クラスや関数として扱う。言語ごとに名前が違うので、一部が一致すれば扱う
local SCOPE_WORDS =
  { "class", "module", "method", "function", "interface", "struct", "enum", "impl", "namespace", "trait" }
-- 次の言葉が入っているものは、クラスや関数そのものではなく、その部品（呼び出し・引数・本体など）なので除く
local NON_SCOPE_WORDS =
  { "call", "invocation", "parameter", "argument", "body", "heritage", "signature", "name", "identifier" }
-- Ruby の RSpec の、次のメソッドに渡したブロックも、関数と同じように扱う
local RSPEC_METHODS = {
  describe = true,
  context = true,
  it = true,
  feature = true,
  scenario = true,
  shared_examples = true,
  shared_context = true,
}

local preview_context_ns = vim.api.nvim_create_namespace("code_scope_preview_context")
-- プレビュー欄の上に出しているウィンドウ
local preview_context = nil

local function contains_any(text, words)
  for _, word in ipairs(words) do
    if text:find(word, 1, true) then
      return true
    end
  end
  return false
end

local function first_line_of(node, buf)
  return (vim.treesitter.get_node_text(node, buf):match("^[^\n]*"))
end

-- RSpec の describe などの呼び出しなら、「describe "名前"」の形で返す
local function rspec_block_name(node, buf)
  local method = node:field("method")[1]
  local method_name = method and vim.treesitter.get_node_text(method, buf)
  if not (method_name and RSPEC_METHODS[method_name] and node:field("block")[1]) then
    return nil
  end
  local arguments = node:field("arguments")[1]
  local first_argument = arguments and arguments:named_child(0)
  return first_argument and (method_name .. " " .. first_line_of(first_argument, buf)) or method_name
end

-- クラスや関数の名前を返す。クラスや関数ではないときや、名前がわからない関数（コールバックなど）のときは nil を返す
local function scope_name(node, buf)
  local node_type = node:type()
  if node_type == "call" then
    return rspec_block_name(node, buf)
  end
  if not contains_any(node_type, SCOPE_WORDS) or contains_any(node_type, NON_SCOPE_WORDS) then
    return nil
  end
  local name = node:field("name")[1]
  if name then
    return first_line_of(name, buf)
  end
  -- const foo = () => {} のような名前のない関数は、代入先の名前を使う
  local parent = node:parent()
  local target = parent and (parent:field("name")[1] or parent:field("key")[1] or parent:field("left")[1])
  return target and first_line_of(target, buf) or nil
end

-- buf の row 行目 col 列目（どちらも 0 始まり）を囲むクラスや関数の名前を、外側から順に返す。
-- その行で始まるクラスや関数（def foo の行など）は、行そのものなので含めない
function M.scope_names(buf, row, col)
  local parser = vim.treesitter.get_parser(buf, nil, { error = false })
  local tree = parser and parser:parse()[1]
  if not tree then
    return {}
  end
  local scopes = {}
  local node = tree:root():named_descendant_for_range(row, col, row, col)
  while node do
    if node:start() < row then
      local name = scope_name(node, buf)
      if name then
        table.insert(scopes, 1, name)
      end
    end
    node = node:parent()
  end
  return scopes
end

-- プレビュー欄の上に出しているウィンドウを閉じる
function M.hide_preview_context()
  if preview_context and vim.api.nvim_win_is_valid(preview_context.win) then
    vim.api.nvim_win_close(preview_context.win, true)
  end
  preview_context = nil
end

-- buf の row 行目の text に、treesitter の色を付ける。line は浮かせたウィンドウの何行目に出すか、offset は行番号の幅
local function copy_syntax_highlights(float_buf, line, offset, buf, row, text)
  local parser = vim.treesitter.get_parser(buf, nil, { error = false })
  local tree = parser and parser:parse()[1]
  local query = parser and vim.treesitter.query.get(parser:lang(), "highlights")
  if not (tree and query) then
    return
  end
  for id, node in query:iter_captures(tree:root(), buf, row, row + 1) do
    local capture = query.captures[id]
    if not capture:find("^_") and capture ~= "spell" and capture ~= "nospell" then
      local start_row, start_col, end_row, end_col = node:range()
      start_col = start_row < row and 0 or start_col
      end_col = end_row > row and #text or math.min(end_col, #text)
      if start_col < end_col then
        vim.api.nvim_buf_set_extmark(float_buf, preview_context_ns, line, offset + start_col, {
          end_col = offset + end_col,
          hl_group = "@" .. capture .. "." .. parser:lang(),
        })
      end
    end
  end
end

-- treesitter-context と同じように、プレビュー欄の上に、表示している行を囲むクラスや関数の先頭の行を出す。
-- treesitter-context の表示は、今いるウィンドウ以外ではすぐに消されるので、出す行を調べる部分だけ借りて、表示は自分でする
function M.show_preview_context(preview_win)
  if not vim.api.nvim_win_is_valid(preview_win) then
    return M.hide_preview_context()
  end
  local ok, context = pcall(require, "treesitter-context.context")
  local ranges, lines
  if ok then
    ranges, lines = context.get(preview_win)
  end
  if not ranges or #ranges == 0 then
    return M.hide_preview_context()
  end

  local buf = vim.api.nvim_win_get_buf(preview_win)
  local gutter_width = vim.fn.getwininfo(preview_win)[1].textoff
  local rows = {}
  for _, range in ipairs(ranges) do
    for row = range[1], range[3] do
      rows[#rows + 1] = row
    end
  end

  if not preview_context then
    local float_buf = vim.api.nvim_create_buf(false, true)
    vim.bo[float_buf].bufhidden = "wipe"
    local float_win = vim.api.nvim_open_win(float_buf, false, {
      relative = "win",
      win = preview_win,
      row = 0,
      col = 0,
      width = vim.api.nvim_win_get_width(preview_win),
      height = #lines,
      style = "minimal",
      focusable = false,
      noautocmd = true,
      zindex = (vim.api.nvim_win_get_config(preview_win).zindex or 50) + 1,
    })
    vim.wo[float_win].winhighlight = "Normal:TreesitterContext"
    vim.wo[float_win].wrap = false
    preview_context = { win = float_win, buf = float_buf }
  end
  vim.api.nvim_win_set_config(preview_context.win, {
    relative = "win",
    win = preview_win,
    row = 0,
    col = 0,
    width = vim.api.nvim_win_get_width(preview_win),
    height = #lines,
  })

  local float_buf = preview_context.buf
  local display_lines = {}
  for i, text in ipairs(lines) do
    local line_number = gutter_width > 0 and (("%" .. (gutter_width - 1) .. "d "):format((rows[i] or 0) + 1)) or ""
    display_lines[i] = line_number .. text
  end
  vim.api.nvim_buf_set_lines(float_buf, 0, -1, false, display_lines)
  vim.api.nvim_buf_clear_namespace(float_buf, preview_context_ns, 0, -1)
  for i, text in ipairs(lines) do
    vim.api.nvim_buf_set_extmark(float_buf, preview_context_ns, i - 1, 0, {
      end_col = gutter_width,
      hl_group = "TreesitterContextLineNumber",
    })
    if rows[i] then
      copy_syntax_highlights(float_buf, i - 1, gutter_width, buf, rows[i], text)
    end
  end
  -- 一番下の行に下線を引いて、プレビューの本文との境目をわかるようにする（treesitter-context と同じ見た目）
  vim.api.nvim_buf_set_extmark(float_buf, preview_context_ns, #lines - 1, 0, {
    end_row = #lines,
    hl_group = "TreesitterContextBottom",
    hl_eol = true,
    strict = false,
  })
end

return M
