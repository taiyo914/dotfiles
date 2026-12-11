-- picker で今検索している内容を、ターミナルに貼ればそのまま同じ検索ができる rg / fd のコマンドにする。
-- snacks が rg / fd を呼ぶときの引数のうち、検索結果に関わるものだけを並べる。表示の形を決める引数（--color など）は省く

local M = {}

-- 記号を含む引数だけを '' で囲み、シェルでそのままの文字として扱われるようにする。~/ で始まるパスは ~ を囲まずに残し、シェルにホームに直させる
local function shell_arg(arg)
  if arg:match("^[%w%-_./=:,@+]+$") then
    return arg
  end
  if arg:sub(1, 2) == "~/" then
    return "~/" .. shell_arg(arg:sub(3))
  end
  return vim.fn.shellescape(arg)
end

-- picker が検索する場所を、コピーする一覧と同じく今のディレクトリから見たパスで返す。今のディレクトリを検索するなら空にする
---@param opts snacks.picker.Config
local function search_paths(opts)
  local paths = vim.deepcopy(opts.dirs or {})
  if opts.buffers then
    for _, buf in ipairs(vim.api.nvim_list_bufs()) do
      local name = vim.api.nvim_buf_get_name(buf)
      if name ~= "" and vim.bo[buf].buflisted and vim.uv.fs_stat(name) then
        paths[#paths + 1] = name
      end
    end
  end
  local cwd = opts.cwd and vim.fs.normalize(opts.cwd)
  if #paths == 0 and cwd and cwd ~= vim.fs.normalize(vim.uv.cwd()) then
    paths = { cwd }
  end
  return vim.tbl_map(function(path)
    return vim.fn.fnamemodify(path, ":~:.")
  end, paths)
end

-- rg の大文字・小文字の扱いを決めるオプションと、それを 1 文字で書いたときの文字
local CASE_FLAG_LETTERS = {
  ["-S"] = "S",
  ["--smart-case"] = "S",
  ["-s"] = "s",
  ["--case-sensitive"] = "s",
  ["-i"] = "i",
  ["--ignore-case"] = "i",
}

-- -P と大文字・小文字の扱いのオプションを、-PS や -Pi のように 1 つにまとめる。大文字・小文字のオプションは rg と同じく最後に書いたものを使う
---@param extra_args string[]
local function combine_short_flags(extra_args)
  local uses_pcre2, case_letter, other_args = false, "S", {}
  for _, arg in ipairs(extra_args) do
    if arg == "-P" or arg == "--pcre2" then
      uses_pcre2 = true
    elseif CASE_FLAG_LETTERS[arg] then
      case_letter = CASE_FLAG_LETTERS[arg]
    else
      other_args[#other_args + 1] = arg
    end
  end
  return "-" .. (uses_pcre2 and "P" or "") .. case_letter, other_args
end

-- 文字列検索（grep）の picker を rg のコマンドにする
---@param opts snacks.picker.grep.Config
---@param filter snacks.picker.Filter
local function rg_args(opts, filter)
  local pattern, args_after_dashes = Snacks.picker.util.parse(filter.search)
  local short_flags, extra_args = combine_short_flags(vim.list_extend(vim.deepcopy(opts.args or {}), args_after_dashes))
  local args = { "rg", short_flags }
  for _, exclude in ipairs(opts.exclude or {}) do
    vim.list_extend(args, { "-g", "!" .. exclude })
  end
  if opts.hidden then
    vim.list_extend(args, { "--hidden", "-g", "!.git" })
  end
  if opts.ignored then
    args[#args + 1] = "--no-ignore"
  end
  if opts.follow then
    args[#args + 1] = "-L"
  end
  for _, file_type in ipairs(type(opts.ft) == "table" and opts.ft or { opts.ft }) do
    vim.list_extend(args, { "-t", file_type })
  end
  if opts.regex == false then
    args[#args + 1] = "--fixed-strings"
  end
  for _, glob in ipairs(type(opts.glob) == "table" and opts.glob or { opts.glob }) do
    vim.list_extend(args, { "-g", glob })
  end
  vim.list_extend(args, extra_args)
  -- fzf に渡すときも行番号が出るようにする。ターミナルに直接出すときは rg が最初から付ける
  if filter.pattern ~= "" then
    args[#args + 1] = "--line-number"
  end
  vim.list_extend(args, { "--", pattern })
  return vim.list_extend(args, search_paths(opts))
end

-- ファイル検索（files）の picker を fd のコマンドにする
---@param opts snacks.picker.files.Config
---@param filter snacks.picker.Filter
local function fd_args(opts, filter)
  local pattern, args_after_dashes = Snacks.picker.util.parse(filter.search)
  local args = { "fd", "--type", "f", "--type", "l" }
  for _, exclude in ipairs(opts.exclude or {}) do
    vim.list_extend(args, { "-E", exclude })
  end
  for _, extension in ipairs(type(opts.ft) == "table" and opts.ft or { opts.ft }) do
    vim.list_extend(args, { "-e", extension })
  end
  if opts.hidden then
    vim.list_extend(args, { "--hidden", "-E", ".git" })
  end
  if opts.ignored then
    args[#args + 1] = "--no-ignore"
  end
  if opts.follow then
    args[#args + 1] = "-L"
  end
  vim.list_extend(args, opts.args or {})
  vim.list_extend(args, args_after_dashes)
  local paths = search_paths(opts)
  -- fd は検索する場所の前に名前のパターンを置く決まりなので、パターンがないときは全部に当たる . を置く
  if pattern ~= "" or #paths > 0 then
    args[#args + 1] = pattern ~= "" and pattern or "."
  end
  return vim.list_extend(args, paths)
end

-- picker-history.lua が grep・grep_file・files の finder を関数に置き換えているので、finder の名前が文字でなければ picker の名前で見分ける
local FINDER_OF_SOURCE = { grep = "grep", grep_file = "grep", files = "files" }

-- picker で今検索している内容を、rg / fd のコマンドの 1 行にする。rg / fd で検索しない picker や、何も検索していない（一覧に履歴が出ている）ときは nil を返す
---@param picker snacks.Picker
function M.from_picker(picker)
  local filter = picker.input.filter
  if vim.trim(filter.search) == "" and vim.trim(filter.pattern) == "" then
    return nil
  end
  local finder = type(picker.opts.finder) == "string" and picker.opts.finder or FINDER_OF_SOURCE[picker.opts.source]
  local args
  if finder == "grep" then
    args = rg_args(picker.opts, filter)
  elseif finder == "files" then
    args = fd_args(picker.opts, filter)
  else
    return nil
  end
  local command = table.concat(vim.tbl_map(shell_arg, args), " ")
  -- 検索欄の文字で一覧をさらに絞り込んでいるときは、snacks と同じ書き方で絞り込める fzf に渡す
  if filter.pattern ~= "" then
    command = ("%s | fzf --filter %s"):format(command, shell_arg(filter.pattern))
  end
  return command
end

return M
