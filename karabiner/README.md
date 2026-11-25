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
- `src/keyboard-layouts.ts`
	- 1 段目のルールで、キーボードごとに変える必要があるものをまとめた場所。1 段目のルールは物理キーを受け取り、出したキーは 2 段目の配列のルール（`macbook-keyboard-custom-us-layout` と `magic-keyboard-wide-layout`）を通るため
	- 配列のルールの「物理キー → US 配列のキー」の一覧から、「配列のルールを通ったあとに、あるキーになる物理キー」を求める。配列のルールにキーの入れ替えを足せば、1 段目のルールもそれに合わせて変わる
- `karabiner.json`
	- 実際に karabiner が読み込む設定ファイル
	- Complex Modifications のルールは `npm run build` で作り直すので、直接編集しない。デバイスの設定など、ほかの部分は Karabiner の画面で変えてよい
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
	- `chrome-` や `slack-` ：そのアプリが前面にあるときだけ

### 1-3. ルールのつなぎ方

Karabiner-Elements は、あるルールが出したキーをほかのルールに通さない。そのため、`src/pipe.ts` の `pipe()` が、前の段のルールが出したキーを次の段のルールに通した結果を `npm run build` のときに計算して、1 つのルールにまとめる。

各ルールは、ほかのルールのことを書かずに「このキーが来たらこのキーを出す」だけを書く。どのルールの出力をどのルールに渡すかは、`src/stages.ts` に並べる順番だけで決める。

- 上の段のルールが出したキーは、下の段のルールに渡る
- 同じ段に並べたルールは、上にあるものが先に判定され、お互いの出力は受け取らない
- 1 段目は物理キーを受け取る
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
| `space-layer` | Space 長押しで矢印・削除レイヤー。タップで Space ＋ 英数 |
| `apple-keyboards-kana-symbol-layer` | かな長押しで記号レイヤー。タップでかな |
| `apple-keyboards-fn-to-option` | fn（地球儀）キー → 右 Option |
| `apple-keyboards-ctrl-tap-to-esc` | 左 Ctrl タップ → Esc |
| `apple-keyboards-tab-hold-to-option` | Tab ホールド → 左 Option |
| `apple-keyboards-eisuu-hold-to-command` | 英数ホールド → 左 Command |
| `chrome-split-view` | Chrome で `Cmd+D` → 分割ビュー |
| `chrome-img-width` | Chrome で `Cmd+Ctrl+I` → `<img>` の width を 800 に |
| `chrome-arrow-tab-switch` | Chrome で `Cmd+↓` / `Cmd+↑` → 次 / 前のタブ |
| `chrome-zoom-in` | Chrome で `Cmd+Shift+-` → 拡大 |
| `chrome-new-tab-in-group` | Chrome で `Cmd+T` / `Cmd+Ctrl+T` → タブグループの中 / 外に新しいタブ |
| `macbook-keyboard-custom-us-layout` | 内蔵の JIS キーボードを、少し手を加えた US 配列として使う |
| `macbook-keyboard-wide-layout` | ON にすると、内蔵キーボードを Magic Keyboard と同じ `magic-keyboard-wide-layout` で使う。Karabiner の画面で都度 ON / OFF する |
| `magic-keyboard-wide-layout` | Magic Keyboard を、右手のアルファベットを 2 つ右にずらした US 配列として使う |
| `magic-keyboard-slash-hold-to-shift` | Magic Keyboard の右 Shift をタップで `/`、ホールドで右 Shift |
| `magic-keyboard-right-command-tap-to-eisuu` | Magic Keyboard の右 Command タップ → 英数 |
| `magic-keyboard-eisuu-disabled` | Magic Keyboard の左の英数キーを無効化。右 Command で英数に切り替える練習用 |
| `slack-disable-esc` | Slack で Esc を無効にする |
| `slack-arrow-channel-switch` | Slack で `Cmd+↓` / `Cmd+↑` → 次 / 前のチャンネル。Shift も押すと未読のチャンネルだけ |
| `shift-backspace-to-delete` | `Shift+Backspace` → Delete forward |
| `ctrl-emacs` | Ctrl + H/D/F/B/N/P/A/E/U → Emacs 風の移動・削除 |
| `ime-composing` | 日本語の入力途中かどうかを変数 `ime_composing` に記録する |
| `ime-disable-esc` | 日本語の入力途中に Esc を押しても文字が消えないようにする |

