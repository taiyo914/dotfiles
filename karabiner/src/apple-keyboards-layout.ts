import type { FromKeyCode, SimpleManipulator, ToKeyCode } from 'karabiner.ts'
import { appleKeyboardIdentifiers } from './conditions.ts'

// JIS キーボードのキーを、US 配列のどのキーとして扱うか。右手のアルファベットを 2 つ右のキーに移し、空いた真ん中のキーを F15〜F20 にする
// F15〜F20 は apple-keyboards-center-macros でマクロのキーにする
// ここに書いていないキーは US 配列の同じ位置のキーのまま
const customLayoutKeys: Array<[FromKeyCode, ToKeyCode]> = [
  // Q の段: JIS の Y U のキーを F15 / F16 にし、I O P @ [ のキーを Y U I O P にする
  ['y', 'f15'],
  ['u', 'f16'],
  ['i', 'y'],
  ['o', 'u'],
  ['p', 'i'],
  ['open_bracket', 'o'],
  ['close_bracket', 'p'],
  // A の段: JIS の H J のキーを F17 / F18 にし、K L ; : のキーを H J K L に、] のキーを - にする
  ['h', 'f17'],
  ['j', 'f18'],
  ['k', 'h'],
  ['l', 'j'],
  ['semicolon', 'k'],
  ['quote', 'l'],
  ['backslash', 'hyphen'],
  // Z の段: JIS の N M のキーを F19 / F20 にし、, . / _ のキーを N M , . にする。右 Shift の / は apple-keyboards-slash-hold-to-shift で出す
  ['n', 'f19'],
  ['m', 'f20'],
  ['comma', 'n'],
  ['period', 'm'],
  ['slash', 'comma'],
  ['international1', 'period'],
  // 一番下の段: かなキーと右 Command を入れ替える
  ['japanese_kana', 'right_command'],
  ['right_command', 'japanese_kana'],
]

// 内蔵キーボードと Magic Keyboard の simple modifications に書くキーの付け替え
// simple modifications はどのルールよりも先に当たるので、ほかのルールは付け替えたあとのキーを受け取る
export const appleKeyboardsSimpleModifications = appleKeyboardIdentifiers.map((identifiers) => ({
  identifiers,
  // Karabiner は設定画面で保存するときに元のキーのアルファベット順に並べ替えるので、同じ順番で書き出して git の差分を出さないようにする
  simple_modifications: [...customLayoutKeys]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([from, to]): SimpleManipulator => ({ from: { key_code: from }, to: [{ key_code: to }] })),
}))
