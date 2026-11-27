-- グローバル検索（<leader>k）で Option + 1〜4 を押すと、よく除外するファイルを除外したり、除外をやめたりする。
-- 除外の指定は、検索欄の「--」の後ろに rg のオプション（-g !…）として書く。検索欄に見えるので、何で検索したかが履歴にも残る。
-- 枠の上に 4 つのボタンを並べ、検索欄にそのオプションがあるものを明るい色、ないものを暗い色にする。
-- ボタンの on/off は覚えておかずに、毎回検索欄の文字から決める。手でオプションを書き換えても、ボタンの表示とずれないようにするため

-- Option + 数字で切り替える除外の一覧。label はボタンに出す名前、glob は rg の -g に渡すパターン
local EXCLUDES = {
  { key = "<a-1>", label = "1:spec", glob = "*_spec.rb" },
  { key = "<a-2>", label = "2:md", glob = "*.md" },
  { key = "<a-3>", label = "3:gen", glob = "auto-generated/" },
  { key = "<a-4>", label = "4:sorbet", glob = "sorbet/" },
}

-- 検索欄の文字を、検索する言葉と rg のオプションに分ける。snacks が rg にオプションを渡すときと同じ分け方を使う
---@return string search_word, string[] args
local function split_input(line)
  -- 前に空白を足すのは、検索する言葉が空の「-- -g !…」も、「--」の後ろをオプションとして読ませるため
  local search_word, args = Snacks.picker.util.parse(" " .. line)
  return vim.trim(search_word), args
end

-- args の中で glob を除外しているオプションの位置と、そのオプションが使っている要素の数を返す
---@param args string[]
---@return integer? index, integer? count
local function find_exclude(args, glob)
  local value = "!" .. glob
  for i, arg in ipairs(args) do
    if (arg == "-g" or arg == "--glob") and args[i + 1] == value then
      return i, 2
    end
    if arg == "-g" .. value or arg == "-g=" .. value or arg == "--glob=" .. value then
      return i, 1
    end
  end
end

-- 検索欄に glob を除外するオプションがあれば消し、なければ足す。カーソルの位置はそのままにする
---@param picker snacks.Picker
local function toggle_exclude(picker, glob)
  if not picker.opts.live then
    return
  end
  local input_win = picker.input.win.win
  local cursor_col = vim.api.nvim_win_get_cursor(input_win)[2]
  local search_word, args = split_input(picker.input:get())
  local index, count = find_exclude(args, glob)
  if index then
    for _ = 1, count do
      table.remove(args, index)
    end
  else
    vim.list_extend(args, { "-g", "!" .. glob })
  end
  local line = #args > 0 and (search_word .. " -- " .. table.concat(args, " ")) or search_word
  picker.input:set(nil, line)
  vim.api.nvim_win_set_cursor(input_win, { 1, math.min(cursor_col, #line) })
  picker:find({ refresh = false })
end

-- 枠の上のタイトルの後ろに、除外のボタンを並べる
---@param picker snacks.Picker
local function show_exclude_buttons(picker)
  if not picker.opts.live then
    return
  end
  local root = picker.layout.root
  local title = root.opts.title
  local chunks = type(title) == "table" and vim.deepcopy(title) or (title ~= "" and { { title, "FloatTitle" } } or {})
  local _, args = split_input(picker.input:get())
  for _, exclude in ipairs(EXCLUDES) do
    local hl = find_exclude(args, exclude.glob) and "SnacksPickerToggle" or "SnacksPickerDimmed"
    chunks[#chunks + 1] = { " " .. exclude.label .. " ", hl }
    chunks[#chunks + 1] = { " ", "FloatTitle" }
  end
  root:set_title(chunks)
end

-- タイトルが描き直されるたびと、検索欄の文字が変わるたびに、ボタンを並べ直す
---@param picker snacks.Picker
local function watch_exclude_buttons(picker)
  -- snacks はタイトルを描き直すときに、設定のひな形から作り直してボタンを消してしまうので、描き直す処理の後ろにボタンを足す
  local update_titles = picker.update_titles
  picker.update_titles = function(self)
    update_titles(self)
    show_exclude_buttons(self)
  end
  picker.input.win:on({ "TextChanged", "TextChangedI" }, function()
    picker:update_titles()
  end, { buf = true })
  picker:update_titles()
end

-- 除外ごとの action と、それを Option + 数字で呼ぶキーの設定を作る
local actions, input_keys, list_keys = {}, {}, {}
for i, exclude in ipairs(EXCLUDES) do
  local name = "toggle_exclude_" .. i
  actions[name] = function(picker)
    toggle_exclude(picker, exclude.glob)
  end
  input_keys[exclude.key] = { name, mode = { "n", "i" } }
  list_keys[exclude.key] = name
end

return {
  {
    "folke/snacks.nvim",
    opts = {
      picker = {
        sources = {
          grep = {
            actions = actions,
            on_show = watch_exclude_buttons,
            win = {
              input = { keys = input_keys },
              list = { keys = list_keys },
            },
          },
        },
      },
    },
  },
}