## 3. 各ルールの使い方

前提として、外付けキーボードとの互換性を保つために、**仮想キーボードは ANSI（US 配列）にしている。** 

内蔵キーボードと Magic Keyboard は JIS 配列だが、印字どおりの記号には直さず、US 配列として使っている。内蔵キーボードは `macbook-keyboard-custom-us-layout`、Magic Keyboard は右手のアルファベットを 2 つ右にずらした `magic-keyboard-wide-layout` を使う。

`apple-keyboards-` で始まるルールは、内蔵キーボードと Magic Keyboard with Touch ID（Vendor ID 1452 / Product ID 666）に適用する。`macbook-keyboard-` で始まるルールは内蔵キーボードだけ、`magic-keyboard-` で始まるルールは Magic Keyboard だけに適用する。

`magic-keyboard-disabled` を ON にしたときは、Magic Keyboard のキーが先に無効になるので、Magic Keyboard ではほかのルールは動かない。

### 3-1. `space-layer`

Space を押しながら左手のキーを押すとカーソル移動や削除、右手のキーを押すと数字になる。

| 操作                            | 結果                                               |
| ----------------------------- | ------------------------------------------------ |
| Space を単独でタップ                 | Space を入力し、英数に切り替える。日本語の入力途中（変換が確定する前）は英数に切り替えない |
| Space を素早く 2 回押して、2 回目を長押し    | Space が連続で入力される                                  |
| Space + `E` / `S` / `D` / `F` | ↑ / ← / ↓ / →                                    |
| Space + `A` / `G`             | 行頭 / 行末（`Cmd+←` / `Cmd+→`）                       |
| Space + `W` / `R`             | 1 単語左 / 右（`Option+←` / `Option+→`）               |
| Space + `Q`                   | カーソルの左の 1 単語を削除（`Option+Delete`）                 |
| Space + `T`                   | カーソルの右の 1 文字を削除（`Delete forward`）                |
| Space + `H` / `J` / `K` / `L` / L の右のキー | `0` / `1` / `2` / `3` / `4`                 |
| Space + `Y` / `U` / `I` / `O` / `P` | `5` / `6` / `7` / `8` / `9`                 |

L の右のキーは、内蔵キーボードでは `-` が出るキー（JIS の印字は `;`）。

Magic Keyboard では、右手のキーを `magic-keyboard-wide-layout` に合わせて 2 つ右にずらす。たとえば `0` は `H` が出るキー（JIS の印字は `K`）、`4` は `-` が出るキー（JIS の印字は `]`）になる。

数字は下の段のルールにも渡るので、Space と一緒に Shift を押すと、Shift と数字を押したときの記号になる。たとえば Space + Shift + `K` を押すと `@` になる。

注意: Space を押してから 0.125 秒以内にほかのキーを押すと、次のように判定する。

| 押したキー | 判定 |
| - | - |
| レイヤーのキー（表のキー） | すぐには何も出さず、先に離したほうで決める。そのキーを先に離したら（Space はまだ押している）レイヤーのキー、Space を先に離したら Space とそのキーを順番に入力する。どちらも離す前にほかのキーを押したら、Space とそのキーを順番に入力する |
| それ以外のキー | 文章を速く打っているとみなして、Space とそのキーを順番に入力する |

そのため、Space を押してすぐにレイヤーのキーを押したときは、キーを押し続けても ← などは連続で出ない。連続で出したいときは、Space を押してから少し待ってからキーを押す。

日本語の入力途中かどうかは、`ime-composing` が記録する変数 `ime_composing` で判断している。Space を単独で押したときは、この変数が 0 のときだけ英数に切り替える。

