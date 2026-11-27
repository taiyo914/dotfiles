-- グローバル検索（<leader>k と <leader>sg）、ファイル検索（<leader>j）、ファイル内検索（<leader>l）の入力欄が空のときに、過去に検索した文字列を候補に出す。
-- 履歴は snacks.nvim が内部で持っているデータ（picker.history）から読む。
-- 履歴の上で Ctrl + x を押すと、その履歴を消す。

---@param picker snacks.Picker
local function record_cwd_in_history(picker)
  local history = picker.history
  if history.records_cwd then
    return
  end
  history.records_cwd = true
  local record = history.record
  history.record = function(self, value)
    value.cwd = picker:cwd()
    return record(self, value)
  end
end

-- 過去に検索した文字列を、新しい順・重複なしの候補リストにして返す
---@param picker snacks.Picker
---@param main_field "search"|"pattern"
local function history_items(picker, main_field)
  local data = picker.history.kv.data
  local cwd = picker:cwd()
  local items, seen = {}, {}
  -- data は古い順に並んでいるので、後ろから読む
  for i = #data, 1, -1 do
    local hist = data[i]
    if type(hist) == "table" and hist.cwd == cwd and (hist[main_field] or "") ~= "" then
      local key = (hist.search or "") .. "\0" .. (hist.pattern or "")
      if not seen[key] then
        seen[key] = true
        items[#items + 1] = {
          text = hist[main_field],
          history = true,
          -- search / pattern という名前は snacks.nvim が別の用途で使うので、hist_ を付ける
          hist_search = hist.search or "",
          hist_pattern = hist.pattern or "",
          -- ファイル検索の履歴は live が nil で保存されるので、true のときだけ live にする
          hist_live = hist.live == true,
        }
      end
    end
  end
  return items
end

