import { onlyWhen, type Stage } from './pipe.ts'
import appleKeyboardsBottomModifiers from './rules/apple-keyboards-bottom-modifiers.ts'
import appleKeyboardsCenterMacros from './rules/apple-keyboards-center-macros.ts'
import appleKeyboardsColonFirst from './rules/apple-keyboards-colon-first.ts'
import appleKeyboardsCtrlTapToEsc from './rules/apple-keyboards-ctrl-tap-to-esc.ts'
import appleKeyboardsEisuuHoldToCommand from './rules/apple-keyboards-eisuu-hold-to-command.ts'
import appleKeyboardsEnterHoldToOption from './rules/apple-keyboards-enter-hold-to-option.ts'
import appleKeyboardsDLayer from './rules/apple-keyboards-d-layer.ts'
import appleKeyboardsKanaSymbolLayer from './rules/apple-keyboards-kana-symbol-layer.ts'
import appleKeyboardsRightCommandTapToEisuu from './rules/apple-keyboards-right-command-tap-to-eisuu.ts'
import appleKeyboardsShiftSymbols from './rules/apple-keyboards-shift-symbols.ts'
import appleKeyboardsSlashHoldToShift from './rules/apple-keyboards-slash-hold-to-shift.ts'
import appleKeyboardsTabHoldToOption from './rules/apple-keyboards-tab-hold-to-option.ts'
import chromeArrowTabSwitch from './rules/chrome-arrow-tab-switch.ts'
import chromeDevtools from './rules/chrome-devtools.ts'
import chromeHome from './rules/chrome-home.ts'
import chromeNewTabGroup from './rules/chrome-new-tab-group.ts'
import chromeNewTabInGroup from './rules/chrome-new-tab-in-group.ts'
import chromeSplitWindow from './rules/chrome-split-window.ts'
import chromeVerticalTabs from './rules/chrome-vertical-tabs.ts'
import chromeZoomIn from './rules/chrome-zoom-in.ts'
import imeComposing from './rules/ime-composing.ts'
import imeDisableEsc from './rules/ime-disable-esc.ts'
import lineEnterNewline from './rules/line-enter-newline.ts'
import macbookKeyboardDisabled from './rules/macbook-keyboard-disabled.ts'
import magicKeyboardDisabled from './rules/magic-keyboard-disabled.ts'
import obsidianPreviousTab from './rules/obsidian-previous-tab.ts'
import shiftBackspaceToDelete from './rules/shift-backspace-to-delete.ts'
import slackArrowChannelSwitch from './rules/slack-arrow-channel-switch.ts'
import spaceLayer, { ifSpaceHeld } from './rules/space-layer.ts'

const appleKeyboardsModifiers = [
  appleKeyboardsBottomModifiers,
  appleKeyboardsCtrlTapToEsc,
  appleKeyboardsTabHoldToOption,
  appleKeyboardsEisuuHoldToCommand,
]

// 上の段のルールが出したキーを、下の段のルールに順番に通す。
// 同じ段に並べたルールは、上にあるものが先に判定され、お互いの出力は受け取らない。
// 1 段目は物理キーを受け取る。タップと長押しで動きを変えるルールは 1 段目にしか置けない
export const stages: Stage[] = [
  [
    macbookKeyboardDisabled,
    magicKeyboardDisabled,
    // Space を押している間だけ、修飾キーのルールを space-layer より先に判定させる。Space のあとに押した Tab や英数のキーも Option や Command にするため
    // 修飾キーのルールをいつも上に置かないのは、D レイヤーより先に判定されると、d の直後に Tab を押したとき Option+D になってしまうため
    onlyWhen('space-layer-modifiers', ifSpaceHeld, appleKeyboardsModifiers),
    spaceLayer,
    appleKeyboardsKanaSymbolLayer,
    // 右 Command を押している間の D や Tab を、下のルールより先に受けて Command か文章かを決めるため、ここに置く
    appleKeyboardsRightCommandTapToEisuu,
    // D を押している間のキーを、下のルールより先に受けて d を先に出すため、ここに置く
    appleKeyboardsDLayer,
    ...appleKeyboardsModifiers,
    // appleKeyboardsModifiers には入れない。入れると、変換の Space を離す前に確定の Enter を押して離したとき、Enter が Space より先に入力されてしまうため
    appleKeyboardsEnterHoldToOption,
    // 2 段目に置くと記号レイヤーが出す < > ? まで変えてしまうので、1 段目に置く。右 Shift を先に受けるため slash-hold-to-shift より上に置く
    appleKeyboardsShiftSymbols,
    appleKeyboardsSlashHoldToShift,
    appleKeyboardsCenterMacros,
  ],
  appleKeyboardsColonFirst,
  shiftBackspaceToDelete,
  [
    chromeArrowTabSwitch,
    chromeSplitWindow,
    chromeZoomIn,
    chromeNewTabInGroup,
    chromeNewTabGroup,
    chromeHome,
    chromeVerticalTabs,
    chromeDevtools,
    slackArrowChannelSwitch,
    obsidianPreviousTab,
    lineEnterNewline,
  ],
  imeDisableEsc,
  imeComposing,
]