Space を押している間に、レイヤーのキー以外のキーを押したときは、そのキーをそのまま出す。そのキーは下の段のルールにも渡るので、たとえば Space を押しながら内蔵キーボードの `]` のキーを押しても、`macbook-keyboard-custom-us-layout` によって `` ` `` になる。

### 3-2. `apple-keyboards-fn-to-option`

fn（地球儀）キーを右 Option にする。内蔵キーボードと Magic Keyboard のみ適用。

### 3-3. `apple-keyboards-ctrl-tap-to-esc`

左 Ctrl をタップで Esc にする。200 ms 以上長押しすると Ctrl になる。

hold-preferredで、200 ms 以内でも他のキーと組み合わさったときは Ctrl にする。

内蔵キーボードと Magic Keyboard のみ適用。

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

### 3-7. `macbook-keyboard-custom-us-layout`

内蔵キーボードを、印字を直さずに US 配列として使う。US 配列から少しだけ手を加えている。

次のキーだけを変えて、ほかは US 配列の同じ位置のキーのままにする。修飾キーと一緒に押しても同じように変わる。

数字のキーは JIS の印字どおりの数字のまま使う。

| 押すキー（JIS の印字） | US 配列のどのキーとして扱うか |
| - | - |
| `-` | `'` / `"` |
| `¥` | `\` / `\|` |
| `]` | `` ` `` / `~` |
| `;` | `-` / `_` |
| `:` | `;` / `:` |

さらに、JIS の `:` のキーは、文字を打つときだけ `:` を先にする。Cmd・Ctrl・Option と一緒に押したときは US 配列の `;` のキーのまま送るので、ショートカットはアプリの説明どおりのキーで使える。

| 押し方（JIS の `:` のキー） | 入力されるもの |
| - | - |
| 単独 | `:` |
| `Shift` と一緒 | `;` |
| `Cmd` と一緒 | `Cmd+;` |
| `Cmd+Shift` と一緒 | `Cmd+Shift+;`（= `Cmd+:`） |

ほかのキーは US 配列の同じ位置のキーとして扱う。たとえば `^` のキーは `=` / `+`、`@` のキーは `[` / `{`、`[` のキーは `]` / `}` になる。`_` のキーには何も割り当てていない。

Cmd と一緒に押しても入れ替えるので、たとえば Ghostty では `Cmd+;`（印字）で文字を縮小できる（`Cmd+-` が送られる）。

### 3-8. `slack-disable-esc`

Slack が前面にあるときは、Esc キーを押しても何も起きないようにする。Esc でスレッドが閉じないようにするため。

Shift や Cmd と一緒に押したとき（たとえば `Shift+Esc` で全チャンネルを既読にする操作）は、そのまま使える。

`apple-keyboards-ctrl-tap-to-esc` で左 Ctrl をタップしたときの Esc も、このルールに渡るので出なくなる。

### 3-9. `shift-backspace-to-delete`

`Shift+Backspace` で、カーソルの右の 1 文字を消す（Delete forward）。

### 3-10. `ctrl-emacs`

左 Ctrl を押しながらキーを押すと、矢印キーや削除キーになる。

| 操作                  | 結果                                     | Shift も押したとき |
| ------------------- | -------------------------------------- | ------------ |
| `Ctrl+H`            | Backspace                              |              |
| `Ctrl+D`            | Delete（カーソルの右の 1 文字を消す）                |              |
| `Ctrl+F` / `Ctrl+B` | → / ←                                  | 1 文字ずつ選択     |
| `Ctrl+N` / `Ctrl+P` | ↓ / ↑                                  | 1 行ずつ選択      |
| `Ctrl+A` / `Ctrl+E` | 行頭 / 行末（`Cmd+←` / `Cmd+→`）             | 行頭 / 行末まで選択  |
| `Ctrl+U`            | 行頭までを消す（`Cmd+Backspace`）               |              |

注意： vim では cmd をうまく認識してくれないため、 ctrl A/E/U はうまくうごかない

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

- 日本語入力でアルファベットを打つと 1 にする
- 日本語入力で `Ctrl+Backspace`（確定した文字を変換の途中に戻すキー）を押すと 1 にする。戻した変換の候補を Space で選ぶときに、英数に切り替わって確定してしまわないようにするため
- Enter・英数・かなキーを押すと 0 にする

ほかのルールが出したアルファベットや英数キーも見て記録するため、`src/stages.ts` の一番下の段に置く。

### 3-15. `chrome-zoom-in`

Chrome で `Cmd+Shift+-` を押すと、ページを拡大する（Chrome の拡大のキー `Cmd+=` を送る）。縮小は Chrome にもともとある `Cmd+-` なので、同じキーで拡大と縮小ができる。Chrome でのみ適用。Ghostty の `cmd+shift+minus` の設定と同じ使い方になる。

