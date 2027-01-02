# AI Chat Shortcuts

AI チャットのサイトのショートカットを、自分好みにそろえる Chrome 拡張機能。claude.ai、Gemini（gemini.google.com）、ChatGPT（chatgpt.com）、Muse（muse.ai）で、キーの役割を次のように変える。

| キー | 変更後の動き |
| - | - |
| Enter | 改行する（Shift + Enter と同じ） |
| Ctrl + N | 新しいチャットを開く |

- Enter は入力欄（複数行の入力欄）の中だけ、Ctrl + N はページのどこにいても効く。
- Ctrl + N は、claude.ai、Gemini、ChatGPT では Cmd + Shift + O（サイトに最初からあるショートカット）として動く。Muse にはそのショートカットがないので、「新しいサイドチャット」を開く。
- 日本語入力で変換中の Enter は、そのまま変換の確定に使われる。
- Enter を Shift / Cmd / Ctrl / Option と一緒に押したときは何も変えない。Ctrl + Enter などを押したときの動きは、サイトの作りで決まる。

## インストール

1. `chrome://extensions` を開く
2. 右上の「デベロッパーモード」を ON にする
3. 「パッケージ化されていない拡張機能を読み込む」からこのフォルダを選ぶ

すでに開いているタブには効かないので、読み込んだあとに各サイトを再読み込みする。
