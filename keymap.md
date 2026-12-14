# キーの割り当て

## 1. 裏で使っているキー

手で押すためではなく、ツールどうしのやりとりに使っているキーの一覧。新しく割り当てるときは、ここにあるキーとぶつからないものを選ぶ。

| キー | 使っているところ | 何に使っているか |
| --- | --- | --- |
| `Cmd+Ctrl+Option+Shift+F13` | Karabiner → Hammerspoon | Chrome で `Cmd+D` を押したときに、新しいウィンドウを開いて左右に並べる（`karabiner/src/rules/chrome-split-window.ts`、`hammerspoon/chrome-split.lua`） |
| F14 / F15 | macOS | 画面の明るさを下げる・上げる。`Option` を押しながらでも同じなので、使えない |
| F15〜F20 | Karabiner の中だけ | JIS キーボードの真ん中のキー（`Y` `U` `H` `J` `N` `M`）をいったんこのキーに変えて、すぐに明るさ・スクリーンショット・音量の操作に変える（`karabiner/src/apple-keyboards-layout.ts`、`karabiner/src/rules/apple-keyboards-center-macros.ts`）。Karabiner の外には出ない |
| F16 / F17 | Hammerspoon → Neovim | Ghostty で3本指を左右にスワイプしたときに、前にいた場所に戻る・進む（`hammerspoon/three-finger-jump.lua`、`nvim/lua/config/keymaps.lua`） |

- Hammerspoon が送るキーは Karabiner を通らない。そのため、Karabiner の中だけで使っているキー（F15〜F20）と同じキーを Hammerspoon から送ってもぶつからない
- macOS で使えるファンクションキーは F20 まで
- Raycast で割り当てたショートカットは dotfiles に入っていないので、この一覧には載っていない