-- 履歴の候補を表示する。履歴でない候補は format_item（省略したらファイルパス付きの表示）で表示する
---@param main_field "search"|"pattern"
---@param format_item? snacks.picker.format
local function format_history(main_field, format_item)
  return function(item, picker)
    if not item.history then
      return (format_item or Snacks.picker.format.file)(item, picker)
    end
    local sub_text = main_field == "search" and item.hist_pattern or item.hist_search
    -- \u{f1da} は Nerd Font の「履歴」アイコン
    local ret = { { "\u{f1da} ", "SnacksPickerDimmed" }, { item.text } }
    if sub_text ~= "" then
      ret[#ret + 1] = { "  > " .. sub_text, "SnacksPickerDimmed" }
    end
    return ret
  end
end

-- 履歴を選んだときは、ファイルを開く代わりに、その文字列を入力欄に入れて検索し直す
local function confirm_history(picker, item, action)
  if not (item and item.history) then
    return Snacks.picker.actions.jump(picker, item, action)
  end
  picker.opts.live = item.hist_live
  picker.input:set(item.hist_pattern, item.hist_search)
  picker:find()
end

-- 履歴ファイルを読み直して is_target に当てはまる記録を消し、すぐに書き込む。
-- 終了時の保存を待つと、別の Neovim が先に終了したときに、削除前の履歴で上書きされてしまうため。
---@param kv snacks.picker.KeyValue
local function delete_from_history_file(kv, is_target)
  local stat = vim.uv.fs_stat(kv.path)
  local fd = stat and io.open(kv.path, "rb")
  if not fd then
    return
  end
  local content = fd:read("*a")
  fd:close()
  local ok, data = pcall(require("string.buffer").decode, content)
  if not ok or type(data) ~= "table" then
    return
  end
  for key, hist in pairs(data) do
    if is_target(hist) then
      data[key] = nil
    end
  end
  fd = io.open(kv.path, "wb")
  if not fd then
    return
  end
  fd:write(require("string.buffer").encode(data))
  fd:close()
  -- snacks は「読み込んだ時刻より後にファイルが書き換えられていたら、終了時に保存しない」。
  -- 自分の書き込みで終了時の保存が止まらないように、読み込んだ時刻を今に更新する。
  -- 別の Neovim がすでに書き換えていた場合は、その内容を上書きしないように更新しない。
  if stat.mtime.sec <= kv.loaded_time then
    kv.loaded_time = os.time()
  end
end

-- カーソルがある履歴と同じ文字列の記録を、このプロジェクトの履歴からすべて消す
---@param picker snacks.Picker
local function delete_history(picker)
  local item = picker:current()
  if not (item and item.history) then
    return
  end
  local cwd = picker:cwd()
  local function is_target(hist)
    return type(hist) == "table"
      and hist.cwd == cwd
      and (hist.search or "") == item.hist_search
      and (hist.pattern or "") == item.hist_pattern
  end

  local history = picker.history
  local data = history.kv.data
  for i = #data, 1, -1 do
    if is_target(data[i]) then
      table.remove(data, i)
    end
  end
  -- 消した分だけ件数が減るので、次の履歴を書き込む位置を一覧の末尾の次に合わせ直す
  history.idx = #data + 1
  history.cursor = history.idx

  delete_from_history_file(history.kv, is_target)
  picker:find({ refresh = true })
end

-- 履歴を消すキー（Ctrl + x）の設定。grep とファイル検索で共通にする
local delete_history_win = {
  input = { keys = { ["<c-x>"] = { "delete_history", mode = { "n", "i" } } } },
  list = { keys = { ["<c-x>"] = "delete_history" } },
}

-- プレビュー欄の各行の左に入れる余白
local PAD = " "

-- プレビュー欄の行番号の設定（number）の元の値。最初にプレビューを表示したときに覚える
local default_number ---@type boolean?

-- 履歴の候補なら preview_history で、履歴でない候補なら preview_item（省略したらファイルの中身）でプレビューする
local function history_preview(preview_history, preview_item)
  ---@param ctx snacks.picker.preview.ctx
  return function(ctx)
    -- 履歴のプレビューでは、行番号の列を出さない。
    -- number を false にしても、statuscolumn（LazyVim が行番号や印を描く列）が幅を確保したまま
    -- 残るので、statuscolumn も空にする。
    -- snacks.nvim は画面を描き直すときに win.opts.wo の値をプレビュー欄に設定し直すので、
    -- ウィンドウの設定だけでなく win.opts.wo も書き換える。
    local wo = ctx.preview.win.opts.wo
    if default_number == nil then
      default_number = wo.number ~= false
    end
    if ctx.item.history then
      wo.number, wo.statuscolumn = false, ""
    else
      wo.number, wo.statuscolumn = default_number, vim.go.statuscolumn
    end
    ctx.preview:wo({ number = wo.number, statuscolumn = wo.statuscolumn })
    if ctx.item.history then
      ctx.preview:reset()
      ctx.preview:set_title(ctx.item.text)
      return preview_history(ctx)
    end
    return (preview_item or Snacks.picker.preview.file)(ctx)
  end
end

-- result.lines をプレビュー欄に表示して、result.marks の位置に色を付ける
---@param ctx snacks.picker.preview.ctx
local function show_preview(ctx, result)
  -- 検索の結果が返ってくる前に、別の履歴にカーソルが移っていたら表示しない
  local item, picker = ctx.item, ctx.picker
  local current = picker:current({ resolve = false })
  if
    picker.closed
    or not (current and current.hist_search == item.hist_search and current.hist_pattern == item.hist_pattern)
  then
    return
  end
  -- 行番号の列を消して、左の余白をなくす
  ctx.preview:minimal()
  ctx.preview:set_lines(result.lines)
  local buf = ctx.preview.win.buf
  if not buf then
    return
  end
  for _, mark in ipairs(result.marks) do
    vim.api.nvim_buf_set_extmark(buf, ctx.preview:ns(), mark.row, mark.col, {
      end_col = mark.end_col,
      hl_group = mark.hl,
      priority = mark.priority,
    })
  end
end

local function searching_result()
  return { lines = { PAD .. "Searching..." }, marks = {} }
end

local function result_with_header(header)
  local text = PAD .. header
  return {
    lines = { text, "" },
    marks = { { row = 0, col = 0, end_col = #text, hl = "SnacksPickerDimmed" } },
  }
end

-- 1 ファイルにつき「アイコン フォルダ/ファイル名  suffix」の 1 行を作る
local function add_file_line(result, path, suffix, match_positions)
  local row = #result.lines
  local text = PAD
  local function add(str, hl)
    result.marks[#result.marks + 1] = { row = row, col = #text, end_col = #text + #str, hl = hl }
    text = text .. str
  end
  local icon, icon_hl = Snacks.util.icon(path, "file")
  local dir, name = path:match("^(.*/)([^/]*)$")
  add(icon .. " ", icon_hl)
  local path_col = #text
  add(dir or "", "SnacksPickerDir")
  add(name or path, "SnacksPickerFile")
  if suffix then
    add("  " .. suffix, "SnacksPickerDimmed")
  end
  for _, pos in ipairs(match_positions or {}) do
    result.marks[#result.marks + 1] = {
      row = row,
      col = path_col + pos - 1,
      end_col = path_col + pos,
      hl = "SnacksPickerMatch",
      priority = 200,
    }
  end
  result.lines[#result.lines + 1] = text
end

-- 履歴の文字列でグローバル検索したときにヒットするファイルの一覧を、プレビュー欄に表示する
---@param ctx snacks.picker.preview.ctx
local function preview_grep_files(ctx)
  local item = ctx.item
  local picker = ctx.picker

  -- 同じ履歴を 2 回目に表示するときは、前回の結果を使う
  if item.hist_files then
    return show_preview(ctx, item.hist_files)
  end
  show_preview(ctx, searching_result())

  local pattern, pargs = Snacks.picker.util.parse(item.hist_search)
  local cmd = { "rg", "--count-matches", "--with-filename", "--color=never", "--smart-case", "--glob=!.git" }
  local opts = picker.opts --[[@as snacks.picker.grep.Config]]
  cmd[#cmd + 1] = opts.hidden and "--hidden" or "--no-hidden"
  if opts.ignored then
    cmd[#cmd + 1] = "--no-ignore"
  end
  if opts.regex == false then
    cmd[#cmd + 1] = "--fixed-strings"
  end
  vim.list_extend(cmd, pargs)
  -- 検索する場所を "." と明示する（省略すると rg が標準入力を読もうとして止まることがある）
  vim.list_extend(cmd, { "--", pattern, "." })

  vim.system(
    cmd,
    { cwd = picker:cwd(), text = true },
    vim.schedule_wrap(function(res)
      -- rg は「./ファイルのパス:ヒット件数」を 1 行ずつ出力する
      local files, total = {}, 0
      for line in (res.stdout or ""):gmatch("[^\n]+") do
        local path, count = line:match("^%./(.*):(%d+)$")
        if path then
          files[#files + 1] = { path = path, count = tonumber(count) }
          total = total + tonumber(count)
        end
      end
      table.sort(files, function(a, b)
        return a.path < b.path
      end)
      local result = result_with_header(("%d files, %d matches"):format(#files, total))
      for _, file in ipairs(files) do
        add_file_line(result, file.path, tostring(file.count))
      end
      item.hist_files = result
      show_preview(ctx, result)
    end)
  )
end

local MAX_PREVIEW_FILES = 300

---@param picker snacks.Picker
local function with_all_files(picker, callback)
  local opts = picker.opts --[[@as snacks.picker.files.Config]]
  local cwd = picker:cwd()
  local cache_key = table.concat({ cwd, tostring(opts.hidden), tostring(opts.ignored), tostring(opts.follow) }, "\0")
  local cache = picker.history_all_files
  if cache and cache.key == cache_key then
    if cache.files then
      return callback(cache.files)
    end
    cache.callbacks[#cache.callbacks + 1] = callback
    return
  end

  cache = { key = cache_key, callbacks = { callback } }
  picker.history_all_files = cache
  local cmd, args = require("snacks.picker.source.files").get_cmd(opts.cmd)
  if not cmd or not args then
    cache.files = {}
    return callback(cache.files)
  end
  if opts.hidden then
    args[#args + 1] = "--hidden"
  end
  if opts.ignored then
    args[#args + 1] = "--no-ignore"
  end
  if opts.follow then
    args[#args + 1] = "-L"
  end
  vim.list_extend(args, opts.args or {})

  vim.system(
    { cmd, unpack(args) },
    { cwd = cwd, text = true },
    vim.schedule_wrap(function(res)
      local files = {}
      for line in (res.stdout or ""):gmatch("[^\n]+") do
        files[#files + 1] = line:gsub("^%./", "")
      end
      cache.files = files
      for _, cb in ipairs(cache.callbacks) do
        cb(files)
      end
      cache.callbacks = {}
    end)
  )
end

---@param ctx snacks.picker.preview.ctx
local function preview_matching_files(ctx)
  local item = ctx.item
  local picker = ctx.picker

  if item.hist_files then
    return show_preview(ctx, item.hist_files)
  end
  show_preview(ctx, searching_result())

  with_all_files(picker, function(all_files)
    local matcher = require("snacks.picker.core.matcher").new(picker.opts.matcher)
    matcher:init(item.hist_pattern)
    local found = {}
    for i, path in ipairs(all_files) do
      local file = { text = path, file = path, idx = i }
      file.score = matcher:match(file)
      if file.score > 0 then
        found[#found + 1] = file
      end
    end
    table.sort(found, function(a, b)
      if a.score ~= b.score then
        return a.score > b.score
      end
      if #a.text ~= #b.text then
        return #a.text < #b.text
      end
      return a.idx < b.idx
    end)

    local result = result_with_header(("%d files"):format(#found))
    for i = 1, math.min(#found, MAX_PREVIEW_FILES) do
      add_file_line(result, found[i].text, nil, matcher:positions(found[i]).text)
    end
    item.hist_files = result
    show_preview(ctx, result)
  end)
end

-- 「行番号  行の内容」の 1 行を作り、ヒットした部分に色を付ける。data は rg --json の match の data
local function add_matched_line(result, data, line_number_width)
  local row = #result.lines
  local number = PAD
    .. Snacks.picker.util.align(tostring(data.line_number), line_number_width, { align = "right" })
    .. "  "
  local text = (data.lines.text or ""):gsub("\r?\n$", "")
  result.marks[#result.marks + 1] = { row = row, col = 0, end_col = #number, hl = "LineNr" }
  for _, submatch in ipairs(data.submatches) do
    result.marks[#result.marks + 1] = {
      row = row,
      col = #number + submatch.start,
      end_col = #number + submatch["end"],
      hl = "SnacksPickerMatch",
      priority = 200,
    }
  end
  result.lines[#result.lines + 1] = number .. text
end

-- 履歴の文字列で今のファイルを検索したときにヒットする行の一覧を、プレビュー欄に表示する
---@param ctx snacks.picker.preview.ctx
local function preview_file_lines(ctx)
  local item = ctx.item
  local opts = ctx.picker.opts --[[@as snacks.picker.grep.Config]]
  require("code_scope").hide_preview_context()

  if item.hist_lines then
    return show_preview(ctx, item.hist_lines)
  end
  show_preview(ctx, searching_result())

  local pattern, pargs = Snacks.picker.util.parse(item.hist_search)
  local cmd = { "rg", "--json", "--smart-case" }
  if opts.regex == false then
    cmd[#cmd + 1] = "--fixed-strings"
  end
  vim.list_extend(cmd, opts.args or {})
  vim.list_extend(cmd, pargs)
  vim.list_extend(cmd, { "--", pattern, opts.dirs[1] })

  vim.system(
    cmd,
    { text = true },
    vim.schedule_wrap(function(res)
      local matched_lines, match_count = {}, 0
      for line in (res.stdout or ""):gmatch("[^\n]+") do
        if vim.startswith(line, '{"type":"match"') then
          local data = vim.json.decode(line).data
          matched_lines[#matched_lines + 1] = data
          match_count = match_count + #data.submatches
        end
      end
      local result = result_with_header(("%d lines, %d matches"):format(#matched_lines, match_count))
      for _, data in ipairs(matched_lines) do
        add_matched_line(result, data, opts.line_number_width or 1)
      end
      item.hist_lines = result
      show_preview(ctx, result)
    end)
  )
end

-- その行を囲むクラスや関数の名前を、外側から順に返す。同じ行は何度も表示するので、一度調べた結果を picker に覚えておく
---@param picker snacks.Picker
local function scope_names_of(picker, item)
  picker.code_scope_names = picker.code_scope_names or {}
  local row = item.pos[1] - 1
  if not picker.code_scope_names[row] then
    picker.code_scope_names[row] = require("code_scope").scope_names(item.buf, row, item.pos[2])
  end
  return picker.code_scope_names[row]
end

-- 一覧の全部の行が、外側から何個目までのクラスや関数を同じにしているかを返す。一覧の中身が変わったときだけ数え直す
---@param picker snacks.Picker
local function common_scope_depth(picker)
  local cache = picker.code_scope_common
  if cache and cache.items == picker.list.items and cache.count == picker.list:count() then
    return cache.depth
  end
  local first_names, depth = nil, 0
  for item in picker:iter() do
    if item.buf and item.pos then
      local names = scope_names_of(picker, item)
      if not first_names then
        first_names, depth = names, #names
      end
      depth = math.min(depth, #names)
      for i = 1, depth do
        if names[i] ~= first_names[i] then
          depth = i - 1
          break
        end
      end
      if depth == 0 then
        break
      end
    end
  end
  picker.code_scope_common = { items = picker.list.items, count = picker.list:count(), depth = depth }
  return depth
end

-- その行を囲むクラスや関数の名前を「Foo › bar」の形で返す。一覧の全部の行が同じクラスや関数の中にあるときは、その共通の部分を省く
---@param picker snacks.Picker
local function scope_label(picker, item)
  local names = scope_names_of(picker, item)
  return table.concat(names, " › ", common_scope_depth(picker) + 1, #names)
end

-- 今のファイルの中を検索した結果を、ファイルパスを付けずに「行番号  囲むクラスや関数  行の内容」で表示する
---@type snacks.picker.format
local function format_line_without_file(item, picker)
  local line_number =
    Snacks.picker.util.align(tostring(item.pos[1]), picker.opts.line_number_width or 1, { align = "right" })
  local ret = { { line_number, "LineNr" }, { "  " } } ---@type snacks.picker.Highlight[]
  local scope = item.buf and scope_label(picker, item) or ""
  if scope ~= "" then
    ret[#ret + 1] = { scope, "SnacksPickerDir" }
    ret[#ret + 1] = { "  " }
  end
  if item.line then
    -- 行頭の字下げを消して、囲むクラスや関数の名前のすぐ後ろに行の内容を出す。ヒットした位置も、消した分だけ前にずらす
    local indent = #item.line:match("^%s*")
    local positions = {}
    for _, position in ipairs(item.positions or {}) do
      if position > indent then
        positions[#positions + 1] = position - indent
      end
    end
    Snacks.picker.highlight.matches(ret, positions, Snacks.picker.highlight.offset(ret))
    Snacks.picker.highlight.format(item, item.line:sub(indent + 1), ret)
  end
  return ret
end

-- ファイル内検索のプレビュー。ファイルを表示した後に、treesitter-context と同じように、上に外側のクラスや関数の先頭の行を出す。
-- snacks.nvim がプレビュー欄のカーソルを一致した行に動かし終わってから調べるので、後で実行する
---@param ctx snacks.picker.preview.ctx
local function preview_file_with_context(ctx)
  local result = Snacks.picker.preview.file(ctx)
  local preview_win = ctx.preview.win.win
  vim.schedule(function()
    local current = ctx.picker:current({ resolve = false })
    if current and not current.history then
      require("code_scope").show_preview_context(preview_win)
    else
      require("code_scope").hide_preview_context()
    end
  end)
  return result
end

-- 検索する言葉が空（入力が空か、「-- -g !…」のような rg のオプションだけ）なら履歴を返し、それ以外は通常の grep を実行する
local function grep_or_history(opts, ctx)
  record_cwd_in_history(ctx.picker)
  -- 前に空白を足すのは、「-- 」で始まる入力も「--」の後ろをオプションとして読ませるため
  local search_word = Snacks.picker.util.parse(" " .. ctx.filter.search)
  if vim.trim(search_word) == "" then
    return history_items(ctx.picker, "search")
  end
  return require("snacks.picker.source.grep").grep(opts, ctx)
end

return {
  {
    "folke/snacks.nvim",
    opts = {
      picker = {
        actions = {
          delete_history = delete_history,
        },
        sources = {
          grep = {
            finder = grep_or_history,
            format = format_history("search"),
            preview = history_preview(preview_grep_files),
            confirm = confirm_history,
            win = delete_history_win,
          },
          -- ファイル内検索では、一覧にファイルパスの代わりに囲むクラスや関数を出し、履歴のプレビューにはヒットする行の一覧を出す
          grep_file = {
            finder = grep_or_history,
            format = format_history("search", format_line_without_file),
            preview = history_preview(preview_file_lines, preview_file_with_context),
            confirm = confirm_history,
            win = delete_history_win,
          },
          files = {
            finder = function(opts, ctx)
              record_cwd_in_history(ctx.picker)
              if ctx.filter.pattern == "" and ctx.filter.search == "" then
                local items = history_items(ctx.picker, "pattern")
                if #items > 0 then
                  return items
                end
              end
              return require("snacks.picker.source.files").files(opts, ctx)
            end,
            filter = {
              transform = function(picker, filter)
                local input_empty = filter.pattern == "" and filter.search == ""
                if picker.history_input_empty ~= input_empty then
                  picker.history_input_empty = input_empty
                  return true
                end
              end,
            },
            format = format_history("pattern"),
            preview = history_preview(preview_matching_files),
            confirm = confirm_history,
            win = delete_history_win,
          },
        },
      },
    },
  },
}
