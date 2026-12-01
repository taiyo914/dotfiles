import type { Stage } from './pipe.ts'
import appleKeyboardsBottomModifiers from './rules/apple-keyboards-bottom-modifiers.ts'
import appleKeyboardsCenterMacros from './rules/apple-keyboards-center-macros.ts'
import appleKeyboardsColonFirst from './rules/apple-keyboards-colon-first.ts'
import appleKeyboardsDeleteLayer from './rules/apple-keyboards-delete-layer.ts'
import appleKeyboardsEisuuHoldToCommand from './rules/apple-keyboards-eisuu-hold-to-command.ts'
import appleKeyboardsHomeRowMods from './rules/apple-keyboards-home-row-mods.ts'
import appleKeyboardsKanaSymbolLayer from './rules/apple-keyboards-kana-symbol-layer.ts'
import appleKeyboardsSlashHoldToShift from './rules/apple-keyboards-slash-hold-to-shift.ts'
import appleKeyboardsTabHoldToOption from './rules/apple-keyboards-tab-hold-to-option.ts'
import chromeArrowTabSwitch from './rules/chrome-arrow-tab-switch.ts'
import chromeImgWidth from './rules/chrome-img-width.ts'
import chromeNewTabInGroup from './rules/chrome-new-tab-in-group.ts'
import chromeSplitView from './rules/chrome-split-view.ts'
import chromeZoomIn from './rules/chrome-zoom-in.ts'
import imeComposing from './rules/ime-composing.ts'
import imeDisableEsc from './rules/ime-disable-esc.ts'
import macbookKeyboardDisabled from './rules/macbook-keyboard-disabled.ts'
import magicKeyboardDisabled from './rules/magic-keyboard-disabled.ts'
import obsidianPreviousTab from './rules/obsidian-previous-tab.ts'
import shiftBackspaceToDelete from './rules/shift-backspace-to-delete.ts'
import slackArrowChannelSwitch from './rules/slack-arrow-channel-switch.ts'
import slackDisableEsc from './rules/slack-disable-esc.ts'
import spaceLayer from './rules/space-layer.ts'

// 上の段のルールが出したキーを、下の段のルールに順番に通す。
// 同じ段に並べたルールは、上にあるものが先に判定され、お互いの出力は受け取らない。
// 1 段目は物理キーを受け取る。タップと長押しで動きを変えるルールは 1 段目にしか置けない
export const stages: Stage[] = [
  [
    macbookKeyboardDisabled,
    magicKeyboardDisabled,
    spaceLayer,
    appleKeyboardsKanaSymbolLayer,
    // 削除レイヤーのキー（J K L - など）は修飾キーのキーでもあるので、apple-keyboards-home-row-mods より先に受ける
    appleKeyboardsDeleteLayer,
    // 修飾キーのキーを押している間のキーを、下のルールより先に受けて文字を先に出すため、ここに置く
    appleKeyboardsHomeRowMods,
    appleKeyboardsBottomModifiers,
    appleKeyboardsTabHoldToOption,
    appleKeyboardsEisuuHoldToCommand,
    appleKeyboardsSlashHoldToShift,
    appleKeyboardsCenterMacros,
    chromeImgWidth,
  ],
  appleKeyboardsColonFirst,
  shiftBackspaceToDelete,
  [
    chromeArrowTabSwitch,
    chromeSplitView,
    chromeZoomIn,
    chromeNewTabInGroup,
    slackArrowChannelSwitch,
    obsidianPreviousTab,
  ],
  [slackDisableEsc, imeDisableEsc],
  imeComposing,
]