| 操作 | 結果 |
| - | - |
| `Cmd+-` | 縮小（Chrome にもともとあるショートカット） |
| `Cmd+Shift+-` | 拡大 |

内蔵キーボードでは JIS の印字が `;` のキー（`macbook-keyboard-custom-us-layout`）、Magic Keyboard では JIS の印字が `]` のキー（`magic-keyboard-wide-layout`）が `-` になる。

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

`apple-keyboards-ctrl-tap-to-esc` で左 Ctrl をタップしたときの Esc も、このルールに渡る。

### 3-18. `apple-keyboards-kana-symbol-layer`

かなキーを押しながらキーを押すと記号になる。CLine46（`~/keyboards/cline46/zmk-config/config/CLine46.keymap` の `layer_2`）の記号レイヤーと同じ位置にしている。内蔵キーボードと Magic Keyboard のみ適用。

| 段 | キーと記号 |
| - | - |
| 上段 | `Q` → `'`、`W` → `"`、`E` → `=`、`R` → `^`、`T` → `~`、`U` → `(`、`I` → `)`、`P` → `+` |
| 中段 | `A` → `@`、`S` → `*`、`D` → `$`、`G` → `` ` ``、`H` → `#`、`J` → `[`、`K` → `]` |
| 下段 | `X` → `!`、`C` → `:`（Shift と一緒なら `;`）、`V` → `\|`、`B` → `\`、`N` → `&`、`M` → `%` |

位置は英語の呼び名の頭文字などで決めている（`A` は at、`S` は star、`D` は dollar、`X` は eXclamation、`C` は colon、`V` は vertical、`B` は backslash、`H` は hash、`N` は 'n（and）、`M` は mod、`P` は plus など）。

かなキーを単独でタップすると、かなに切り替える。

記号は下の段の `macbook-keyboard-custom-us-layout` と `magic-keyboard-wide-layout` を通るので、キーを入れ替えたあとに表のとおりの記号になるキーを出している。`C` で出す `:` / `;` も、下の段で `;` / `:` を出すキーと同じ動きになる。

Magic Keyboard では、右手のキー（`U` `I` `P` `H` `J` `K` `N` `M`）を `magic-keyboard-wide-layout` に合わせて 2 つ右にずらす。表の文字は、そのキーを押したときに出るアルファベットのまま読めばよい。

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

### 3-20. `magic-keyboard-wide-layout`

Magic Keyboard with Touch ID（Vendor ID 1452 / Product ID 666）を、右手が担当するアルファベットを 2 つ右のキーに移した US 配列として使う。左右の手の間が広がるので、肩を広げたまま打てる。修飾キーと一緒に押しても同じように変わる。

| JIS の印字 | 数字の段 |
| - | - |
| `-` / `^` / `¥` | `=` / なし / なし |

| 段 | JIS の印字 → 入力されるキー |
| - | - |
| Q の段 | `Y` → `'`、`U` → `` ` ``、`I` → `Y`、`O` → `U`、`P` → `I`、`@` → `O`、`[` → `P` |
| A の段 | `H` → `[`、`J` → `]`、`K` → `H`、`L` → `J`、`;` → `K`、`:` → `L`、`]` → `-` |
| Z の段 | `N` → `\`、`M` → `;`、`,` → `N`、`.` → `M`、`/` → `,`、`_` → `.`、右 Shift → `/`（`magic-keyboard-slash-hold-to-shift`） |

表のキーはどれも、Shift と一緒に押すと US 配列で Shift と一緒に押したときの文字になる（たとえば `'` のキーは `"`）。`^` と `¥` のキーは何も入力しない。

JIS の `M` のキーは、`macbook-keyboard-custom-us-layout` の JIS の `:` のキーと同じように、文字を打つときだけ `:` を先にする（単独で `:`、Shift と一緒で `;`）。

`space-layer` と `apple-keyboards-kana-symbol-layer` の右手のキーも、この配列に合わせて 2 つ右にずらしている。

さらに、かなキーと右 Command を入れ替える。印字が右 Command のキーを押している間は `apple-keyboards-kana-symbol-layer` の記号レイヤーになり、タップするとかなに切り替わる。印字がかなのキーは右 Command になる（タップで英数。`magic-keyboard-right-command-tap-to-eisuu`）。

