#!/bin/bash
# defaults.sh で設定する（設定していた）項目を、macOS の初期値に戻す。
# defaults.sh で管理するのをやめた項目も、初期値に戻せるようにここに残しておく。
set -euo pipefail

# 設定のキーを消して初期値に戻す。もともとキーが無くてもエラーにしない
delete_key() {
  defaults delete "$1" "$2" 2>/dev/null || true
}

# 辞書の中の1項目だけを消して初期値に戻す
# defaults delete だと辞書ごと消えて、システム設定の画面で登録したほかの項目まで消えるため、書き出して編集してから読み込み直している
delete_dict_entry() {
  local domain=$1 dict=$2 entry=$3
  local tmp
  tmp=$(mktemp)
  defaults export "$domain" "$tmp"
  /usr/libexec/PlistBuddy -c "Delete :$dict:$entry" "$tmp" 2>/dev/null || true
  defaults import "$domain" "$tmp"
  rm "$tmp"
}

# アプリのショートカット: Chrome の「他のタブをすべて閉じる」
delete_dict_entry com.google.Chrome NSUserKeyEquivalents "他のタブをすべて閉じる"
delete_dict_entry NSGlobalDomain NSUserKeyEquivalents "ロック画面"
# 前に間違えて登録していた名前。アップルメニューには無い名前なので、何も起きない設定として残っている
delete_dict_entry NSGlobalDomain NSUserKeyEquivalents "画面をロック"

# ウィンドウの分割: 画面の左半分・右半分に置くキー
delete_dict_entry com.apple.symbolichotkeys AppleSymbolicHotKeys 240
delete_dict_entry com.apple.symbolichotkeys AppleSymbolicHotKeys 241
delete_dict_entry com.apple.symbolichotkeys AppleSymbolicHotKeys 248
delete_dict_entry com.apple.symbolichotkeys AppleSymbolicHotKeys 249

# デスクトップを表示
delete_dict_entry com.apple.symbolichotkeys AppleSymbolicHotKeys 36
delete_dict_entry com.apple.symbolichotkeys AppleSymbolicHotKeys 37

# Mission Control
delete_dict_entry com.apple.symbolichotkeys AppleSymbolicHotKeys 32
delete_dict_entry com.apple.symbolichotkeys AppleSymbolicHotKeys 34

# 操作スペースの移動
delete_dict_entry com.apple.symbolichotkeys AppleSymbolicHotKeys 79
delete_dict_entry com.apple.symbolichotkeys AppleSymbolicHotKeys 80
delete_dict_entry com.apple.symbolichotkeys AppleSymbolicHotKeys 81
delete_dict_entry com.apple.symbolichotkeys AppleSymbolicHotKeys 82

# スクリーンショット
delete_dict_entry com.apple.symbolichotkeys AppleSymbolicHotKeys 28
delete_dict_entry com.apple.symbolichotkeys AppleSymbolicHotKeys 29
delete_dict_entry com.apple.symbolichotkeys AppleSymbolicHotKeys 30
delete_dict_entry com.apple.symbolichotkeys AppleSymbolicHotKeys 31
delete_dict_entry com.apple.symbolichotkeys AppleSymbolicHotKeys 184

# 文字入力の自動修正
delete_key NSGlobalDomain NSAutomaticSpellingCorrectionEnabled
delete_key NSGlobalDomain NSAutomaticCapitalizationEnabled
delete_key NSGlobalDomain NSAutomaticInlinePredictionEnabled
delete_key NSGlobalDomain NSAutomaticPeriodSubstitutionEnabled
delete_key NSGlobalDomain NSAutomaticQuoteSubstitutionEnabled
delete_key NSGlobalDomain NSAutomaticDashSubstitutionEnabled

# 入力モードの表示
delete_key kCFPreferencesAnyApplication TSMLanguageIndicatorEnabled

# ページ間をスワイプ
delete_key NSGlobalDomain AppleEnableSwipeNavigateWithScrolls
delete_key com.apple.AppleMultitouchTrackpad TrackpadThreeFingerHorizSwipeGesture
delete_key com.apple.driver.AppleBluetoothMultitouch.trackpad TrackpadThreeFingerHorizSwipeGesture
defaults -currentHost delete NSGlobalDomain com.apple.trackpad.threeFingerHorizSwipeGesture 2>/dev/null || true

# 書き込んだ設定を、ログアウトせずに反映する
/System/Library/PrivateFrameworks/SystemAdministration.framework/Resources/activateSettings -u
