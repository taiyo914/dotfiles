# dotfiles

マシン共通の設定ファイルの実体をここに置き、各所からシンボリックリンクで参照する。

public リポジトリなので、 **機密情報や業務に関わる情報は絶対に入れない**。

マシン依存を避けるため、ホームディレクトリのパスは直接書かず、`$HOME` や `$DOTFILES` を使う。

## 1. 設定ファイル一覧

| 項目        | ファイル                   | リンク先                                                   |
| ----------- | -------------------------- | ---------------------------------------------------------- |
| zsh         | `zsh/.zshrc`               | `~/.zshrc`                                                 |
|             | `zsh/.zprofile`            | `~/.zprofile`                                              |
| Claude Code | `claude/settings.json`     | `~/.claude/settings.json`                                  |
|             | `claude/CLAUDE.md`         | `~/.claude/CLAUDE.md`                                      |
|             | `claude/scripts/`          | `~/.claude/scripts`                                        |
|             | `claude/hooks/`            | `~/.claude/hooks`                                          |
|             | `claude/keybindings.json`  | `~/.claude/keybindings.json`                               |
|             | `claude/skills/`           | `~/.claude/skills`                                         |
|             | `claude/commands/`         | `~/.claude/commands`                                       |
|             | `claude/mods/`             | `~/.claude/mods`                                           |
| VS Code     | `vscode/settings.json`     | `~/Library/Application Support/Code/User/settings.json`    |
|             | `vscode/keybindings.json`  | `~/Library/Application Support/Code/User/keybindings.json` |
|             | `vscode/tasks.json`        | `~/Library/Application Support/Code/User/tasks.json`       |
| Git         | `git/`                     | `~/.config/git`                                            |
| Ghossty     | `ghostty/config`           | `~/.config/ghostty/config`                                 |
| Starship    | `starship/starship.toml`   | `~/.config/starship.toml`                                  |
| HammerSpoon | `hammerspoon/`             | `~/.hammerspoon`                                           |
| Neovim      | `nvim/`                    | `~/.config/nvim`                                           |
| Lazygit     | `lazygit/config.yml`       | `~/Library/Application Support/lazygit/config.yml`         |
| Herdr       | `herdr/config.toml`        | `~/.config/herdr/config.toml`                              |
| ov          | `ov/config.yaml`           | `~/.config/ov/config.yaml`                                 |
| Karabiner   | `karabiner/`               | `~/.config/karabiner`                                      |
| Obsidian    | `obsidian/plugins/*/`      | `~/vault/.obsidian/plugins/*/`                             |
|             | `obsidian/snippets/`       | `~/vault/.obsidian/snippets`                               |
|             | `obsidian/appearance.json` | `~/vault/.obsidian/appearance.json`                        |
|             | `obsidian/hotkeys.json`    | `~/vault/.obsidian/hotkeys.json`                           |

## 2. dotfiles-local

公開できない、またはそのマシンでしか使わない設定は `~/dotfiles-local` に置く。

次の2つは `~/dotfiles-local` を読み込む。

- zsh
  - `zsh/.zshrc` の一番下で `~/dotfiles-local/zsh/local.zsh` を読み込んでいる。
- git
  - `git/config` の一番下で `~/dotfiles-local/git/local.config` を include している。

> **Claude Codeのグローバル設定について**
>
> Claude Code のグローバルの設定ファイル `~/.claude/settings.json` は、別の設定ファイルを読み込んだり継承したりする仕組みを持っていない。そこで、そのマシン特有の設定は各プロジェクトの `.claude/settings.local.json` に書くことにする。ただし、これだと claude を使うすべてのプロジェクトで同じ設定を書かなければいけないので、あくまで暫定的な対応。プロジェクトの数が増えてきてきたらまた考える。

## 3. ツールのインストール

新しいマシンでは、最初にツールを入れる。

### 3-1. dotfiles と dotfiles-local を用意する

dotfiles をホームディレクトリ直下に clone する。

```bash
git clone git@github.com:taiyo914/dotfiles.git ~/dotfiles
```

dotfiles-local は `~/dotfiles-local` に置く。別のリポジトリの中にある場合は、そこから `~/dotfiles-local` へシンボリックリンクを貼る。

### 3-2. Homebrew でインストール

https://brew.sh/ja/

コマンドラインのツールとフォントは Homebrew で入れる。入れるものは `Brewfile` に書いてある。