記号レイヤーなど 1 段目のルールは、`src/keyboard-layouts.ts` を使って、この入れ替えに合わせた物理キーで受ける。

### 3-21. `magic-keyboard-slash-hold-to-shift`

Magic Keyboard の右 Shift をタップすると `/` を入力する。200 ms 以上長押しするか、ほかのキーと一緒に押すと右 Shift になる。`magic-keyboard-wide-layout` で右 Shift の位置に `/` を置いたため。

左 Shift を押しながらタップすると `?` になる。

### 3-22. `apple-keyboards-eisuu-hold-to-command`

英数キーをタップすると英数に切り替える。200 ms 以上長押しするか、ほかのキーと一緒に押すと左 Command になる。

hold-preferredで、200 ms 以内でも他のキーと組み合わさったときは Command にする。

内蔵キーボードと Magic Keyboard のみ適用。

### 3-23. `magic-keyboard-right-command-tap-to-eisuu`

Magic Keyboard の右 Command をタップすると、英数に切り替える。200 ms 以上長押しするか、ほかのキーと一緒に押すと右 Command になる。

`magic-keyboard-wide-layout` でかなキーと右 Command を入れ替えているので、実際に押すのは印字がかなのキー。印字が右 Command のキーはかなキーとして記号レイヤー（タップでかな）になる。英数とかなの切り替えが右手だけで済む。

hold-preferredで、200 ms 以内でも他のキーと組み合わさったときは Command にする。

### 3-24. `magic-keyboard-eisuu-disabled`

Magic Keyboard の左の英数キーを無効にする。タップしても英数に切り替わらず、長押ししても左 Command にならない。英数への切り替えを、右 Command のタップ（`magic-keyboard-right-command-tap-to-eisuu`）だけで行う練習のため。

Space やかなを押している間も無効にするため、`src/stages.ts` の 1 段目で `space-layer` より上に置く。

普段は ON。やめたいときは Karabiner の画面で OFF にする。`npm run build` を実行すると ON に戻る。

`macbook-keyboard-wide-layout` を ON にしても、内蔵キーボードの英数キーは無効にならない。

### 3-25. `macbook-keyboard-wide-layout`

ON にすると、内蔵キーボードを Magic Keyboard とまったく同じ動きにする。`macbook-keyboard-custom-us-layout` の代わりに `magic-keyboard-wide-layout` の配列になり、`space-layer` や記号レイヤーの右手のキー、右 Shift の `/`、かなキーと右 Command の入れ替えなども Magic Keyboard と同じになる。

普段は OFF。切り替えたいときに Karabiner の画面の Complex Modifications で ON / OFF する。`npm run build` を実行すると OFF に戻る。

| このルール | 内蔵キーボードの配列 |
| - | - |
| OFF | `macbook-keyboard-custom-us-layout` |
| ON | `magic-keyboard-wide-layout` |

`macbook-keyboard-custom-us-layout` は画面で OFF にしなくてよい。このルールを ON にすると、このルールが先に判定されるので、`macbook-keyboard-custom-us-layout` は内蔵キーボードでは使われなくなる。

配列のルールは 2 段目にあるので、画面で ON / OFF を切り替えられない（「1-3. ルールのつなぎ方」）。そのため、`npm run build` のときに、`pipe()` でつないだあとの全部のルールから Magic Keyboard で動くものを集めて、内蔵キーボードで動くように書き換えたものを 1 つのルールにしている。ルールのソースは書かず、`src/rules/macbook-keyboard-wide-layout.ts` がこの書き換えをする。Magic Keyboard のルールを追加・変更すれば、このルールも合わせて変わる。

`magic-keyboard-eisuu-disabled` だけは、Magic Keyboard の練習用なので内蔵キーボードには使わない。

`macbook-keyboard-disabled` はこのルールより先に判定されるので、ON にしていても掃除のときにキーを無効にできる。

`npm test` で、このルールを ON にしたときの内蔵キーボードの動きが、Magic Keyboard の動きと同じになるかを確かめられる。

注意: Karabiner に書き出すルールが Magic Keyboard の分だけ増えるので、`karabiner.json` が大きくなる（約 6 MB から約 9.5 MB）。
