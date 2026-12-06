-- Options are automatically loaded before lazy.nvim startup
-- Default options that are always set: https://github.com/LazyVim/LazyVim/blob/main/lua/lazyvim/config/options.lua
-- Add any additional options here

-- y や p で Mac のクリップボードを使う
vim.opt.clipboard = "unnamedplus"

-- カーソルを行の末尾より右にも置けるようにして、短い行にカーソルがあっても横スクロールできるようにする
-- 横スクロール以外でカーソルが行末より右に行ったときは、autocmds.lua で行末に戻している
vim.opt.virtualedit = "all"

-- マウスホイール1段で、縦に1行、横に4列スクロールする
vim.opt.mousescroll = "ver:1,hor:4"

-- 行番号を、カーソルからの相対的な距離ではなく、ファイルの先頭から数えた行番号で表示する
vim.opt.relativenumber = false

-- ファイルツリーやファイル検索で、.git がある上のフォルダではなく、nvim を起動したフォルダを使う
vim.g.root_spec = { "cwd" }

-- 一番下の行に、カーソルがあるクラスやメソッドの名前を出さない。画面の上に固定表示される行（treesitter-context）でわかるため
vim.g.trouble_lualine = false

-- 保存時の自動整形を、基本はすべてのファイルでオフにする
-- Ruby と TypeScript / JavaScript のファイルだけは、autocmds.lua でオンに戻している
vim.g.autoformat = false