| ツール                  | リンク                                               |
| ----------------------- | ---------------------------------------------------- |
| Starship                | https://starship.rs/ja-jp/                           |
| Neovim                  | https://neovim.io/                                   |
| tree-sitter-cli         | https://tree-sitter.github.io                        |
| GitHub CLI              | https://cli.github.com/                              |
| herdr                   | https://herdr.dev                                    |
| direnv                  | https://direnv.net/                                  |
| mise                    | https://mise.jdx.dev/                                |
| terminal-notifier       | https://github.com/julienXX/terminal-notifier        |
| fzf                     | https://github.com/junegunn/fzf                      |
| eza                     | https://github.com/eza-community/eza                 |
| bat                     | https://github.com/sharkdp/bat                       |
| fd                      | https://github.com/sharkdp/fd                        |
| ripgrep                 | https://github.com/BurntSushi/ripgrep                |
| ast-grep                | https://ast-grep.github.io/                          |
| jq                      | https://github.com/jqlang/jq                         |
| yq                      | https://github.com/mikefarah/yq                      |
| ov                      | https://github.com/noborus/ov                        |
| lazygit                 | https://github.com/jesseduffield/lazygit             |
| lazydocker              | https://github.com/jesseduffield/lazydocker          |
| ImageMagick             | https://imagemagick.org/                             |
| zsh-autosuggestions     | https://github.com/zsh-users/zsh-autosuggestions     |
| zsh-syntax-highlighting | https://github.com/zsh-users/zsh-syntax-highlighting |
| zsh-autocomplete        | https://github.com/marlonrichert/zsh-autocomplete    |
| JetBrainsMono Nerd Font | https://www.nerdfonts.com/                           |
| BIZ UDGothic            | https://fonts.google.com/specimen/BIZ+UDGothic       |

まとめてインストール:

```bash
brew bundle --file ~/dotfiles/Brewfile
```

ツールを増やしたり減らしたりしたら、`Brewfile` も書き換える。`brew bundle check --file ~/dotfiles/Brewfile` で、`Brewfile` に書いたものがすべて入っているかを確認できる。

アイコンがあって Dock に置けるような GUI のアプリは、Homebrew では入れずに公式サイトから入れる。

### 3-3. npm でインストール

Node.js で動くツールは npm でグローバルに入れる。Node.js 自体は mise で入れる。

| ツール      | リンク                                    |
| ----------- | ----------------------------------------- |
| mermaid-cli | https://github.com/mermaid-js/mermaid-cli |

```bash
npm install -g @mermaid-js/mermaid-cli --allow-scripts=puppeteer
```

mermaid-cli は、Neovim（snacks.nvim）でマークダウンの mermaid の図を表示するのに使う。snacks.nvim が mermaid-cli の `mmdc` コマンドで図を画像にしている。

`--allow-scripts=puppeteer` は、`~/.npmrc` で `strict-allow-scripts=true` にしているときに必要。この設定があると、npm はインストールのときに自動で動くスクリプトを、許可したもの以外すべて止める。mermaid-cli が使う puppeteer は、図を描くための Chrome をこのスクリプトでダウンロードするので、puppeteer だけを許可する。

npm でグローバルに入れたツールは、Node.js のバージョンごとに別々に入る。mise で Node.js のバージョンを変えたら、もう一度インストールする。

### 3-4. ネイティブインストール

Homebrew を使わずに直接バイナリをダウンロードするもの。

| ツール      | リンク                                               |
| ----------- | ---------------------------------------------------- |
| Claude Code | https://docs.claude.com/ja/docs/claude-code/overview |
| QMK CLI     | https://docs.qmk.fm/cli                              |

Claude Code はネイティブインストールすることでバックグラウンドで自動更新される。

QMK CLI は QMK ファームウェアをローカルでビルドするために必要なツールで、公式サイトではネイティブインストールのみ案内されている。

### 3-5. アプリでインストール

GUI のアプリは公式サイトからダウンロードして入れる。

