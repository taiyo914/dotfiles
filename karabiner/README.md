# Karabiner

ルールは [karabiner.ts](https://karabiner.ts.evanliu.dev/) を使って TypeScript で書き、`npm run build` で `karabiner.json` を作る。ルールの使い方はこのファイルに記録する。ルールを追加・変更するときはこのファイルも編集する。

## 1. 追加・変更するとき

### 1-1. フォルダ構成

- `src/rules/`
	- ルールのソースファイル。1 つのファイルに 1 つの機能を書く
- `src/stages.ts`
	- どのルールの出力をどのルールに渡すかを決める場所（「1-3. ルールのつなぎ方」）
- `src/pipe.ts`
	- ルールをつなぐ仕組み
- `src/conditions.ts`
	- 複数のルールで使う条件（キーボードの種類、アプリ）
- `src/apple-keyboards-layout.ts`
	- 内蔵キーボードと Magic Keyboard の配列（キーの付け替え）。ルールではなく、`npm run build` で Simple Modifications として書き出す（「3-7. 内蔵キーボードと Magic Keyboard の配列」）
- `karabiner.json`
	- 実際に karabiner が読み込む設定ファイル
	- Complex Modifications のルールと、内蔵キーボードと Magic Keyboard の Simple Modifications（`src/apple-keyboards-layout.ts` のキーの付け替え）は `npm run build` で作り直すので、直接編集しない。ほかのデバイスの設定など、ほかの部分は Karabiner の画面で変えてよい
	- Karabiner の画面で設定を変えると、Karabiner がファイル全体を自分の形式（4 スペースのインデント、キーはアルファベット順、初期値と同じ設定は省く）で書き直す。`npm run build` も同じ形式で書き出すので、画面で設定を変えても、実際に変えた部分しか git の差分に出ない
	- `npm run build` は、インデントと改行をそろえるために Karabiner に付いている `karabiner_cli --format-json` を使う
- `scripts/`
	- ルールから呼ぶスクリプト
- `automatic_backups/`
	- Karabiner が自動で作るバックアップ
	- git の管理対象外

### 1-2. ルール名の付け方

- ファイル名（`.ts` を除く）と `rule()` に渡す名前（Karabiner の画面に出る名前）を揃える
- ルール名はなるべく短くシンプルにする
- 特定の場面で有効なルールは、名前の頭に範囲を付ける
	- `apple-keyboards-` ：MacBook の内蔵キーボードと Magic Keyboard with Touch ID の両方
	- `macbook-keyboard-` ：MacBook の内蔵キーボードだけ
	- `magic-keyboard-` ：Magic Keyboard with Touch ID だけ
	- `chrome-` や `slack-`、`obsidian-` ：そのアプリが前面にあるときだけ

### 1-3. ルールのつなぎ方

Karabiner-Elements は、あるルールが出したキーをほかのルールに通さない。そのため、`src/pipe.ts` の `pipe()` が、前の段のルールが出したキーを次の段のルールに通した結果を `npm run build` のときに計算して、1 つのルールにまとめる。

各ルールは、ほかのルールのことを書かずに「このキーが来たらこのキーを出す」だけを書く。どのルールの出力をどのルールに渡すかは、`src/stages.ts` に並べる順番だけで決める。

- 上の段のルールが出したキーは、下の段のルールに渡る
- 同じ段に並べたルールは、上にあるものが先に判定され、お互いの出力は受け取らない
- 1 段目は、押したキーを受け取る。内蔵キーボードと Magic Keyboard では、`src/apple-keyboards-layout.ts` の Simple Modifications でキーを付け替えたあとのキーを受け取る。Simple Modifications は、どのルールよりも先に当たるため
- タップと長押しで動きを変えるルール（`to_if_alone` などを使うルール）は 1 段目にしか置けない。Karabiner には、ほかのルールが出したキーを押した時間や離したタイミングを調べる方法がないため
- 2 段目以降のルールは Karabiner の画面で ON / OFF を切り替えられない。前の段のルールに組み込まれるため

`pipe()` は、押されていた修飾キーを出し直すときに左右を区別できない。たとえば右 Cmd を押していても、組み合わせたルールからは左 Cmd として出る。

`npm test` で、`pipe()` が作ったルールの動きが、段ごとに順番にルールを通したときの動きと同じになるかを確かめられる。

### 1-4. ルールを追加・変更する手順

1. はじめて使うときは `npm install` を実行する
2. `src/rules/<ルール名>.ts` を作成・更新する
3. 新しいルールなら `src/stages.ts` に追加する
4. `npm test` を実行して、テストが通るか確かめる
5. `npm run build` を実行して、`karabiner.json` に書き込む
	- `npm run dry-run` なら、書き込まずに結果を表示する
	- `npm run build` を実行するたびに、Karabiner の画面で切り替えたルールの ON / OFF は `src/` に書いてある状態に戻る
6. この README の「2. ルール一覧」と「3. 各ルールの使い方」を追記・更新する


## 2. ルール一覧

| ルール名 | 概要 |
| - | - |
| `macbook-keyboard-disabled` | 掃除用に MacBook の内蔵キーボードの全キーを無効化。Karabiner の画面で都度 ON / OFF する |
| `magic-keyboard-disabled` | Magic Keyboard with Touch ID のキーを Touch ID 以外すべて無効化 |
| `space-layer` | Space 長押しで矢印・数字レイヤー。タップで Space ＋ 英数 |
| `apple-keyboards-kana-symbol-layer` | かな長押しで記号レイヤー。タップでかな |
| `apple-keyboards-bottom-modifiers` | 下の段の左の修飾キーを caps lock・Option・Ctrl・Command の並びにする |
| `apple-keyboards-home-row-mods` | A S D F / J K L - の長押しで Shift・Option・Ctrl・Cmd。タップで文字 |
| `apple-keyboards-delete-layer` | 左 Ctrl（A の左のキー）長押しで削除レイヤー（1 文字・1 単語・行頭まで・行末まで）と Esc。タップで Backspace |
| `apple-keyboards-tab-hold-to-option` | Tab ホールド → 左 Option |
| `apple-keyboards-eisuu-hold-to-command` | 英数ホールド → 左 Command |
| `chrome-split-view` | Chrome で `Cmd+D` → 分割ビュー |
| `chrome-img-width` | Chrome で `Cmd+Ctrl+I` → `<img>` の width を 800 に |
| `chrome-arrow-tab-switch` | Chrome で `Cmd+↓` / `Cmd+↑` → 次 / 前のタブ |
| `chrome-zoom-in` | Chrome で `Cmd+Shift+-` → 拡大 |
| `chrome-new-tab-in-group` | Chrome で `Cmd+T` / `Cmd+Ctrl+T` → タブグループの中 / 外に新しいタブ |
| `apple-keyboards-colon-first` | 記号レイヤーの `C` を、単独で `:`、Shift と一緒で `;` にする |
| `apple-keyboards-slash-hold-to-shift` | 右 Shift をタップで `/`、ホールドで右 Shift |
| `apple-keyboards-center-macros` | アルファベットの真ん中のキー → スクリーンショットなどのマクロ |
| `slack-disable-esc` | Slack で Esc を無効にする |
| `slack-arrow-channel-switch` | Slack で `Cmd+↓` / `Cmd+↑` → 次 / 前のチャンネル。Shift も押すと未読のチャンネルだけ |
| `obsidian-previous-tab` | Obsidian で `Cmd+[` → 前のタブ |
| `shift-backspace-to-delete` | `Shift+Backspace` → Delete forward |
| `ime-composing` | 日本語の入力途中かどうかを変数 `ime_composing` に記録する |
| `ime-disable-esc` | 日本語の入力途中に Esc を押しても文字が消えないようにする |

## 3. 各ルールの使い方

前提として、外付けキーボードとの互換性を保つために、**仮想キーボードは ANSI（US 配列）にしている。** 

内蔵キーボードと Magic Keyboard は JIS 配列だが、印字どおりの記号には直さず、US 配列として使っている。どちらも右手のアルファベットを 2 つ右にずらした配列（「3-7. 内蔵キーボードと Magic Keyboard の配列」）を使い、同じ動きにしている。

`apple-keyboards-` で始まるルールは、内蔵キーボードと Magic Keyboard with Touch ID（Vendor ID 1452 / Product ID 666）に適用する。`macbook-keyboard-` で始まるルールは内蔵キーボードだけ、`magic-keyboard-` で始まるルールは Magic Keyboard だけに適用する。

`magic-keyboard-disabled` を ON にしたときは、Magic Keyboard のキーが先に無効になるので、Magic Keyboard ではほかのルールは動かない。

### 3-1. `space-layer`

Space を押しながら左手のキーを押すとカーソル移動、右手のキーを押すと数字になる。文字を消すキーは `apple-keyboards-delete-layer` にある。

| 操作                            | 結果                                               |
| ----------------------------- | ------------------------------------------------ |
| Space を単独でタップ                 | Space を入力し、英数に切り替える。日本語の入力途中（変換が確定する前）は英数に切り替えない |
| Space を素早く 2 回押して、2 回目を長押し    | Space が連続で入力される                                  |
| Space + `E` / `S` / `D` / `F` | ↑ / ← / ↓ / →                                    |
| Space + `A` / `G`             | 行頭 / 行末（`Cmd+←` / `Cmd+→`）                       |
| Space + `W` / `R`             | 1 単語左 / 右（`Option+←` / `Option+→`）               |
| Space + `H` / `J` / `K` / `L` / L の右のキー | `0` / `1` / `2` / `3` / `4`                 |
| Space + `Y` / `U` / `I` / `O` / `P` | `5` / `6` / `7` / `8` / `9`                 |

内蔵キーボードと Magic Keyboard では、右手のキーが配列に合わせて 2 つ右にずれる。たとえば `0` は `H` が出るキー（JIS の印字は `K`）、`4` は `-` が出るキー（JIS の印字は `]`）になる。

数字は下の段のルールにも渡るので、Space と一緒に Shift を押すと、Shift と数字を押したときの記号になる。たとえば Space + Shift + `K` を押すと `@` になる。

注意: Space を押してから 0.125 秒以内にほかのキーを押すと、次のように判定する。

| 押したキー | 判定 |
| - | - |
| レイヤーのキー（表のキー） | すぐには何も出さず、先に離したほうで決める。そのキーを先に離したら（Space はまだ押している）レイヤーのキー、Space を先に離したら Space とそのキーを順番に入力する。どちらも離す前にほかのキーを押したら、Space とそのキーを順番に入力する |
| それ以外のキー | 文章を速く打っているとみなして、Space とそのキーを順番に入力する |

そのため、Space を押してすぐにレイヤーのキーを押したときは、キーを押し続けても ← などは連続で出ない。連続で出したいときは、Space を押してから少し待ってからキーを押す。

日本語の入力途中かどうかは、`ime-composing` が記録する変数 `ime_composing` で判断している。Space を単独で押したときは、この変数が 0 のときだけ英数に切り替える。

Space を押している間に、レイヤーのキー以外のキーを押したときは、そのキーをそのまま出す。そのキーは下の段のルールにも渡る。

### 3-2. `apple-keyboards-bottom-modifiers`

下の段の、Space より左の修飾キーを、左から caps lock・Option・Ctrl・Command の並びにする。内蔵キーボードと Magic Keyboard のみ適用。

| JIS の印字 | 入力されるキー |
| - | - |
| caps | caps lock（そのまま） |
| option | Option（そのまま） |
| command | 左 Ctrl |
| 英数 | タップで英数、長押しで左 Command（`apple-keyboards-eisuu-hold-to-command`） |

Option と Ctrl の順番は、アルファベットの左にある Tab（長押しで Option）と、A の左のキー（JIS の印字は control）の順番にそろえている。

右端の fn（地球儀）キーは、付け替えずにそのまま使う。

左 Ctrl にしたキーは、タップしても何も出ない。Simple Modifications ではなくルールで付け替えているのは、Simple Modifications で左 Ctrl にすると、A の左の Ctrl と同じキーとして `apple-keyboards-delete-layer` に当たり、削除レイヤーになってしまうため。下の段のルールには、ほかの左 Ctrl と同じように渡る。

注意: Space やかなキーを押している間に押したときは、付け替える前のキー（印字どおりの Command）のまま出る。`space-layer` と `apple-keyboards-kana-symbol-layer` が同じ 1 段目にあり、先に判定されるため。

### 3-3. `apple-keyboards-delete-layer`

左 Ctrl（A の左のキー）を押しながら右手のキーを押すと、文字を消す。`-` で Esc も出す。内蔵キーボードと Magic Keyboard のみ適用。

| 操作 | 結果 |
| - | - |
| 左 Ctrl を単独でタップ | Backspace（左 Ctrl を離したときに出る） |
| 左 Ctrl + `U` / `I` | 行頭 / 行末までを消す（`Cmd+Backspace` / `Ctrl+K`） |
| 左 Ctrl + `H` / `L` | カーソルの左 / 右の 1 単語を消す（`Option+Backspace` / `Option+Delete forward`） |
| 左 Ctrl + `J` / `K` | カーソルの左 / 右の 1 文字を消す（Backspace / Delete forward） |
| 左 Ctrl + `-` | Esc |
| 左 Ctrl を押したまま、表にないキーを押す | そのキーをそのまま出す（Ctrl は付かない） |

左の列（`U` `H` `J`）はカーソルの左を、右の列（`I` `K` `L`）はカーソルの右を消す。上の段は行頭・行末まで、真ん中の段は外側（`H` `L`）が 1 単語、内側（`J` `K`）が 1 文字を消す。

`U` / `I` を行頭・行末にしているのは、ターミナル（zsh）で行頭・行末まで消す `Ctrl+U` / `Ctrl+K` とそろえるため。

左 Ctrl と一緒に押したキーを押し続けると、連続で消える。

右手のキーは、配列の付け替え（「3-7. 内蔵キーボードと Magic Keyboard の配列」）のあとにそのアルファベットが出るキー。たとえば `J` / `K` は JIS の印字が `L` / `;` のキー、`-` は JIS の印字が `]` のキー。

`I` で送る `Ctrl+K` は、macOS の入力欄やシェル（zsh）で「行末まで消す」になるキー。行末まで消すふつうのキーがないので、このキーを送る。`Ctrl+K` をほかの操作に使っているアプリでは、行末まで消えずにそのアプリの操作になる。たとえば nvim の挿入モードでは、特殊な文字を入力する操作になる。

左 Ctrl のタップで Backspace になるのは、0.2 秒以内にほかのキーを押さずに離したときだけ。0.2 秒以上押してから離したときは何も出ない。左 Ctrl を押し続けても Backspace は連続で出ないので、続けて消したいときは左 Ctrl + `J` を押し続ける。

注意: 消そうとして左 Ctrl を押し、すぐにやめて離すと、1 文字消える。

以前は左 Ctrl のタップで Esc を出していたが、「消そうとしたけどやめた」ときに Esc が出てしまっていた。そのため、Esc はレイヤーの `-` で出す。

左 Ctrl は文字を打つキーではないので、`space-layer` のような「先に離したほうで決める」判定はしない。左 Ctrl と一緒に押したキーは、すぐにレイヤーのキーになる。

左 Ctrl は Ctrl キーとしては使わない。Ctrl は `apple-keyboards-home-row-mods` の `D` / `K`、または下の段の Ctrl（JIS の印字は command）で出す。

`J` `K` `L` `-` は `apple-keyboards-home-row-mods` の修飾キーのキーでもある。左 Ctrl を押している間は、削除レイヤーが先に受ける。そのため、`src/stages.ts` の 1 段目で、`apple-keyboards-home-row-mods` より上に置いている。

Space やかなキーを押している間の右手のキーは、`space-layer`（数字）や `apple-keyboards-kana-symbol-layer`（記号）が先に受ける。

### 3-4. `apple-keyboards-tab-hold-to-option`

Tab をホールドで Option にする。200 ms 以上長押しすると Option になる。

hold-preferredで、200 ms 以内でも他のキーと組み合わさったときは Option にする。

内蔵キーボードと Magic Keyboard のみ適用。

注意: Tab を押し続けても Tab は連続で入力されない。

### 3-5. `chrome-split-view`

Chrome の分割ビューを `Cmd+D` で開く。Chrome でのみ適用。

| 操作            | 結果                       |
| ------------- | ------------------------ |
| `Cmd+D`       | 分割ビューを開き、右側を新しいタブにする     |
| `Cmd+Shift+D` | 分割ビューを開き、右側は「タブを選択」画面にする |

注意: Chrome 本来の `Cmd+D`（ブックマークに追加）は使えなくなる。

### 3-6. `chrome-img-width`

`<img>` タグを含む文章を選択して `Cmd+Ctrl+I` を押すと、選択した文章の中の `<img>` タグの width を 800 にし、height を消す。GitHub に貼った画像の大きさをそろえるために使う。Chrome でのみ適用。

### 3-7. 内蔵キーボードと Magic Keyboard の配列

これはルールではなく、`src/apple-keyboards-layout.ts` に書いたキーの付け替え。

内蔵キーボードと Magic Keyboard with Touch ID（Vendor ID 1452 / Product ID 666）を、右手が担当するアルファベットを 2 つ右のキーに移した US 配列として使う。左右の手の間が広がるので、肩を広げたまま打てる。修飾キーと一緒に押しても同じように変わる。

数字の段は付け替えない。JIS の `-` / `^` / `¥` のキーは、US 配列のまま `-` / `=` / なし（何も入力されない）になる。数字と記号は `space-layer` と `apple-keyboards-kana-symbol-layer` で入力するので、数字の段は使わない。

| 段 | JIS の印字 → 入力されるキー |
| - | - |
| Q の段 | `Y` → F15、`U` → F16、`I` → `Y`、`O` → `U`、`P` → `I`、`@` → `O`、`[` → `P` |
| A の段 | `H` → F17、`J` → F18、`K` → `H`、`L` → `J`、`;` → `K`、`:` → `L`、`]` → `-` |
| Z の段 | `N` → F19、`M` → F20、`,` → `N`、`.` → `M`、`/` → `,`、`_` → `.`、右 Shift → `/`（`apple-keyboards-slash-hold-to-shift`） |

アルファベットの真ん中の 6 つのキー（JIS の `Y` `U` `H` `J` `N` `M`）は、F15〜F20 にして、`apple-keyboards-center-macros` で明るさ・スクリーンショット・音量のキーにする。

表の記号のキーは、Shift と一緒に押すと US 配列で Shift と一緒に押したときの文字になる（たとえば `-` のキーは `_`）。

Cmd と一緒に押しても入れ替えるので、たとえば Ghostty では `Cmd+]`（印字）で文字を縮小できる（`Cmd+-` が送られる）。

`space-layer` と `apple-keyboards-kana-symbol-layer` の右手のキーも、この配列に合わせて 2 つ右にずれる。

さらに、印字がかなのキー（Space のすぐ右）を英数キーに、印字が右 Command のキーをかなキーにする。印字が右 Command のキーを押している間は `apple-keyboards-kana-symbol-layer` の記号レイヤーになり、タップするとかなに切り替わる。印字がかなのキーは英数キーになるので、左の英数キーと同じように `apple-keyboards-eisuu-hold-to-command` に当たる（タップで英数、長押しで左 Command）。

キーの付け替えは、Complex Modifications のルールではなく、内蔵キーボードと Magic Keyboard の Simple Modifications に書く（`npm run build` で `karabiner.json` に書き出す）。Simple Modifications はどのルールよりも先に当たるので、ほかのルールは付け替えたあとのキーを受け取る。たとえば記号レイヤーは、印字が右 Command のキーを「かなキー」として受け取る。そのため、ほかのルールはキーボードごとに受けるキーを変えなくてよい。

Karabiner の画面では、Simple Modifications のタブでデバイスを選ぶと付け替えを確かめられる。画面で変えても、`npm run build` を実行すると `src/apple-keyboards-layout.ts` のとおりに戻る。

### 3-8. `slack-disable-esc`

Slack が前面にあるときは、Esc キーを押しても何も起きないようにする。Esc でスレッドが閉じないようにするため。

Shift や Cmd と一緒に押したとき（たとえば `Shift+Esc` で全チャンネルを既読にする操作）は、そのまま使える。

`apple-keyboards-delete-layer` で左 Ctrl ＋ `-` を押したときの Esc も、このルールに渡るので出なくなる。

### 3-9. `shift-backspace-to-delete`

`Shift+Backspace` で、カーソルの右の 1 文字を消す（Delete forward）。

### 3-10. `obsidian-previous-tab`

Obsidian で `Cmd+[` を押すと、前のタブ（Obsidian の `Ctrl+Shift+Tab`）に移る。herdr で前のタブに移るキー（`Cmd+[`）とそろえるため。Obsidian でのみ適用。

Obsidian の設定で `Cmd+[` を割り当てずにこのルールで変えるのは、`Cmd+[` が Obsidian に届かないため。Karabiner は `Cmd+[` を正しく出していて、Slack などほかのアプリには届くが、Obsidian にだけは本体にも届かない。原因はわかっていない。

`Cmd+]`（次のタブ）は Obsidian に届くので、Obsidian の設定で割り当てている。

### 3-11. `magic-keyboard-disabled`

Magic Keyboard with Touch ID（Vendor ID 1452 / Product ID 666）のキーをすべて無効にする。Touch ID の指紋認証は使える。

通常のキー（`key_code`）と、音量や明るさなどのメディアキー（`consumer_key_code`）を何も入力しないキー（`vk_none`）に変える。ほかのルールより先に判定させるため、`src/stages.ts` の 1 段目の一番上に置く。

普段は OFF。`npm run build` を実行すると OFF に戻る。

注意: fn（地球儀）キーは `any` で指定できない種類のキーなので、無効にならない。

### 3-12. `chrome-arrow-tab-switch`

Chrome で `Cmd+↓` を押すと次のタブ（`Ctrl+Tab`）、`Cmd+↑` を押すと前のタブ（`Ctrl+Shift+Tab`）に移る。herdr でスペースを移るキー（`Cmd+↓` / `Cmd+↑`）とそろえるため。Chrome でのみ適用。

Space レイヤーの `Cmd+Space+D` / `Cmd+Space+E` でも同じようにタブを移る。`space-layer` が出した `Cmd+↓` / `Cmd+↑` がこのルールに渡るため。

注意: Chrome 本来の `Cmd+↓` / `Cmd+↑`（ページの一番下 / 一番上まで移る）は使えなくなる。

### 3-13. `macbook-keyboard-disabled`

MacBook のキーボードを掃除するときに、MacBook の内蔵キーボードのキーをすべて無効にする。Magic Keyboard には適用しない。

普段は OFF にしておく。掃除するときだけ、Karabiner-Elements の設定画面の Complex Modifications でこのルールを ON にし、終わったら OFF に戻す。内蔵キーボードが使えない間も、外付けのキーボード・トラックパッド・マウスで OFF に戻せる。

ほかのルールより先に判定させるため、`src/stages.ts` の 1 段目の一番上に置く。`npm run build` を実行すると OFF に戻る。

このルールだけは、Karabiner の画面に出る名前を `macbook-keyboard-disabled (💡Turn on only while cleaning)` にしている。掃除のときだけ ON にするルールだとわかるようにするため。ファイル名は `macbook-keyboard-disabled` のまま。

注意: fn（地球儀）キーは `any` で指定できない種類のキーなので、無効にならない。トラックパッドとマウスは無効にならない。

### 3-14. `ime-composing`

日本語の入力途中（変換が確定する前）かどうかを、変数 `ime_composing` に記録する。`space-layer` がこの変数を使う。

- 日本語入力でアルファベット・数字・記号を打つと 1 にする。`-` で打つ「ー」のように、数字や記号から入力を始めても入力途中になるため
- 日本語入力で `Ctrl+Backspace`（確定した文字を変換の途中に戻すキー）を押すと 1 にする。戻した変換の候補を Space で選ぶときに、英数に切り替わって確定してしまわないようにするため
- Enter・英数・かなキーを押すと 0 にする

ほかのルールが出したアルファベットや英数キーも見て記録するため、`src/stages.ts` の一番下の段に置く。

### 3-15. `chrome-zoom-in`

Chrome で `Cmd+Shift+-` を押すと、ページを拡大する（Chrome の拡大のキー `Cmd+=` を送る）。縮小は Chrome にもともとある `Cmd+-` なので、同じキーで拡大と縮小ができる。Chrome でのみ適用。Ghostty の `cmd+shift+minus` の設定と同じ使い方になる。

| 操作 | 結果 |
| - | - |
| `Cmd+-` | 縮小（Chrome にもともとあるショートカット） |
| `Cmd+Shift+-` | 拡大 |

内蔵キーボードと Magic Keyboard では、JIS の印字が `]` のキーが `-` になる（「3-7. 内蔵キーボードと Magic Keyboard の配列」）。

注意: Chrome で `Cmd+Shift+-` を押したときの本来の動きは使えなくなる。

### 3-16. `chrome-new-tab-in-group`

Chrome で新しいタブを開くときに、タブグループに入れるかどうかを選べるようにする。Chrome でのみ適用。

| 操作 | 今のタブがタブグループに入っているとき | 入っていないとき |
| - | - | - |
| `Cmd+T` | 今のタブのすぐ右に開き、同じタブグループに入れる | 今のタブのすぐ右に開く |
| `Cmd+Ctrl+T` | タブグループのすぐ右（グループの外）に開く | 今のタブのすぐ右に開く |

Karabiner は今のタブがタブグループに入っているかどうかを調べられないので、拡張機能 `chrome/new-tab-in-group` のショートカット（`Option+Shift+T` / `Option+Shift+Y`）を送り、タブを開く処理は拡張機能が行う。この拡張機能を読み込んでいないと、`Cmd+T` / `Cmd+Ctrl+T` で何も起きない。ショートカットは `chrome://extensions/shortcuts` で確かめられる。

### 3-17. `ime-disable-esc`

日本語の入力途中（`ime-composing` の変数 `ime_composing` が 1 のとき）に Esc を押しても、何も起きないようにする。IME が Esc で入力途中の文字をすべて消してしまうのを防ぐため。

Esc を押すと `ime_composing` を 0 に戻すので、続けてもう一度 Esc を押すと、その Esc はそのまま出る。`ime_composing` は、マウスのクリックで確定したときや、Backspace で入力途中の文字を全部消したときなどに 1 のまま残る。そのときに Esc がずっと使えなくならないようにするため。

`apple-keyboards-delete-layer` で左 Ctrl ＋ `-` を押したときの Esc も、このルールに渡る。

### 3-18. `apple-keyboards-kana-symbol-layer`

かなキーを押しながらキーを押すと記号になる。CLine46（`~/keyboards/cline46/zmk-config/config/CLine46.keymap` の `layer_2`）の記号レイヤーと同じ位置にしている。内蔵キーボードと Magic Keyboard のみ適用。

| 段 | キーと記号 |
| - | - |
| 上段 | `Q` → `'`、`W` → `"`、`E` → `=`、`R` → `^`、`T` → `~`、`Y` → `?`、`U` → `(`、`I` → `)`、`P` → `+` |
| 中段 | `A` → `@`、`S` → `*`、`D` → `$`、`F` → `/`、`G` → `` ` ``、`H` → `#`、`J` → `[`、`K` → `]`、`L` → `<`、L の右のキー → `>` |
| 下段 | `X` → `!`、`C` → `:`（Shift と一緒なら `;`）、`V` → `\|`、`B` → `\`、`N` → `&`、`M` → `%` |

位置は英語の呼び名の頭文字などで決めている（`A` は at、`S` は star、`D` は dollar、`X` は eXclamation、`C` は colon、`V` は vertical、`B` は backslash、`H` は hash、`N` は 'n（and）、`M` は mod、`P` は plus など）。

かなキーを単独でタップすると、かなに切り替える。

`C` で出す `:` / `;` は、下の段の `apple-keyboards-colon-first` を通るので、単独なら `:`、Shift と一緒なら `;` になる。

右手のキー（`U` `I` `P` `H` `J` `K` `N` `M`）は、配列に合わせて 2 つ右にずれる。表の文字は、そのキーを押したときに出るアルファベットのまま読めばよい。

注意: かなキーを押してから 0.125 秒以内にほかのキーを押すと、`space-layer` と同じように次のように判定する。

| 押したキー | 動き |
| - | - |
| レイヤーのキー（表のキー） | すぐには何も出さず、先に離したほうで決める。そのキーを先に離したら（かなキーはまだ押している）記号、かなキーを先に離したらかなとそのキーを順番に入力する。どちらも離す前にほかのキーを押したら、かなとそのキーを順番に入力する |
| それ以外のキー | 文章を速く打っているとみなして、かなとそのキーを順番に入力する |

そのため、かなキーを押してすぐに表のキーを押したときは、キーを押し続けても記号は連続で出ない。連続で出したいときは、かなキーを押してから少し待ってからキーを押す。

注意: 表にないキーを押したときは、そのキーをそのまま出す。

### 3-19. `slack-arrow-channel-switch`

Slack でサイドバーのチャンネルや DM を `Cmd+↓` / `Cmd+↑` で移る。herdr でスペースを移るキー（`Cmd+↓` / `Cmd+↑`）や `chrome-arrow-tab-switch` とそろえるため。Slack でのみ適用。

| 操作 | 結果 | Slack に送るキー |
| - | - | - |
| `Cmd+↓` / `Cmd+↑` | 次 / 前のチャンネルや DM | `Option+↓` / `Option+↑` |
| `Cmd+Shift+↓` / `Cmd+Shift+↑` | 次 / 前の未読のチャンネルや DM | `Option+Shift+↓` / `Option+Shift+↑` |

Space レイヤーの `Cmd+Space+D` / `Cmd+Space+E` でも同じようにチャンネルを移る。`space-layer` が出した `Cmd+↓` / `Cmd+↑` がこのルールに渡るため。

注意: Slack のメッセージ入力欄での本来の `Cmd+↓` / `Cmd+↑`（文章の末尾 / 先頭にカーソルを移す）と、`Cmd+Shift+↓` / `Cmd+Shift+↑`（末尾 / 先頭まで選択する）は使えなくなる。

### 3-20. `apple-keyboards-slash-hold-to-shift`

右 Shift をタップすると `/` を入力する。200 ms 以上長押しするか、ほかのキーと一緒に押すと右 Shift になる。配列の付け替えで、右 Shift の位置に `/` を置いたため。内蔵キーボードと Magic Keyboard のみ適用。

左 Shift を押しながらタップすると `?` になる。

### 3-21. `apple-keyboards-eisuu-hold-to-command`

英数キーをタップすると英数に切り替える。200 ms 以上長押しするか、ほかのキーと一緒に押すと左 Command になる。

hold-preferredで、200 ms 以内でも他のキーと組み合わさったときは Command にする。

内蔵キーボードと Magic Keyboard のみ適用。

配列の付け替えで、Space の右のキー（JIS の印字はかな）も英数キーにしているので、このルールに当たる。

### 3-22. `apple-keyboards-colon-first`

記号レイヤー（`apple-keyboards-kana-symbol-layer`）の `C` で出す `;` を、文字を打つときだけ `:` を先にする。Cmd・Ctrl・Option と一緒に押したときは US 配列の `;` のキーのまま送るので、ショートカットはアプリの説明どおりのキーで使える。内蔵キーボードと Magic Keyboard のみ適用。

| 押し方（かなキー ＋ `C`） | 入力されるもの |
| - | - |
| 単独 | `:` |
| `Shift` と一緒 | `;` |
| `Cmd` と一緒 | `Cmd+;` |
| `Cmd+Shift` と一緒 | `Cmd+Shift+;`（= `Cmd+:`） |

記号レイヤーが出した `;` を受けるために、`src/stages.ts` の 2 段目に置く。

### 3-23. `apple-keyboards-home-row-mods`

ホームポジションの 8 つのキーを、長押しで修飾キーにする（home row mods）。タップすると、そのキーの文字になる。内蔵キーボードと Magic Keyboard のみ適用。

| 修飾キー | 左手 | 右手 |
| - | - | - |
| Cmd | `F` | `J` |
| Ctrl | `D` | `K` |
| Option | `S` | `L` |
| Shift | `A` | `-`（L の右のキー。JIS の印字は `]`） |

左右とも、人差し指から Cmd・Ctrl・Option・Shift の順に並べている。

修飾キーになるかどうかの決め方は、Shift とそれ以外でちがう。

| 押し方 | Cmd・Ctrl・Option（`F` `D` `S` / `J` `K` `L`） | Shift（`A` / `-`） |
| - | - | - |
| ほかのキーを押さずに 0.2 秒押し続ける | 修飾キーになる | 修飾キーになる |
| 0.2 秒たつ前に離す | 文字を入力する（離したときに出る） | 文字を入力する（離したときに出る） |
| 0.2 秒以内に反対の手のキーを押して、そのキーを先に離す | 修飾キー ＋ そのキー | 2 つの文字を順番に入力する |
| 0.2 秒以内に反対の手のキーを押して、修飾キーのキーを先に離す | 2 つの文字を順番に入力する（ka や ja を速く打ったとき） | 2 つの文字を順番に入力する |
| 0.2 秒以内に反対の手のキーを押して、両方押したまま 0.2 秒たつ | 修飾キー ＋ そのキー | 2 つの文字を順番に入力する |
| 0.2 秒以内に反対の手のキーを押して、離す前にさらにほかのキーを押す | 文章を打っているとみなして、2 つの文字を先に入力する | 2 つの文字を順番に入力する |
| 0.2 秒以内に同じ手のキーや、下の表にないキーを押す | 文章を打っているとみなして、文字を先に入力する | 文章を打っているとみなして、文字を先に入力する |

Cmd・Ctrl・Option は、ZMK の balanced と同じ考え方で、反対の手のキーを包むように押したら（そのキーを先に離したら）修飾キーにする。たとえば `J` を押したまま `C` を押して離すと、待たずに `Cmd+C` になる。一度「修飾キー ＋ キー」になったら、修飾キーのキーを離すまで、反対の手のキーはすぐに修飾キーと一緒に出る。たとえば `J` を押したまま `C`、`V` と押すと、`Cmd+C`、`Cmd+V` になる。

Shift は、ZMK の tap-preferred と同じ考え方で、押している時間だけで決める。`ai` のように `A` のすぐあとに `I` を打つとき、小指の `A` を離すのが遅れて `Shift+I` になり、日本語入力中にアルファベットが出てしまうことが多かったため。大文字を打つときは、`A` か `-` を少し押してから文字を押す。

反対の手のキーとして組み合わせるのは、次のキー。

| 修飾キーのキー | 組み合わせるキー |
| - | - |
| 左手（`S` `D` `F`） | `Y` `U` `I` `O` `P` `H` `J` `K` `L` `-` `N` `M` `,` `.` Enter |
| 右手（`J` `K` `L`） | `Q` `W` `E` `R` `T` `A` `S` `D` `F` `G` `Z` `X` `C` `V` `B` Tab |

同じ手のキーと組み合わせないのは、`sa` や `da` のように、同じ手で続けて打つ文字を修飾キーとまちがえないため。同じ手のキーと組み合わせたいときは、修飾キーのキーを 0.2 秒以上押して修飾キーにしてから押す。たとえば `F` を長押ししてから `A` を押すと `Cmd+A` になる。

ほかの修飾キー（Cmd・Ctrl・Option・Shift）を押しているときは、0.2 秒を待たずに、押した瞬間から修飾キーにする。0.2 秒以内にほかのキーを押さずに離したときだけ、文字を出す。修飾キーを押している間は文章を打っていないので、すぐに修飾キーにしても打ちまちがいにならない。

| 押し方 | 結果 |
| - | - |
| `J` を 0.2 秒以上押して Cmd にしてから、`-` を押しながら `T` | `Cmd+Shift+T` |
| `J` を 0.2 秒以上押して Cmd にしてから、`-` をタップ | `Cmd+-`（`-` を離したときに出る） |
| `F` を 0.2 秒以上押して Cmd にしてから、`A` をタップ | `Cmd+A`（`A` を離したときに出る） |
| 英数キー（長押しで Cmd）を押しながら `F` をタップ | `Cmd+F`（`F` を離したときに出る） |
| Cmd を押しながら `A` を 0.2 秒以上押して、ほかのキーを押さずに離す | 何も出ない |

`J` と `-` をすばやく同時に押しても、`Cmd+Shift` にはならない（`j` と `-` が入力される）。片方を 0.2 秒以上押して修飾キーにしてから、もう片方を押す。

注意: 文字はキーを押したときではなく、離したとき（またはその前に次のキーを押したとき）に出る。キーを押し続けても、文字は連続で入力されない。Cmd などを押しながらタップしたときも同じで、たとえば `Cmd+-` を押し続けても連続では縮小しない。

注意: 判定の途中に、修飾キーやタップで動きが変わるキー（右 Shift・Tab・英数など）を押したときは、文字を先に出してから、そのキーを付け替える前のキーのまま出す。そのため、タップしたときの動き（右 Shift の `/` など）は起きない。たとえば `a` を打って、`A` を離す前に右 Shift をタップしても `/` は出ない。ほかのルールより先にキーを受けて文字を先に出さないと、文字が大文字やショートカットになってしまうため、`src/stages.ts` の 1 段目で、`apple-keyboards-delete-layer` のすぐ下に置いている。

Space やかなキー、左 Ctrl（削除レイヤー）を押している間のキーは、`space-layer`・`apple-keyboards-kana-symbol-layer`・`apple-keyboards-delete-layer` が先に受ける。

`apple-keyboards-tab-hold-to-option`（Tab の長押しで Option）と `apple-keyboards-eisuu-hold-to-command`（英数キーの長押しで Cmd）は、そのまま残している。

### 3-24. `apple-keyboards-center-macros`

アルファベットの真ん中にある 6 つのキーを、画面の明るさ・スクリーンショット・音量のキーにする。内蔵キーボードと Magic Keyboard のみ適用。

| 段 | 左のキー | 右のキー |
| - | - | - |
| 上（T と Y の間。JIS の `Y` `U`） | 画面を暗くする | 画面を明るくする |
| 真ん中（G と H の間。JIS の `H` `J`） | Shottr のスクリーンショット（`Cmd+Shift+2`） | macOS のスクリーンショット（`Cmd+Ctrl+Shift+4`。範囲を選んでクリップボードにコピーする） |
| 下（B と N の間。JIS の `N` `M`） | 音量を下げる | 音量を上げる |

覚え方は「画面のことは上、音のことは下」。どの段も左が −、右が ＋。

下の段の 2 つのキーを同時に押すと、ミュートを切り替える。「同時」は、Karabiner の初期設定で 2 つのキーを 50 ms 以内に押すこと。

注意: 下の段のキーを 1 つだけ押したときは、同時押しかどうかを判定するために、音量が変わるのが少し（最大 50 ms）遅れる。

配列の付け替え（「3-7. 内蔵キーボードと Magic Keyboard の配列」）で、これらのキーをいったん F15〜F20 にしてから、このルールで送るキーに変える。右手のアルファベットを 2 つ右にずらしているので、たとえば JIS の `H` のキーをルールで直接受けると、`H` が出るキー（JIS の `K`）と区別できないため。
