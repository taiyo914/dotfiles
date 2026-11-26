import type { FromKeyCode, SimpleManipulator, ToKeyCode } from 'karabiner.ts'
import { appleKeyboardIdentifiers } from './conditions.ts'

// JIS キーボードのキーを、US 配列のどのキーとして扱うか。右手のアルファベットを 2 つ右のキーに移し、空いたキーに記号を置く
// ここに書いていないキーは US 配列の同じ位置のキーのまま
const customLayoutKeys: Array<[FromKeyCode, ToKeyCode]> = [
  // 数字の段: JIS の - のキーを = / + にし、^ と ¥ のキーを F18 / F19 にする。F18 / F19 は apple-keyboards-screenshot-keys でスクリーンショットのキーにする
  // ^ のキーをルールで直接受けないのは、- のキーを = にしたので、^ のキー（もとは =）と区別できなくなるため
  ['hyphen', 'equal_sign'],
  ['equal_sign', 'f18'],
  ['international3', 'f19'],
  // Q の段: JIS の Y U のキーを ' ` にし、I O P @ [ のキーを Y U I O P にする
  ['y', 'quote'],
  ['u', 'grave_accent_and_tilde'],
  ['i', 'y'],
  ['o', 'u'],
  ['p', 'i'],
  ['open_bracket', 'o'],
  ['close_bracket', 'p'],
  // A の段: JIS の H J のキーを [ ] にし、K L ; : のキーを H J K L に、] のキーを - にする
  ['h', 'open_bracket'],
  ['j', 'close_bracket'],
  ['k', 'h'],
  ['l', 'j'],
  ['semicolon', 'k'],
  ['quote', 'l'],
  ['backslash', 'hyphen'],
  // Z の段: JIS の N M のキーを \ ; にし、, . / _ のキーを N M , . にする。M のキーで : を先にするのは apple-keyboards-colon-first、右 Shift の / は apple-keyboards-slash-hold-to-shift で出す
  ['n', 'backslash'],
  ['m', 'semicolon'],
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
  simple_modifications: customLayoutKeys.map(
    ([from, to]): SimpleManipulator => ({ from: { key_code: from }, to: [{ key_code: to }] }),
  ),
}))
