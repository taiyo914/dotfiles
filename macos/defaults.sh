#!/bin/bash
# macOS の設定を dotfiles の内容にそろえる。何度実行しても結果は同じになる。
#
# このファイルを編集するときは、reset.sh も一緒に編集する。
# - 設定を足したとき: その設定を初期値に戻す行を reset.sh にも足す
# - 設定を消したとき: このファイルの行だけ消して、reset.sh の行は残す（次に実行したときに初期値に戻る）
set -euo pipefail

# 管理している設定と、管理をやめた設定を、いったん全部初期値に戻す
"$(dirname "$0")/reset.sh"

# AppleSymbolicHotKeys に書き込む、ショートカット1つ分の値を作る
# 引数: 文字コード（矢印キーなどは 65535）、キーコード、修飾キーの合計値
hotkey() {
  echo "<dict><key>enabled</key><true/><key>value</key><dict><key>type</key><string>standard</string><key>parameters</key><array><integer>$1</integer><integer>$2</integer><integer>$3</integer></array></dict></dict>"
}

# AppleSymbolicHotKeys に書き込む、オフにしたショートカット1つ分の値を作る。引数は hotkey と同じ
disabled_hotkey() {
  hotkey "$@" | sed 's|<true/>|<false/>|'
}

# アプリのショートカット: Chrome の「他のタブをすべて閉じる」を Cmd+Shift+W にする。もともとこのキーだった「ウインドウを閉じる」からは、macOS がキーを外す
defaults write com.google.Chrome NSUserKeyEquivalents -dict-add "他のタブをすべて閉じる" '@$w'
# アプリのショートカット: すべてのアプリのアップルメニューの「ロック画面」を Ctrl+Option+L にする
defaults write NSGlobalDomain NSUserKeyEquivalents -dict-add "ロック画面" '~^l'

# ウィンドウの分割: 画面の左半分・右半分に置くキーを Ctrl+Option+← / → にする
defaults write com.apple.symbolichotkeys AppleSymbolicHotKeys -dict-add 240 "$(hotkey 65535 123 9175040)"
defaults write com.apple.symbolichotkeys AppleSymbolicHotKeys -dict-add 241 "$(hotkey 65535 124 9175040)"
# ウィンドウの分割: 今のウィンドウと後ろのウィンドウを左右に並べるキーを Ctrl+Option+Shift+← / → にする
defaults write com.apple.symbolichotkeys AppleSymbolicHotKeys -dict-add 248 "$(hotkey 65535 123 9306112)"
defaults write com.apple.symbolichotkeys AppleSymbolicHotKeys -dict-add 249 "$(hotkey 65535 124 9306112)"

# デスクトップを表示: Ctrl+Option+H にする（37 は Shift を足したときの動き）
defaults write com.apple.symbolichotkeys AppleSymbolicHotKeys -dict-add 36 "$(hotkey 104 4 786432)"
defaults write com.apple.symbolichotkeys AppleSymbolicHotKeys -dict-add 37 "$(hotkey 104 4 917504)"

# Mission Control: Ctrl+Option+M にする（34 は Shift を足したときの動き）
defaults write com.apple.symbolichotkeys AppleSymbolicHotKeys -dict-add 32 "$(hotkey 109 46 786432)"
defaults write com.apple.symbolichotkeys AppleSymbolicHotKeys -dict-add 34 "$(hotkey 109 46 917504)"

# 操作スペースの移動: 左の操作スペースに移動するキーを Ctrl+Option+↓、右は Ctrl+Option+↑ にする（80 と 82 は Shift を足したときの動き）
defaults write com.apple.symbolichotkeys AppleSymbolicHotKeys -dict-add 79 "$(hotkey 65535 125 9175040)"
defaults write com.apple.symbolichotkeys AppleSymbolicHotKeys -dict-add 80 "$(hotkey 65535 125 9306112)"
defaults write com.apple.symbolichotkeys AppleSymbolicHotKeys -dict-add 81 "$(hotkey 65535 126 9175040)"
defaults write com.apple.symbolichotkeys AppleSymbolicHotKeys -dict-add 82 "$(hotkey 65535 126 9306112)"

# スクリーンショット: 選択部分を撮るキーを Ctrl+Option+S（クリップボードにコピー）/ Ctrl+Option+Shift+S（ファイルに保存）にする
defaults write com.apple.symbolichotkeys AppleSymbolicHotKeys -dict-add 31 "$(hotkey 115 1 786432)"
defaults write com.apple.symbolichotkeys AppleSymbolicHotKeys -dict-add 30 "$(hotkey 115 1 917504)"
# スクリーンショット: 画面収録などを選ぶ画面を開くキーを Ctrl+Option+R にする
defaults write com.apple.symbolichotkeys AppleSymbolicHotKeys -dict-add 184 "$(hotkey 114 15 786432)"
# スクリーンショット: 画面全体を撮るキーはオフにする。選択部分を撮るときに画面全体も選べるため
defaults write com.apple.symbolichotkeys AppleSymbolicHotKeys -dict-add 28 "$(disabled_hotkey 51 20 1179648)"
defaults write com.apple.symbolichotkeys AppleSymbolicHotKeys -dict-add 29 "$(disabled_hotkey 51 20 1441792)"

# 文字入力の自動修正: macOS が入力中の文字を勝手に書き換える機能をすべてオフにする
defaults write NSGlobalDomain NSAutomaticSpellingCorrectionEnabled -bool false
defaults write NSGlobalDomain NSAutomaticCapitalizationEnabled -bool false
defaults write NSGlobalDomain NSAutomaticInlinePredictionEnabled -bool false
defaults write NSGlobalDomain NSAutomaticPeriodSubstitutionEnabled -bool false
defaults write NSGlobalDomain NSAutomaticQuoteSubstitutionEnabled -bool false
defaults write NSGlobalDomain NSAutomaticDashSubstitutionEnabled -bool false

# 入力モードの表示: 英数・かなを切り替えたときに、カーソルの横に「A」「あ」を出さない。出すと切り替えた直後の入力が遅れることがあるため
defaults write kCFPreferencesAnyApplication TSMLanguageIndicatorEnabled -bool false

# ページ間をスワイプ: 2本指の横スクロールでは戻らず、3本指の横スワイプで戻る・進むようにする
defaults write NSGlobalDomain AppleEnableSwipeNavigateWithScrolls -bool false
defaults write com.apple.AppleMultitouchTrackpad TrackpadThreeFingerHorizSwipeGesture -int 1
defaults write com.apple.driver.AppleBluetoothMultitouch.trackpad TrackpadThreeFingerHorizSwipeGesture -int 1
defaults -currentHost write NSGlobalDomain com.apple.trackpad.threeFingerHorizSwipeGesture -int 1

# 書き込んだ設定を、ログアウトせずに反映する
/System/Library/PrivateFrameworks/SystemAdministration.framework/Resources/activateSettings -u

echo "設定を書き込みました。文字入力の設定は、開き直したアプリから反映されます。"
echo "トラックパッドの設定が反映されないときは、一度ログアウトしてください。"
