-- 差分の比べる相手を、main から枝分かれしたコミットと直前のコミットで切り替える
-- 行の左の差分の印（gitsigns）と、ファイルツリーの git の印（snacks.nvim）の両方に効く
local M = {}

-- main から枝分かれしたコミット。直前のコミットと比べているときは nil
M.fork_point = nil
-- main から枝分かれした後にコミットされた変更。ファイルツリーに印を付けるのに使う
local committed_changes = {}

-- cwd で git コマンドを実行して、成功したら出力を、失敗したら nil とエラーの内容を返す
local function run_git(cwd, args)
  local result = vim.system(vim.list_extend({ "git" }, args), { cwd = cwd, text = true }):wait()
  if result.code ~= 0 then
    return nil, result.stderr
  end
  return vim.trim(result.stdout)
end

-- origin のデフォルトブランチ（main など）から枝分かれしたコミットを探す
-- main の最新ではなく枝分かれしたコミットと比べるのは、ブランチを作った後に main に入った変更まで差分に出ないようにするため
local function find_fork_point(cwd)
  return run_git(cwd, { "merge-base", "HEAD", "origin" })
end

-- 枝分かれしたコミットから HEAD までにコミットされた変更を、ファイルツリーが読む git status と同じ形で集める
-- 「stage していない変更」の形にするのは、stage した変更の形にすると、どのファイルも ● の印になってしまうため
local function list_committed_changes(cwd, fork_point)
  local root = Snacks.git.get_root(cwd)
  local output = run_git(cwd, { "diff", "--name-status", "--no-renames", "-z", fork_point, "HEAD" })
  if not root or not output then
    return {}
  end
  local fields = vim.split(output, "\0", { trimempty = true })
  local changes = {}
  for i = 1, #fields - 1, 2 do
    changes[#changes + 1] = { status = " " .. fields[i]:gsub("T", "M"), file = root .. "/" .. fields[i + 1] }
  end
  return changes
end

-- ファイルツリーが git status を読み込んだときに、枝分かれした後にコミットされた変更も一緒に渡す
-- snacks.nvim のファイルツリーには比べる相手を変える設定がないので、git status を受け取る関数を置き換えている
local explorer_git = require("snacks.explorer.git")
local original_explorer_git_update = explorer_git._update
explorer_git._update = function(cwd, results)
  for _, change in ipairs(committed_changes) do
    if vim.startswith(change.file, cwd .. "/") then
      table.insert(results, change)
    end
  end
  return original_explorer_git_update(cwd, results)
end

-- 比べる相手が変わったことを、gitsigns と開いているファイルツリーに伝える
local function apply()
  if package.loaded.gitsigns then
    require("gitsigns").change_base(M.fork_point, true)
  end
  for _, picker in ipairs(Snacks.picker.get({ source = "explorer" })) do
    explorer_git.refresh(picker:cwd())
    require("snacks.explorer.actions").update(picker, { refresh = true })
  end
end

-- 比べる相手を、main から枝分かれしたコミットに決める。見つからなければ nil とエラーの内容を返す
local function use_fork_point(cwd)
  local fork_point, err = find_fork_point(cwd)
  if not fork_point then
    return nil, err
  end
  M.fork_point = fork_point
  committed_changes = list_committed_changes(cwd, fork_point)
  return fork_point
end

-- main から枝分かれしたコミットと比べるようにする。見つからなければ nil とエラーの内容を返す
function M.enable(cwd)
  local fork_point, err = use_fork_point(cwd)
  if not fork_point then
    return nil, err
  end
  apply()
  vim.notify("差分の比べる相手を main に切り替えました")
  return fork_point
end

-- 直前のコミットと比べるように戻す
function M.disable()
  M.fork_point = nil
  committed_changes = {}
  apply()
  vim.notify("差分の比べる相手を直前の commit に戻しました")
end

-- main から枝分かれしたコミットと直前のコミットで、比べる相手を切り替える
function M.toggle()
  if M.fork_point then
    return M.disable()
  end
  local file_dir = vim.fn.expand("%:p:h")
  local cwd = vim.fn.isdirectory(file_dir) == 1 and file_dir or vim.fn.getcwd()
  local fork_point, err = M.enable(cwd)
  if not fork_point then
    vim.notify(
      "main から枝分かれしたコミットが見つかりません。`git remote set-head origin --auto` を試してください。\n" .. (err or ""),
      vim.log.levels.ERROR
    )
  end
end

return M
