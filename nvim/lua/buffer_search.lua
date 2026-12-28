-- 今のファイルの中を、ripgrep の Perl 互換の正規表現（rg -P）で検索する。
-- 入力欄は今のウィンドウの右上に出し、打つたびに一致した場所に色を付ける。
-- 入力欄を閉じた後は、n / N でこの検索の一致に移動する。/ や * で普通に検索すると、n / N は元の動きに戻る。
-- rg は 1 行ずつ検索するので、複数の行にまたがる一致は探せない。

local M = {}

local highlight_ns = vim.api.nvim_create_namespace("buffer_search")
local input_ns = vim.api.nvim_create_namespace("buffer_search_input")
local refresh_group_name = "buffer_search_refresh"
local history_path = vim.fn.stdpath("data") .. "/buffer_search_history.json"
local MAX_HISTORY = 100
local MAX_DROPDOWN_HEIGHT = 10

-- 入力欄を開いている間の状態。入力欄を開くたびに作り直し、閉じたら nil にする
local session = nil
-- 入力欄を閉じたときに確定した検索。n / N で使う
local last = nil
-- 一致した場所に色を付けているバッファ
local highlighted_buf = nil
-- 非同期の検索を始めるたびに 1 増やす。結果が返ってきたときに値が変わっていたら、その結果は古いので捨てる
local search_generation = 0

-- 過去に検索した文字列を、新しい順に読み込む
local function read_history()
  local fd = io.open(history_path, "r")
  if not fd then
    return {}
  end
  local ok, items = pcall(vim.json.decode, fd:read("*a"))
  fd:close()
  return ok and type(items) == "table" and items or {}
end

-- 履歴をファイルに書き込む
local function write_history(items)
  local fd = io.open(history_path, "w")
  if not fd then
    return
  end
  fd:write(vim.json.encode(items))
  fd:close()
end

-- 履歴の先頭に文字列を足す。同じ文字列が前にあれば消す。
-- 別の Neovim が書き足した履歴を消さないように、書く直前にファイルを読み直す
local function add_history(pattern)
  local items = vim.tbl_filter(function(item)
    return item ~= pattern
  end, read_history())
  table.insert(items, 1, pattern)
  write_history(vim.list_slice(items, 1, MAX_HISTORY))
end

-- 履歴から文字列を消す
local function delete_history(pattern)
  write_history(vim.tbl_filter(function(item)
    return item ~= pattern
  end, read_history()))
end

-- バッファの中身を rg -P に渡す検索のコマンドを作る
local function rg_command(pattern)
  return { "rg", "--no-config", "--json", "--pcre2", "--smart-case", "-e", pattern, "-" }
end

local function buffer_text(buf)
  return table.concat(vim.api.nvim_buf_get_lines(buf, 0, -1, false), "\n") .. "\n"
end

