import { map, rule, type FromKeyCode, type ToKeyCode } from 'karabiner.ts'
import { ifMacbookKeyboard } from '../conditions.ts'

// JIS キーボードのキーを、US 配列のどのキーとして扱うか。ここに書いていないキーは US 配列の同じ位置のキーのまま
export const customUsLayoutKeys: Array<[FromKeyCode, ToKeyCode]> = [
  // JIS の - のキーを ' / " にする。JIS の ^ のキーは US 配列と同じ = / + のまま
  ['hyphen', 'quote'],
  // JIS の ¥ のキーを \ / | にする
  ['international3', 'backslash'],
  // JIS の ] のキーを ` / ~ にする
  ['backslash', 'grave_accent_and_tilde'],
  // ; / + のキーを - / _ にする
  ['semicolon', 'hyphen'],
  // : / * のキーを : / ; にする。単独で : になるのは下の colonFirst による
  ['quote', 'semicolon'],
]

// JIS の : のキーで、単独なら :、Shift と一緒なら ; を入力する。Cmd などと一緒のときは上の customUsLayoutKeys のとおり ; のキーとして送り、ショートカットを変えない
const colonFirst = [
  map('quote', null, 'caps_lock').to('semicolon', 'left_shift'),
  map('quote', 'shift', 'caps_lock').to('semicolon'),
]

// 内蔵の JIS キーボードを、少し手を加えた US 配列として使う
export default rule('macbook-keyboard-custom-us-layout', ifMacbookKeyboard).manipulators([
  ...colonFirst,
  ...customUsLayoutKeys.map(([from, to]) => map(from, null, 'any').to(to)),
])