| アプリ             | リンク                                           |
| ------------------ | ------------------------------------------------ |
| Ghostty            | https://ghostty.org/                             |
| VS Code            | https://code.visualstudio.com/                   |
| Obsidian           | https://obsidian.md/                             |
| Karabiner-Elements | https://karabiner-elements.pqrs.org/             |
| Raycast            | https://www.raycast.com/                         |
| HammerSpoon        | https://www.hammerspoon.org/                     |
| Shottr             | https://shottr.cc/                               |
| AltTab             | https://alt-tab.app/                             |
| KeyCastr           | https://github.com/keycastr/keycastr             |
| MonitorControl     | https://github.com/MonitorControl/MonitorControl |
| Google 日本語入力  | https://www.google.co.jp/ime/                    |

## 4. セットアップ

「3. ツールのインストール」が終わったら、シンボリックリンクを貼る。

### 4-1. バックアップと既存ファイルの削除

同じ場所にファイルがあるとシンボリックリンクを貼れないので、既存のファイルは移動または削除する必要がある。

次のコマンドは、既存ファイル/フォルダの内容をコピーして、 `~/dotfiles-bak` へ退避させる。

なお、すでにシンボリックリンクの場合はその実体ファイルの中身をコピーする。

```bash
BAK=~/dotfiles-bak

targets=(
  .zshrc
  .zprofile
  .claude/settings.json
  .claude/CLAUDE.md
  .claude/scripts
  .claude/hooks
  .claude/keybindings.json
  .claude/skills
  .claude/commands
  "Library/Application Support/Code/User/settings.json"
  "Library/Application Support/Code/User/keybindings.json"
  "Library/Application Support/Code/User/tasks.json"
  .config/git
  .config/ghostty/config
  .config/starship.toml
  .hammerspoon
  .config/nvim
  "Library/Application Support/lazygit/config.yml"
  .config/herdr/config.toml
  .config/ov/config.yaml
  .config/karabiner
)

for t in "${targets[@]}"; do
  src="$HOME/$t"
  [ -e "$src" ] || [ -L "$src" ] || { echo "既存ファイルがないのでスキップ: $t"; continue; }
  mkdir -p "$BAK/$(dirname "$t")"
  rm -rf "$BAK/$t"
  if cp -RL "$src" "$BAK/$t" 2>/dev/null; then
    rm -rf "$src"
    echo "既存ファイルを移動しました: $t"
  else
    echo "コピーに失敗しました。既存ファイルを確認してください: $t"
  fi
done
```

<details>
<summary><b>補足：もとに戻す方法</b></summary>

---

もとの状態に戻したくなったら `targets` に戻したい設定ファイルを書いて次のコマンドを打つ。

```bash
BAK=~/dotfiles-bak

targets=(
  # 戻したい設定ファイル/フォルダ
  # .config/git
  # .zshrc
  # ...
)

for t in "${targets[@]}"; do
  [ -e "$BAK/$t" ] || continue
  rm -rf "$HOME/$t"
  mkdir -p "$(dirname "$HOME/$t")"
  cp -R "$BAK/$t" "$HOME/$t"
  echo "元の場所に戻しました: $t"
done
```

---

</details>

### 4-2. シンボリックリンクを貼る

```bash
ln -s ~/dotfiles/zsh/.zshrc ~/.zshrc
ln -s ~/dotfiles/zsh/.zprofile ~/.zprofile
ln -s ~/dotfiles/claude/settings.json ~/.claude/settings.json
ln -s ~/dotfiles/claude/CLAUDE.md ~/.claude/CLAUDE.md
ln -s ~/dotfiles/claude/scripts ~/.claude/scripts
ln -s ~/dotfiles/claude/hooks ~/.claude/hooks
ln -s ~/dotfiles/claude/keybindings.json ~/.claude/keybindings.json
ln -s ~/dotfiles/claude/skills ~/.claude/skills
ln -s ~/dotfiles/claude/commands ~/.claude/commands
ln -s ~/dotfiles/claude/mods ~/.claude/mods
ln -s ~/dotfiles/vscode/settings.json ~/Library/Application\ Support/Code/User/settings.json
ln -s ~/dotfiles/vscode/keybindings.json ~/Library/Application\ Support/Code/User/keybindings.json
ln -s ~/dotfiles/vscode/tasks.json ~/Library/Application\ Support/Code/User/tasks.json
ln -s ~/dotfiles/git ~/.config/git
ln -s ~/dotfiles/ghostty/config ~/.config/ghostty/config
ln -s ~/dotfiles/starship/starship.toml ~/.config/starship.toml
ln -s ~/dotfiles/hammerspoon ~/.hammerspoon
ln -s ~/dotfiles/nvim ~/.config/nvim
ln -s ~/dotfiles/lazygit/config.yml ~/Library/Application\ Support/lazygit/config.yml
ln -s ~/dotfiles/herdr/config.toml ~/.config/herdr/config.toml
mkdir -p ~/.config/ov && ln -s ~/dotfiles/ov/config.yaml ~/.config/ov/config.yaml
ln -s ~/dotfiles/karabiner ~/.config/karabiner
```

