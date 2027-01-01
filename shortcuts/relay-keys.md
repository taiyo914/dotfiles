# 中継キー

手で押すためではなく、ツールどうしの中継に使っているキーの一覧。新しく割り当てるときは、ここにあるキーとぶつからないものを選ぶ。

| キー | 使っているところ | 何に使っているか |
| --- | --- | --- |
| `Cmd+Ctrl+Option+Shift+F13` | Karabiner → Hammerspoon | Chrome で `Cmd+D` を押したときに、新しいウィンドウを開いて左右に並べる（`karabiner/src/rules/chrome-split-window.ts`、`hammerspoon/chrome-split.lua`） |
| F15〜F20 | Karabiner の中だけ | JIS キーボードの真ん中のキー（`Y` `U` `H` `J` `N` `M`）をいったんこのキーに変えて、すぐに明るさ・スクリーンショット・音量の操作に変える（`karabiner/src/apple-keyboards-layout.ts`、`karabiner/src/rules/apple-keyboards-center-macros.ts`）。Karabiner の外には出ない |
| F16 / F17 | Hammerspoon → Neovim | Ghostty で3本指を左右にスワイプしたときや、マウスの「戻る」「進む」ボタンを押したときに、前にいた場所に戻る・進む（`hammerspoon/three-finger-jump.lua`、`hammerspoon/mouse-button-jump.lua`、`nvim/lua/config/keymaps.lua`） |
| `Option+Shift+T` / `Option+Shift+Y` | Karabiner → Chrome の自作拡張 | Chrome で `Cmd+T` / `Cmd+Ctrl+T` を押したときに、タブグループの中 / 外に新しいタブを開く（`karabiner/src/rules/chrome-new-tab-in-group.ts`、`chrome/new-tab-in-group/manifest.json`） |
| `Option+↓` / `Option+↑`（`Shift` 付きも） | Karabiner → Slack | Slack で `Cmd+↓` / `Cmd+↑` を押したときに、次 / 前のチャンネルに移る。`Shift` 付きは未読のチャンネルだけに移る。受け取るのは Slack に最初からあるショートカット（`karabiner/src/rules/slack-arrow-channel-switch.ts`） |

- Hammerspoon が送るキーは Karabiner を通らない。そのため、Karabiner の中だけで使っているキー（F15〜F20）と同じキーを Hammerspoon から送ってもぶつからない
- macOS で使えるファンクションキーは F20 まで
- Raycast で割り当てたショートカットは dotfiles に入っていないので、この一覧には載っていない
