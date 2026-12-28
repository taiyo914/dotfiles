-- Keymaps are automatically loaded on the VeryLazy event
-- Default keymaps that are always set: https://github.com/LazyVim/LazyVim/blob/main/lua/lazyvim/config/keymaps.lua
-- Add any additional keymaps here

-- ビジュアルモードの Cmd + C で、選択した範囲を Mac のクリップボードにコピーする
vim.keymap.set("v", "<D-c>", '"+y', { desc = "Copy to clipboard" })

-- Cmd + Shift + C でファイル名をコピー
-- ビジュアルモードでは、選択した行の行番号を付けて path:10 や path:10-12 の形でコピーする
local function copy_relative_file_path()
  local relative_path = vim.fn.expand("%:.")
  if vim.fn.mode() ~= "n" then
    local start_line, end_line = vim.fn.line("v"), vim.fn.line(".")
    if start_line > end_line then
      start_line, end_line = end_line, start_line
    end
    local lines = start_line == end_line and tostring(start_line) or (start_line .. "-" .. end_line)
    relative_path = relative_path .. ":" .. lines
    vim.cmd("normal! \27")
  end
  vim.fn.setreg("+", relative_path)
  vim.notify("Copied: " .. relative_path)
end
for _, lhs in ipairs({ "<D-C>", "<D-S-c>" }) do
  vim.keymap.set({ "n", "x" }, lhs, copy_relative_file_path, { desc = "Copy relative file path" })
end

-- <leader>l で、今のファイルの中を Perl の正規表現で検索する。LazyVim の <leader>l（Lazy を開く）は上書きする。Lazy は :Lazy で開ける
-- ビジュアルモードでは、選んでいる文字列を入力した状態で検索を始める
-- 検索した後の n / N は、その検索の次 / 前の一致に移る
vim.keymap.set("n", "<leader>l", function()
  require("buffer_search").open()
end, { desc = "Search in Buffer (Perl regex)" })
vim.keymap.set("x", "<leader>l", function()
  require("buffer_search").open_with_selection()
end, { desc = "Search Selection in Buffer (Perl regex)" })
require("buffer_search").setup()

-- Cmd + A でファイル全体を選択する
vim.keymap.set({ "i", "x", "n", "s" }, "<D-a>", "<esc>ggVG", { desc = "Select All" })

-- Cmd + S でファイルを保存する（LazyVim の Ctrl + S と同じ動作）
vim.keymap.set({ "i", "x", "n", "s" }, "<D-s>", "<cmd>w<cr><esc>", { desc = "Save File" })

-- LazyVim の <leader>b から始まるバッファ操作のキーを <leader>t に移す。<leader>b はファイルツリーの開閉に使う（plugins/explorer.lua）
for _, key in ipairs({ "b", "d", "o", "i", "D" }) do
  local buffer_keymap = vim.fn.maparg("<leader>b" .. key, "n", false, true)
  vim.keymap.del("n", "<leader>b" .. key)
  vim.keymap.set("n", "<leader>t" .. key, buffer_keymap.callback or buffer_keymap.rhs, { desc = buffer_keymap.desc })
end

-- ノーマルモードで Esc を2回押したら nvim を終了する（<leader>qq と同じ動作）
-- 保存していないファイルがあるときは終了せずにエラーを出す
vim.keymap.set("n", "<Esc><Esc>", "<cmd>qa<cr>", { desc = "Quit All" })

-- F16 / F17 で、前にいた場所に戻る・進む（ctrl + o / ctrl + i と同じ動作）
-- Ghostty で3本指を横にスワイプしたときに、Hammerspoon がこのキーを送る（hammerspoon/three-finger-jump.lua）
-- Ghostty でマウスの「戻る」「進む」ボタンを押したときも、Hammerspoon がこのキーを送る（hammerspoon/mouse-button-jump.lua）
vim.keymap.set("n", "<F16>", "<C-o>", { desc = "Jump Back" })
vim.keymap.set("n", "<F17>", "<C-i>", { desc = "Jump Forward" })

-- カーソル行（ビジュアルモードでは選択範囲）の、origin のデフォルトブランチ最新コミットでの GitHub パーマリンクをコピーし、必要ならブラウザでも開く
-- LazyVim の Git Browse は手元の HEAD のコミットを使い、push 前だと GitHub で開けないので、自作のスクリプトを使う
local function github_permalink(open_in_browser, blame)
  local start_line, end_line = vim.fn.line("v"), vim.fn.line(".")
  if vim.fn.mode() == "n" then
    start_line = end_line
  end
  if start_line > end_line then
    start_line, end_line = end_line, start_line
  end
  local lines = start_line == end_line and tostring(start_line) or (start_line .. "-" .. end_line)
  local target = vim.api.nvim_buf_get_name(0) .. ":" .. lines

  vim.cmd("normal! \27")
  local command = { "bash", vim.fn.stdpath("config") .. "/scripts/github-permalink.sh", target }
  if open_in_browser then
    table.insert(command, "--open")
  end
  if blame then
    table.insert(command, "--blame")
  end
  vim.system(command, { text = true }, function(result)
    local message = vim.trim(result.stdout or "")
    local level = result.code == 0 and vim.log.levels.INFO or vim.log.levels.ERROR
    vim.schedule(function()
      vim.notify(message, level)
    end)
  end)
end

-- <leader>gb で GitHub の blame ページを開き、LazyVim で <leader>gb だった Blame Line を <leader>gB に移す
vim.keymap.set({ "n", "x" }, "<leader>gb", function()
  github_permalink(true, true)
end, { desc = "Git Browse Blame (GitHub, default branch)" })
vim.keymap.set("n", "<leader>gB", function()
  Snacks.picker.git_log_line()
end, { desc = "Git Blame Line" })
vim.keymap.set({ "n", "x" }, "<leader>gy", function()
  github_permalink(false)
end, { desc = "Git Browse (copy permalink on default branch)" })

-- <leader>gm で、行の左の差分の印とファイルツリーの git の印の比べる相手を、main から枝分かれしたコミットと直前のコミットで切り替える
vim.keymap.set("n", "<leader>gm", function()
  require("diff_against_main").toggle()
end, { desc = "Toggle Diff Against Default Branch" })

-- quickfix やロケーションリストの項目に移るキーで、移った先の行を画面の真ん中に持ってくる。折りたたまれていたら開く
-- [q ]q は LazyVim が、それ以外は Neovim が最初から用意しているキーで、移る先は元のキーと同じ
local function jump_and_center(command)
  return function()
    local ok, err = pcall(vim.cmd, (vim.v.count > 0 and vim.v.count or "") .. command)
    if not ok then
      return vim.notify((err:gsub("^Vim%(%a+%):", "")), vim.log.levels.WARN)
    end
    vim.cmd("normal! zvzz")
  end
end
local list_jump_commands = {
  ["[q"] = "cprevious",
  ["]q"] = "cnext",
  ["[Q"] = "crewind",
  ["]Q"] = "clast",
  ["[<C-Q>"] = "cpfile",
  ["]<C-Q>"] = "cnfile",
  ["[l"] = "lprevious",
  ["]l"] = "lnext",
  ["[L"] = "lrewind",
  ["]L"] = "llast",
  ["[<C-L>"] = "lpfile",
  ["]<C-L>"] = "lnfile",
}
for lhs, command in pairs(list_jump_commands) do
  vim.keymap.set("n", lhs, jump_and_center(command), { desc = ":" .. command .. " (centered)" })
end
