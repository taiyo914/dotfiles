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

-- 選んだ項目（選んでいなければ一覧の全部）をクリップボードにコピーする
---@param picker snacks.Picker
local function copy_locations(picker)
  local selected_items = picker:selected()
  local items = #selected_items > 0 and selected_items or picker:items()
  local lines = vim.tbl_map(format_item_as_location, items)
  vim.fn.setreg("+", table.concat(lines, "\n"))
  Snacks.notify(("%d 件をコピーしました"):format(#lines), { title = "Snacks Picker" })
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

-- grep で、.gitignore に書かれていても vendor/bundle の中を検索する。
-- ripgrep は直接渡されたフォルダなら .gitignore に書かれていても検索するので、プロジェクトと vendor/bundle の 2 つを渡す
---@param opts snacks.picker.Config
local function search_vendor_bundle_too(opts)
  local finder = opts.finder
  opts.finder = function(finder_opts, ctx)
    local cwd = finder_opts.cwd or vim.uv.cwd()
    local vendor_bundle = vim.fs.joinpath(cwd, "vendor/bundle")
    local searches_other_place = finder_opts.ignored -- alt + i を押していると vendor/bundle がもう検索に入るので、足すと結果が 2 回ずつ出る
      or (finder_opts.dirs and #finder_opts.dirs > 0)
      or finder_opts.buffers
      or finder_opts.rtp
    if not searches_other_place and vim.fn.isdirectory(vendor_bundle) == 1 then
      finder_opts = vim.tbl_extend("force", finder_opts, { dirs = { cwd, vendor_bundle } })
    end
    if type(finder) == "function" then
      return finder(finder_opts, ctx)
    end
    return require("snacks.picker.source.grep").grep(finder_opts, ctx)
  end
end

-- 今のファイルの中だけを、Perl の正規表現で検索する picker を開く。search を渡すと、その文字列を入力した状態で開く
---@param search? string
local function grep_current_file(search)
  local file = vim.api.nvim_buf_get_name(0)
  if file == "" or not vim.uv.fs_stat(file) then
    return Snacks.notify.warn(
      "ファイルとして保存されていないので、検索できません",
      { title = "Grep File" }
    )
  end
  if vim.bo.modified then
    Snacks.notify.warn("保存していない変更は、検索の対象になりません", { title = "Grep File" })
  end
  Snacks.picker.pick("grep_file", {
    target_buf = vim.api.nvim_get_current_buf(),
    dirs = { file },
    search = search,
    line_number_width = #tostring(vim.api.nvim_buf_line_count(0)),
  })
end

-- ビジュアルモードで選んでいる文字列（複数の行なら 1 行目）を、正規表現の中でそのままの文字として扱われるように、記号の前に \ を付けて返す
local function selected_text_as_regex()
  local lines = vim.fn.getregion(vim.fn.getpos("v"), vim.fn.getpos("."), { type = vim.fn.mode() })
  local escaped = (lines[1] or ""):gsub("[\\^$.|?*+()%[%]{}]", "\\%0")
  return escaped
end

-- picker を画面の 9 割の大きさで開き、上から検索欄・一覧・プレビューの順に並べる。画面の幅に関係なくプレビューを一覧の下に出す
local preview_below_layout = {
  layout = {
    backdrop = false,
    width = 0.9,
    height = 0.9,
    box = "vertical",
    border = true,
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
      { "<leader><space>", function() Snacks.lazygit({ cwd = LazyVim.root.git() }) end, desc = "Lazygit (Root Dir)" },
      { "<leader>/", false },
      -- <leader>l で今のファイルの中だけを検索する。ビジュアルモードでは、選んでいる文字列を入力した状態で開く。
      -- LazyVim の <leader>l（Lazy を開く）は上書きする。Lazy は :Lazy で開ける
      {
        "<leader>l",
        function()
          grep_current_file()
        end,
        desc = "Grep Current File",
      },
      {
        "<leader>l",
        function()
          grep_current_file(selected_text_as_regex())
        end,
        mode = "x",
        desc = "Grep Selection in Current File",
      },
    },
    opts = {
      picker = {
        actions = {
          copy_locations = copy_locations,
          cancel_if_input_empty = cancel_if_input_empty,
          clear_input = clear_input,
        },
        win = {
          input = {
            keys = {
              -- picker で Ctrl + y を押すと、一覧を「ファイル:行番号: 行の内容」の形でクリップボードにコピーする
              ["<c-y>"] = { "copy_locations", mode = { "n", "i" } },
              -- Esc を押すと、インサートモードで文字が入っていればノーマルモードに戻り、それ以外は picker を閉じる。
              -- snacks は <Esc> の設定をモードごとではなくキーごとに 1 つしか持てないので、ノーマルモードの分もここで受け持つ
              ["<esc>"] = { "cancel_if_input_empty", mode = { "n", "i" } },
              -- 検索欄で Ctrl + u を押すと、入力した文字を全部消す。snacks の初期設定の「一覧を上にスクロールする」を上書きする
              ["<c-u>"] = { "clear_input", mode = { "n", "i" } },
            },
          },
          -- 一覧の欄でも Ctrl + y でコピーできるようにする
          list = { keys = { ["<c-y>"] = "copy_locations" } },
        },
        sources = {
          -- 一覧を、一致度が同じものどうしはファイルパスの短い順に並べ、hoge.tsx を hoge.stories.tsx より先に出す。長さも同じなら文字コード順にする。
          -- 検索欄が空でも並べる。fd は複数のスレッドで探すので、並べ替えないと見つかった順番が毎回変わる
          files = {
            matcher = { sort_empty = true },
            sort = { fields = { "score:desc", "#file", "file", "idx" } },
            -- ファイル検索も、文字列検索と同じくプレビューを一覧の下に出す
            layout = preview_below_layout,
          },
          grep = {
            -- 一覧を、一致度が同じものどうしはファイルパスの短い順、長さも同じなら文字コード順に並べる。同じファイルの中は rg が出した行の順番のままにする。
            -- rg は複数のスレッドで探すので、並べ替えないとファイルの順番が毎回変わる。live grep では検索欄が空扱いなので sort_empty も要る
            matcher = { sort_empty = true },
            sort = { fields = { "score:desc", "#file", "file", "idx" } },
            -- rg に -P を付けて、Perl と同じ書き方の正規表現（先読み・後読みなど）を使えるようにする
            args = { "-P" },
            config = search_vendor_bundle_too,
            layout = preview_below_layout,
          },
          -- <leader>l の、今のファイルの中だけを検索する picker。rg に -P を付けて、Perl と同じ書き方の正規表現（先読み・後読みなど）を使えるようにする。
          -- 履歴と、一覧の表示のしかたは picker-history.lua で設定している
          grep_file = {
            finder = "grep",
            regex = true,
            live = true,
            supports_live = true,
            show_empty = true,
            args = { "-P" },
            layout = preview_below_layout,
            -- 一致した行に、開いているバッファを結びつける。こうすると、プレビュー欄にそのバッファがそのまま出て、
            -- treesitter で囲むクラスや関数を調べられる（code_scope.lua）
            transform = function(item, ctx)
              if item.file then
                item.buf = ctx.picker.opts.target_buf
              end
            end,
            -- picker を閉じたら、プレビュー欄の上に出していた外側のクラスや関数の行も消す
            on_close = function()
              require("code_scope").hide_preview_context()
            end,
          },
          -- LSP の一覧（gd、gr、gI、gy、<leader>ss など）も、プレビューを一覧の下に出す
          lsp_declarations = { layout = preview_below_layout },
          lsp_definitions = { layout = preview_below_layout },
          lsp_implementations = { layout = preview_below_layout },
          lsp_type_definitions = { layout = preview_below_layout },
          lsp_references = { layout = preview_below_layout },
          lsp_incoming_calls = { layout = preview_below_layout },
          lsp_outgoing_calls = { layout = preview_below_layout },
          lsp_symbols = { layout = preview_below_layout },
          lsp_workspace_symbols = { layout = preview_below_layout },
        },
      },
    },
  },
}