### 4-3. Obsidian

Obsidian の設定は各 vault の中の `.obsidian` にあるため、vault のパスを変数に入れてから貼る。

プラグインの中には特定のマシンでしか使わないものもあるため、`plugins` はフォルダ丸ごとではなく、各プラグインに対して個別にリンクを貼る。

```bash
# 設定を取り込みたい vault のパス
VAULT=~/path/to/your/vault

# 既存ファイルを退避する
# vault ごとに ~/dotfiles-bak/obsidian/{vault名}/ を作る
BAK=~/dotfiles-bak/obsidian/$(basename "$VAULT")
mkdir -p "$BAK"
for t in snippets hotkeys.json appearance.json; do
  [ -e "$VAULT/.obsidian/$t" ] || continue
  cp -RL "$VAULT/.obsidian/$t" "$BAK/" && rm -rf "$VAULT/.obsidian/$t"
done

# snippets・hotkeys.json・appearance.json はすべてのマシン共通なので丸ごとリンクを貼る
ln -s ~/dotfiles/obsidian/snippets "$VAULT/.obsidian/snippets"
ln -s ~/dotfiles/obsidian/hotkeys.json "$VAULT/.obsidian/hotkeys.json"
ln -s ~/dotfiles/obsidian/appearance.json "$VAULT/.obsidian/appearance.json"

# plugins は個別にリンクを貼る
# 同じ名前のものがすでにあれば退避する
mkdir -p "$VAULT/.obsidian/plugins"
for d in ~/dotfiles/obsidian/plugins/*/; do
  name=$(basename "${d%/}")
  target="$VAULT/.obsidian/plugins/$name"
  if [ -e "$target" ]; then
    mkdir -p "$BAK/plugins"
    rm -rf "$BAK/plugins/$name"
    cp -RL "$target" "$BAK/plugins/$name"
  fi
  rm -rf "$target"
  ln -s "${d%/}" "$target"
done
```

リンクを貼ったあと、Obsidian を再起動して `設定 → コミュニティプラグイン` から各プラグインを有効にする。

CSSスニペットのオン/オフやテーマ・フォントは `appearance.json` に保存されているので、設定し直す必要はない。ただし、フォントはマシンにインストールする必要がある。

### 4-4. UI から読み込ませるもの

次の2つはシンボリックリンクが不要で、アプリのUI上から直接読み込ませる。

- Chrome 拡張機能
  - `chrome://extensions` の「パッケージ化されていない拡張機能を読み込む」からフォルダを指定する。
- Raycast スクリプト
  - `Settings → Extensions → Script Commands → Script Directories` で、`~/dotfiles/raycast/scripts` を指定する。

### 4-5. herdr のプラグイン

`herdr/plugins/` にある自作のプラグインは、シンボリックリンクではなく herdr のコマンドで登録する。herdr は登録したプラグインの場所を `~/.config/herdr/plugins.json` にフルパスで保存するので、このファイルはマシンごとに作る必要があるため。

| プラグイン     | できること                                                                                                                                                           |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `status-icons` | サイドバーのエージェントの状態のアイコンを、実行中はローディング（黄色）、返答待ちは点滅する `!`（赤色）、回答完了は `✓` （緑色）にする。動かすには Node.js が必要。 |

登録して、すぐに動かす:

```bash
herdr plugin link ~/dotfiles/herdr/plugins/status-icons
herdr plugin action invoke dotfiles.status-icons.restart
```

一度登録すれば、次からは herdr を起動したときに自動で動く。

書き換えたときは、次のコマンドで反映する。

| 書き換えたもの                                      | 反映するコマンド                                           |
| --------------------------------------------------- | ---------------------------------------------------------- |
| `status_icons.mjs`（スクリプト）                    | `herdr plugin action invoke dotfiles.status-icons.restart` |
| `herdr/config.toml` の `[ui.sidebar.*]`（スタイル） | `herdr server reload-config`                               |
