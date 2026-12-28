-- picker の項目を「ファイル:行番号: 行の内容」の 1 行にする。ファイルを持たない項目はそのままの文字にする
---@param item snacks.picker.Item
local function format_item_as_location(item)
  local path = Snacks.picker.util.path(item)
  if not path then
    return item.text
  end
  local relative_path = vim.fn.fnamemodify(path, ":~:.")
  local line_number = item.pos and item.pos[1] or 1
  local line_text = vim.trim(item.line or "")
  return ("%s:%d: %s"):format(relative_path, line_number, line_text)
end

-- 1 行目に何を検索したか、2 行目からは選んだ項目（選んでいなければ一覧の全部）を並べて、クリップボードにコピーする。
-- 1 行目は、rg / fd で検索する picker なら「❯ そのまま打てるコマンド」、それ以外は「picker の名前: 検索した言葉」にする
---@param picker snacks.Picker
local function copy_locations(picker)
  local selected_items = picker:selected()
  local items = #selected_items > 0 and selected_items or picker:items()
  local locations = vim.tbl_map(format_item_as_location, items)
  local command = require("search_command").from_picker(picker)
  local search_line = command and ("❯ " .. command) or require("quickfix_stack").list_title(picker)
  vim.fn.setreg("+", table.concat({ search_line, unpack(locations) }, "\n"))
  Snacks.notify(("%d 件をコピーしました"):format(#locations), { title = "Snacks Picker" })
end

-- インサートモードで文字が入っていればノーマルモードに戻り、それ以外は picker を閉じる
---@param picker snacks.Picker
local function cancel_if_input_empty(picker)
  if vim.fn.mode():find("^i") and picker.input:get() ~= "" then
    return vim.cmd.stopinsert()
  end
  Snacks.picker.actions.cancel(picker)
end

-- 検索欄に入力した文字を全部消す
---@param picker snacks.Picker
local function clear_input(picker)
  picker.input:set("", "")
end

-- 検索の種類と、検索欄の文字を入力した状態でその検索を開く関数
local OPEN_SEARCH_WITH = {
  files = function(input_text)
    LazyVim.pick("files", { pattern = input_text })()
  end,
  grep = function(input_text)
    LazyVim.pick("grep", { search = input_text })()
  end,
  -- ファイル内検索では rg のオプションを使えないので、「--」の後ろを外して渡す。
  -- 前に空白を足すのは、「-- 」で始まる入力も「--」の後ろをオプションとして読ませるため
  buffer = function(input_text)
    local search_word = Snacks.picker.util.parse(" " .. input_text)
    require("buffer_search").open((search_word:gsub("^ ", "")))
  end,
}

-- 今の picker を閉じて、検索欄の文字をそのまま入力した状態で、別の種類の検索を開くアクションを作る
---@param search_kind "files"|"grep"|"buffer"
local function switch_search_action(search_kind)
  ---@param picker snacks.Picker
  return function(picker)
    if picker.opts.source == search_kind then
      return
    end
    local input_text = picker.input:get()
    picker:close()
    -- 閉じた picker の後片付けが終わり、元のウィンドウに戻ってから開く。ファイル内検索は元のウィンドウのファイルを検索するため
    vim.schedule(function()
      OPEN_SEARCH_WITH[search_kind](input_text)
    end)
  end
end

-- ビジュアルモードで選んでいる文字列（複数の行なら 1 行目）を、正規表現の中でそのままの文字として扱われるように、記号の前に \ を付けて返す
local function selected_text_as_regex()
  local lines = vim.fn.getregion(vim.fn.getpos("v"), vim.fn.getpos("."), { type = vim.fn.mode() })
  local escaped = (lines[1] or ""):gsub("[\\^$.|?*+()%[%]{}]", "\\%0")
  return escaped
end

-- picker を画面全体に広げて開き、上から検索欄・一覧・プレビューの順に並べる。画面の幅に関係なくプレビューを一覧の下に出す。
-- 幅と高さの 0 は「画面いっぱい」の意味。左右と下の枠は出さず、上の枠だけ picker の名前を出すために残す
local fullscreen_layout = {
  layout = {
    backdrop = false,
    width = 0,
    height = 0,
    box = "vertical",
    border = "top",
    title = "{title} {live} {flags}",
    title_pos = "center",
    { win = "input", height = 1, border = "bottom" },
    { win = "list", border = "none" },
    { win = "preview", title = "{preview}", height = 0.6, border = "top" },
  },
}

return {
  {
    "folke/snacks.nvim",
    -- <leader>j でファイル検索、<leader>k で文字列検索、<leader><leader> で lazygit を開く（<leader>gg と同じ動作）。LazyVim の <leader>/ は消す
    keys = {
      { "<leader>j", LazyVim.pick("files"), desc = "Find Files (Root Dir)" },
      { "<leader>k", LazyVim.pick("grep"), desc = "Grep (Root Dir)" },
      -- ビジュアルモードの <leader>k では、選んでいる文字列を入力した状態で文字列検索を開く
      {
        "<leader>k",
        function()
          OPEN_SEARCH_WITH.grep(selected_text_as_regex())
        end,
        mode = "x",
        desc = "Grep Selection (Root Dir)",
      },
      { "<leader><space>", function() Snacks.lazygit({ cwd = LazyVim.root.git() }) end, desc = "Lazygit (Root Dir)" },
      { "<leader>/", false },
    },
    opts = {
      picker = {
        actions = {
          copy_locations = copy_locations,
          cancel_if_input_empty = cancel_if_input_empty,
          clear_input = clear_input,
          switch_to_files = switch_search_action("files"),
          switch_to_grep = switch_search_action("grep"),
          switch_to_buffer_search = switch_search_action("buffer"),
          -- Ctrl + q などで quickfix やロケーションリストに送ったリストに、「picker の名前: 検索した言葉」の名前を付ける。
          -- 送った後も picker は閉じない（quickfix_stack.lua）
          qflist = require("quickfix_stack").titled_send_action("qflist"),
          qflist_all = require("quickfix_stack").titled_send_action("qflist_all"),
          loclist = require("quickfix_stack").titled_send_action("loclist"),
        },
        win = {
          input = {
            keys = {
              -- picker で Ctrl + y を押すと、検索に使ったコマンドと、一覧を「ファイル:行番号: 行の内容」の形でクリップボードにコピーする
              ["<c-y>"] = { "copy_locations", mode = { "n", "i" } },
              -- Esc を押すと、インサートモードで文字が入っていればノーマルモードに戻り、それ以外は picker を閉じる。
              -- snacks は <Esc> の設定をモードごとではなくキーごとに 1 つしか持てないので、ノーマルモードの分もここで受け持つ
              ["<esc>"] = { "cancel_if_input_empty", mode = { "n", "i" } },
              -- 検索欄で Ctrl + u を押すと、入力した文字を全部消す。snacks の初期設定の「一覧を上にスクロールする」を上書きする
              ["<c-u>"] = { "clear_input", mode = { "n", "i" } },
              -- Option + j / k / l で、検索欄の文字をそのままにして、ファイル検索・全体の文字列検索・今のファイルの中の検索に切り替える。
              -- 開くときの <leader>j / k / l と同じ文字にそろえている
              ["<a-j>"] = { "switch_to_files", mode = { "n", "i" } },
              ["<a-k>"] = { "switch_to_grep", mode = { "n", "i" } },
              ["<a-l>"] = { "switch_to_buffer_search", mode = { "n", "i" } },
            },
          },
          -- 一覧の欄でも Ctrl + y でコピーし、Option + j / k / l で検索を切り替えられるようにする
          list = {
            keys = {
              ["<c-y>"] = "copy_locations",
              ["<a-j>"] = "switch_to_files",
              ["<a-k>"] = "switch_to_grep",
              ["<a-l>"] = "switch_to_buffer_search",
            },
          },
        },
        sources = {
          -- 一覧を、一致度が同じものどうしはファイルパスの短い順に並べ、hoge.tsx を hoge.stories.tsx より先に出す。長さも同じなら文字コード順にする。
          -- 検索欄が空でも並べる。fd は複数のスレッドで探すので、並べ替えないと見つかった順番が毎回変わる
          files = {
            matcher = { sort_empty = true },
            sort = { fields = { "score:desc", "#file", "file", "idx" } },
            layout = fullscreen_layout,
          },
          grep = {
            -- 一覧を、一致度が同じものどうしはファイルパスの短い順、長さも同じなら文字コード順に並べる。同じファイルの中は rg が出した行の順番のままにする。
            -- rg は複数のスレッドで探すので、並べ替えないとファイルの順番が毎回変わる。live grep では検索欄が空扱いなので sort_empty も要る
            matcher = { sort_empty = true },
            sort = { fields = { "score:desc", "#file", "file", "idx" } },
            -- rg に -P を付けて、Perl と同じ書き方の正規表現（先読み・後読みなど）を使えるようにする
            args = { "-P" },
            layout = fullscreen_layout,
          },
          -- LSP の一覧（gd、gr、gI、gy、<leader>ss など）も、画面全体に広げる
          lsp_declarations = { layout = fullscreen_layout },
          lsp_definitions = { layout = fullscreen_layout },
          lsp_implementations = { layout = fullscreen_layout },
          lsp_type_definitions = { layout = fullscreen_layout },
          lsp_references = { layout = fullscreen_layout },
          lsp_incoming_calls = { layout = fullscreen_layout },
          lsp_outgoing_calls = { layout = fullscreen_layout },
          lsp_symbols = { layout = fullscreen_layout },
          lsp_workspace_symbols = { layout = fullscreen_layout },
          -- quickfix とロケーションリストの一覧（Ruby の gd で定義の候補が複数あったときや、<leader>sq など）も、画面全体に広げる
          qflist = { layout = fullscreen_layout },
          loclist = { layout = fullscreen_layout },
        },
      },
    },
  },
}