-- rg の結果から、一致した場所（0 始まりの行と、バイト単位の列）の一覧を作る。正規表現が間違っているときは nil を返す
local function parse_matches(result)
  -- rg は、エラーのときに終了コード 2 を返す
  if result.code == 2 then
    return nil
  end
  local matches = {}
  for line in (result.stdout or ""):gmatch("[^\n]+") do
    if vim.startswith(line, '{"type":"match"') then
      local data = vim.json.decode(line).data
      for _, submatch in ipairs(data.submatches) do
        matches[#matches + 1] = { row = data.line_number - 1, col = submatch.start, end_col = submatch["end"] }
      end
    end
  end
  return matches
end

-- バッファを非同期で検索して、結果を on_done に渡す。後から別の検索を始めたら、前の検索の結果は渡さない
local function search_async(buf, pattern, on_done)
  search_generation = search_generation + 1
  local generation = search_generation
  vim.system(
    rg_command(pattern),
    { stdin = buffer_text(buf), text = true },
    vim.schedule_wrap(function(result)
      if generation == search_generation then
        on_done(parse_matches(result))
      end
    end)
  )
end

-- バッファを検索して、終わるまで待って結果を返す
local function search_sync(buf, pattern)
  search_generation = search_generation + 1
  return parse_matches(vim.system(rg_command(pattern), { stdin = buffer_text(buf), text = true }):wait())
end

local function is_before(row_a, col_a, row_b, col_b)
  return row_a < row_b or (row_a == row_b and col_a < col_b)
end

-- 指定した位置から forward の向きに進んで最初にある一致の番号を返す。端まで行ったら反対の端に戻る
local function find_match_index(matches, row, col, forward, include_same_position)
  if forward then
    for i, match in ipairs(matches) do
      local is_same_position = match.row == row and match.col == col
      if is_before(row, col, match.row, match.col) or (include_same_position and is_same_position) then
        return i
      end
    end
    return 1
  end
  for i = #matches, 1, -1 do
    if is_before(matches[i].row, matches[i].col, row, col) then
      return i
    end
  end
  return #matches
end

-- カーソルがちょうど一致の先頭にあれば、その一致の番号を返す
local function match_index_at_cursor(matches)
  local cursor = vim.api.nvim_win_get_cursor(0)
  for i, match in ipairs(matches) do
    if match.row == cursor[1] - 1 and match.col == cursor[2] then
      return i
    end
  end
  return 0
end

-- 一致した場所の色を消す
local function clear_highlights()
  if highlighted_buf and vim.api.nvim_buf_is_valid(highlighted_buf) then
    vim.api.nvim_buf_clear_namespace(highlighted_buf, highlight_ns, 0, -1)
  end
  highlighted_buf = nil
  pcall(vim.api.nvim_del_augroup_by_name, refresh_group_name)
end

local show_highlights

-- ファイルを書き換えたときに、確定した検索でもう一度検索して色を付け直す
local function refresh_highlights(buf)
  if session or not last then
    return
  end
  search_async(buf, last.pattern, function(matches)
    if matches and highlighted_buf == buf then
      show_highlights(buf, matches, match_index_at_cursor(matches))
    end
  end)
end

-- 一致した場所に色を付ける。current 番目の一致は別の色にする
function show_highlights(buf, matches, current)
  clear_highlights()
  highlighted_buf = buf
  for i, match in ipairs(matches) do
    -- 幅が 0 の一致（\b や (?=...) だけのパターン）は、色を付ける文字がないので飛ばす
    if match.end_col > match.col then
      vim.api.nvim_buf_set_extmark(buf, highlight_ns, match.row, match.col, {
        end_col = match.end_col,
        hl_group = i == current and "CurSearch" or "Search",
        priority = i == current and 1001 or 1000,
        -- 検索している間にファイルが書き換わると列がずれることがあるので、行からはみ出してもエラーにしない
        strict = false,
      })
    end
  end
  vim.api.nvim_create_autocmd({ "TextChanged", "TextChangedI" }, {
    group = vim.api.nvim_create_augroup(refresh_group_name, { clear = true }),
    buffer = buf,
    callback = function()
      refresh_highlights(buf)
    end,
  })
end

-- カーソルを一致した場所に移し、折りたたまれていれば開く
local function jump_to(win, match)
  vim.api.nvim_win_set_cursor(win, { match.row + 1, match.col })
  vim.api.nvim_win_call(win, function()
    vim.cmd("normal! zv")
  end)
end

-- 入力欄の右端に「3/12」のような件数を出す
local function show_count(text, hl)
  session.count_mark = vim.api.nvim_buf_set_extmark(session.input_buf, input_ns, 0, 0, {
    id = session.count_mark,
    virt_text = { { text .. " ", hl } },
    virt_text_pos = "right_align",
  })
end

-- 今の一致に色を付けてカーソルを移し、件数を更新する
local function show_current_match()
  show_highlights(session.target_buf, session.matches, session.current)
  if #session.matches == 0 then
    vim.api.nvim_win_set_cursor(session.target_win, { session.origin.row + 1, session.origin.col })
    return show_count("一致なし", "DiagnosticWarn")
  end
  jump_to(session.target_win, session.matches[session.current])
  show_count(("%d/%d"):format(session.current, #session.matches), "Comment")
end

-- 入力欄の文字で検索した結果を受け取り、色を付けて、検索を始めた場所から一番近い一致にカーソルを移す
local function apply_search_result(pattern, matches)
  session.searched_pattern = pattern
  if not matches then
    session.has_error = true
    session.matches, session.current = {}, 0
    clear_highlights()
    return show_count("正規表現エラー", "DiagnosticError")
  end
  session.matches = matches
  session.current = #matches > 0 and find_match_index(matches, session.origin.row, session.origin.col, true, true) or 0
  show_current_match()
end

-- 打った文字の検索がまだ終わっていなければ、終わるまで待って結果を反映する。
-- 打ってすぐに Enter や Esc を押したときに、検索の結果が返ってくる前の古い一致で動かないようにするため
local function finish_pending_search()
  local pattern = session.pattern
  if pattern ~= "" and session.searched_pattern ~= pattern then
    apply_search_result(pattern, search_sync(session.target_buf, pattern))
  end
end

-- 入力欄で、次（forward が false なら前）の一致に移る
local function move_in_input(forward)
  finish_pending_search()
  local count = #session.matches
  if count == 0 then
    return
  end
  session.current = (session.current - 1 + (forward and 1 or -1)) % count + 1
  show_current_match()
end

-- 履歴の一覧を閉じる
local function hide_dropdown()
  local dropdown = session.dropdown
  session.dropdown = nil
  if dropdown and vim.api.nvim_win_is_valid(dropdown.win) then
    vim.api.nvim_win_close(dropdown.win, true)
  end
end

-- 入力欄のすぐ下に、過去に検索した文字列の一覧を出す。履歴がなければ閉じる
local function show_dropdown()
  local items = read_history()
  if #items == 0 then
    return hide_dropdown()
  end
  local height = math.min(#items, MAX_DROPDOWN_HEIGHT)
  local dropdown = session.dropdown
  if not dropdown then
    local buf = vim.api.nvim_create_buf(false, true)
    vim.bo[buf].bufhidden = "wipe"
    local win = vim.api.nvim_open_win(buf, false, {
      relative = "win",
      win = session.target_win,
      anchor = "NE",
      row = 1,
      col = session.target_width,
      width = session.input_width,
      height = height,
      style = "minimal",
      focusable = false,
      zindex = 60,
    })
    vim.wo[win].winhighlight = "Normal:Pmenu,CursorLine:PmenuSel"
    vim.wo[win].cursorline = true
    dropdown = { buf = buf, win = win }
    session.dropdown = dropdown
  end
  dropdown.items = items
  dropdown.selected = math.min(dropdown.selected or 1, #items)
  vim.api.nvim_buf_set_lines(
    dropdown.buf,
    0,
    -1,
    false,
    vim.tbl_map(function(item)
      return " " .. item
    end, items)
  )
  vim.api.nvim_win_set_height(dropdown.win, height)
  vim.api.nvim_win_set_cursor(dropdown.win, { dropdown.selected, 0 })
end

-- 履歴の一覧で、選んでいる行を step 行動かす。端まで行ったら反対の端に戻る
local function select_in_dropdown(step)
  local dropdown = session.dropdown
  dropdown.selected = (dropdown.selected - 1 + step) % #dropdown.items + 1
  vim.api.nvim_win_set_cursor(dropdown.win, { dropdown.selected, 0 })
end

-- 入力欄の文字が変わったら検索し直す。空になったら、色を消してカーソルを元の場所に戻し、履歴の一覧を出す
local function on_input_changed()
  local pattern = vim.api.nvim_buf_get_lines(session.input_buf, 0, 1, false)[1] or ""
  if pattern == session.pattern then
    return
  end
  session.pattern = pattern
  session.has_error = false
  if pattern == "" then
    search_generation = search_generation + 1
    session.matches, session.current = {}, 0
    clear_highlights()
    vim.api.nvim_win_set_cursor(session.target_win, { session.origin.row + 1, session.origin.col })
    show_count("", "Comment")
    return show_dropdown()
  end
  hide_dropdown()
  local this_session = session
  search_async(session.target_buf, pattern, function(matches)
    if this_session == session then
      apply_search_result(pattern, matches)
    end
  end)
end

-- 履歴の一覧で選んでいる文字列を入力欄に入れて検索する
local function choose_from_dropdown()
  local pattern = session.dropdown.items[session.dropdown.selected]
  vim.api.nvim_buf_set_text(session.input_buf, 0, 0, 0, 0, { pattern })
  vim.api.nvim_win_set_cursor(session.input_win, { 1, #pattern })
  on_input_changed()
end

-- 履歴の一覧で選んでいる文字列を、履歴から消す
local function delete_from_dropdown()
  delete_history(session.dropdown.items[session.dropdown.selected])
  show_dropdown()
end

-- 入力欄を閉じる。検索した文字列を履歴に入れ、n / N で使えるようにする
-- clicked_outside が true のときは、クリックで移ったウィンドウとカーソルの場所をそのまま残す
function M.close(clicked_outside)
  local closing = session
  if not closing then
    return
  end
  if not clicked_outside then
    finish_pending_search()
  end
  session = nil
  search_generation = search_generation + 1
  for _, win in ipairs({ closing.input_win, closing.dropdown and closing.dropdown.win }) do
    if vim.api.nvim_win_is_valid(win) then
      vim.api.nvim_win_close(win, true)
    end
  end
  if not clicked_outside and vim.api.nvim_win_is_valid(closing.target_win) then
    vim.api.nvim_set_current_win(closing.target_win)
  end
  if (closing.pattern or "") == "" or closing.has_error then
    return
  end
  add_history(closing.pattern)
  -- / や * で普通に検索したかどうかを、検索のレジスタ（@/）が変わったかで見分けるために、今の値を覚えておく
  last = { pattern = closing.pattern, search_register = vim.fn.getreg("/") }
end

-- 入力欄の外をクリックして別のウィンドウに移ったときに、入力欄を閉じて、インサートモードも抜ける
local function close_after_click_outside()
  if not session then
    return
  end
  M.close(true)
  if not vim.api.nvim_get_mode().mode:find("^i") then
    return
  end
  -- インサートモードを抜けるとカーソルが 1 文字左にずれるので、抜けた後でクリックした場所に戻す
  local win = vim.api.nvim_get_current_win()
  local clicked_position = vim.api.nvim_win_get_cursor(win)
  vim.api.nvim_create_autocmd("InsertLeave", {
    once = true,
    callback = vim.schedule_wrap(function()
      if vim.api.nvim_win_is_valid(win) then
        vim.api.nvim_win_set_cursor(win, clicked_position)
      end
    end),
  })
  vim.cmd.stopinsert()
end

-- 入力欄の中で使うキーを設定する
local function set_input_keymaps(buf)
  local function map(lhs, callback)
    vim.keymap.set("i", lhs, callback, { buffer = buf, nowait = true })
  end
  local function close_from_insert_mode()
    -- インサートモードのまま元のウィンドウに戻ると、元のウィンドウでインサートモードを抜けることになり、カーソルが 1 文字左にずれる。
    -- なので、入力欄の中でインサートモードを抜けてから閉じる
    vim.cmd.stopinsert()
    vim.schedule(M.close)
  end

  -- Enter で次、Shift + Enter で前の一致に移る。入力欄が空で履歴の一覧が出ているときは、Enter で選んでいる履歴を入力欄に入れる
  map("<CR>", function()
    if session.dropdown then
      return choose_from_dropdown()
    end
    move_in_input(true)
  end)
  map("<S-CR>", function()
    move_in_input(false)
  end)
  -- ↓ / Ctrl + n と ↑ / Ctrl + p は、履歴の一覧が出ているときは履歴を選び、それ以外は次 / 前の一致に移る
  for _, key in ipairs({ { "<Down>", 1 }, { "<C-n>", 1 }, { "<Up>", -1 }, { "<C-p>", -1 } }) do
    local lhs, step = key[1], key[2]
    map(lhs, function()
      if session.dropdown then
        return select_in_dropdown(step)
      end
      move_in_input(step == 1)
    end)
  end
  -- 履歴の一覧で Ctrl + x を押すと、選んでいる履歴を消す
  map("<C-x>", function()
    if session.dropdown then
      delete_from_dropdown()
    end
  end)
  -- Esc か Ctrl + c で入力欄を閉じる。カーソルは今の一致の場所に残る
  map("<Esc>", close_from_insert_mode)
  map("<C-c>", close_from_insert_mode)
  -- Option + j / k で、入力欄の文字をそのままにして、ファイル検索・全体の文字列検索に切り替える。
  -- 逆向きの、picker からファイル内検索に切り替える Option + l は plugins/picker.lua で設定している
  local function switch_to_picker(source, word_option)
    return function()
      local pattern = session.pattern
      close_from_insert_mode()
      vim.schedule(function()
        LazyVim.pick(source, { [word_option] = pattern })()
      end)
    end
  end
  map("<A-j>", switch_to_picker("files", "pattern"))
  map("<A-k>", switch_to_picker("grep", "search"))
end

-- 今のウィンドウの右上に、1 行の入力欄を出す
local function open_input_window()
  local buf = vim.api.nvim_create_buf(false, true)
  vim.bo[buf].bufhidden = "wipe"
  -- 入力欄で、補完の候補（blink.cmp）や、括弧の自動入力（mini.pairs）が出ないようにする
  vim.b[buf].completion = false
  vim.b[buf].minipairs_disable = true

  local target_width = vim.api.nvim_win_get_width(session.target_win)
  local input_width = math.max(1, math.min(target_width - 2, math.max(30, math.floor(target_width * 0.4))))
  local win = vim.api.nvim_open_win(buf, true, {
    relative = "win",
    win = session.target_win,
    anchor = "NE",
    row = 0,
    col = target_width,
    width = input_width,
    height = 1,
    style = "minimal",
    zindex = 60,
  })
  vim.wo[win].winhighlight = "Normal:NormalFloat"
  -- 入力欄の左端に、虫めがねのアイコン（Nerd Font）を出す
  vim.api.nvim_buf_set_extmark(buf, input_ns, 0, 0, {
    virt_text = { { " \u{f002} ", "Special" } },
    virt_text_pos = "inline",
    right_gravity = false,
  })

  session.input_buf, session.input_win = buf, win
  session.target_width, session.input_width = target_width, input_width

  vim.api.nvim_create_autocmd({ "TextChanged", "TextChangedI" }, { buffer = buf, callback = on_input_changed })
  -- マウスなどで別のウィンドウに移ったら、入力欄を閉じる。WinLeave の中ではウィンドウを閉じられないので、後で閉じる
  vim.api.nvim_create_autocmd("WinLeave", { buffer = buf, callback = vim.schedule_wrap(close_after_click_outside) })
  set_input_keymaps(buf)
end

-- 入力欄を開いて、ファイル内検索を始める。initial_pattern を渡すと、その文字列を入力した状態で始める
function M.open(initial_pattern)
  if vim.fn.executable("rg") ~= 1 then
    return vim.notify("rg（ripgrep）が見つかりません", vim.log.levels.ERROR)
  end
  if session then
    vim.api.nvim_set_current_win(session.input_win)
    return vim.cmd.startinsert({ bang = true })
  end

  -- Ctrl + o で検索を始める前の場所に戻れるように、今の場所をジャンプリストに入れる
  vim.cmd("normal! m'")
  vim.cmd.nohlsearch()
  clear_highlights()
  local target_win = vim.api.nvim_get_current_win()
  local cursor = vim.api.nvim_win_get_cursor(target_win)
  session = {
    target_win = target_win,
    target_buf = vim.api.nvim_win_get_buf(target_win),
    origin = { row = cursor[1] - 1, col = cursor[2] },
    pattern = "",
    matches = {},
    current = 0,
  }
  open_input_window()
  if initial_pattern and initial_pattern ~= "" then
    vim.api.nvim_buf_set_text(session.input_buf, 0, 0, 0, 0, { initial_pattern })
    on_input_changed()
    return vim.cmd.startinsert({ bang = true })
  end
  show_dropdown()
  vim.cmd.startinsert()
end

-- 文字列が Perl の正規表現の中でそのままの文字として扱われるように、記号の前に \ を付ける
local function escape_for_regex(text)
  return (text:gsub("[\\^$.|?*+()%[%]{}]", "\\%0"))
end

-- ビジュアルモードで選んでいる文字列を入力した状態で、ファイル内検索を始める。複数の行を選んでいるときは、1 行目だけを使う
function M.open_with_selection()
  local mode = vim.fn.mode()
  local lines = vim.fn.getregion(vim.fn.getpos("v"), vim.fn.getpos("."), { type = mode })
  vim.cmd("normal! \27")
  -- 選んだ範囲の先頭にカーソルを置いてから始める。こうすると、最初に選ばれる一致が、今選んでいた文字列になる
  local selection_start = vim.api.nvim_buf_get_mark(0, "<")
  if mode == "V" then
    selection_start[2] = 0
  end
  vim.api.nvim_win_set_cursor(0, selection_start)
  M.open(escape_for_regex(lines[1] or ""))
end

-- 確定した検索で、カーソルの次（forward が false なら前）の一致に移る。n / N から呼ぶ
function M.goto_match(forward)
  local buf, win = vim.api.nvim_get_current_buf(), vim.api.nvim_get_current_win()
  local matches = search_sync(buf, last.pattern) or {}
  if #matches == 0 then
    clear_highlights()
    return vim.api.nvim_echo({ { "一致なし: " .. last.pattern, "WarningMsg" } }, false, {})
  end
  local cursor = vim.api.nvim_win_get_cursor(win)
  local index = find_match_index(matches, cursor[1] - 1, cursor[2], forward, false)
  vim.cmd("normal! m'")
  jump_to(win, matches[index])
  show_highlights(buf, matches, index)
  vim.api.nvim_echo({ { ("%s [%d/%d]"):format(last.pattern, index, #matches) } }, false, {})
end

-- 確定した検索があり、その後に / や * で普通に検索していなければ true を返す
local function is_active()
  return last ~= nil and vim.fn.getreg("/") == last.search_register
end

-- 上書きする前のキーの設定どおりに動くキーを返す
local function keys_of_original_mapping(mapping, lhs)
  if vim.tbl_isempty(mapping) then
    return lhs
  end
  if mapping.callback then
    local keys = mapping.callback()
    return mapping.expr == 1 and keys or ""
  end
  if mapping.expr == 1 then
    return vim.api.nvim_eval(mapping.rhs)
  end
  return mapping.rhs
end

-- n / N と Esc を、この検索に合わせて動くように上書きする。
-- 元の設定（LazyVim の n / N と Esc）を残したまま足すので、LazyVim のキー設定を読み込んだ後に呼ぶ
function M.setup()
  -- n / N は、確定した検索があればその次 / 前の一致に移り、なければ元の動きをする
  for _, key in ipairs({ { "n", true }, { "N", false } }) do
    local lhs, forward = key[1], key[2]
    local original = vim.fn.maparg(lhs, "n", false, true)
    vim.keymap.set("n", lhs, function()
      if is_active() then
        return ("<Cmd>lua require('buffer_search').goto_match(%s)<CR>"):format(forward)
      end
      return keys_of_original_mapping(original, lhs)
    end, { expr = true, desc = original.desc })
  end

  -- ノーマルモードの Esc で、一致した場所の色も消す。n / N を押すとまた色が付く
  local original_esc = vim.fn.maparg("<Esc>", "n", false, true)
  vim.keymap.set("n", "<Esc>", function()
    clear_highlights()
    return keys_of_original_mapping(original_esc, "<Esc>")
  end, { expr = true, desc = original_esc.desc })

  -- / や ? で普通に検索したら、この検索の色を消して、n / N を元の動きに戻す
  vim.api.nvim_create_autocmd("CmdlineLeave", {
    pattern = { "/", "?" },
    callback = function()
      if not vim.v.event.abort then
        last = nil
        clear_highlights()
      end
    end,
  })
end

return M
