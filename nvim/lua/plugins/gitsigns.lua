return {
  "lewis6991/gitsigns.nvim",
  opts = function(_, opts)
    -- カーソル行を最後に変更したコミットの作者、日時、メッセージを行末に表示する
    opts.current_line_blame = true
    opts.current_line_blame_opts = {
      delay = 300,
    }

    -- 行の左の差分の印を、main 以外のブランチで起動したときは最初から main と比べる（diff_against_main.lua）
    local diff_against_main = require("diff_against_main")
    diff_against_main.setup()
    opts.base = diff_against_main.fork_point

    -- ファイルの差分を最初に計算し終わったときに、比べる相手が設定とずれていたら、設定の相手に合わせ直す
    -- gitsigns は読み込まれた瞬間に設定なしで一度準備をするので、そのとき開いていたファイルだけ、設定の base が効かないことがあるため
    -- 計算し終わる前に合わせ直すと、古い相手で計算した結果に上書きされるので、計算し終わった後に合わせ直す
    -- 最初の1回だけにするのは、<leader>gm で切り替えている途中に、切り替える前の相手に戻してしまわないようにするため
    local checked_buffers = {}
    vim.api.nvim_create_autocmd("User", {
      pattern = "GitSignsUpdate",
      callback = function(event)
        -- ブランチが変わったときの知らせや、ファイルの準備が終わる前の知らせは見ない
        local buffer_cache = event.data and require("gitsigns.cache").cache[event.data.buffer]
        if not buffer_cache or checked_buffers[event.data.buffer] then
          return
        end
        checked_buffers[event.data.buffer] = true
        local base = require("gitsigns.config").config.base
        if buffer_cache.git_obj.revision ~= base then
          require("gitsigns").change_base(base, true)
        end
      end,
    })
  end,
}
