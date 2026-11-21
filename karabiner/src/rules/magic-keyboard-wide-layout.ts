import { map, rule, type FromKeyCode, type ToEvent, type ToKeyCode } from 'karabiner.ts'
import { ifMagicKeyboard } from '../conditions.ts'

// magic-keyboard-slash-hold-to-shift が / を出すときに送るキー。Magic Keyboard にはないキーなので、押して届くことはない
// / のキーそのものを送ると、下の keys で JIS の / のキーとして , に変わってしまうため
export const slashFromRightShift: ToKeyCode = 'f20'

// JIS の Magic Keyboard のキーを、US 配列のどのキーとして扱うか。右手のアルファベットを 2 つ右のキーに移し、空いたキーに記号を置く
// ここに書いていないキーは US 配列の同じ位置のキーのまま
const keys: Array<[FromKeyCode, ToKeyCode]> = [
  // 数字の段: JIS の - のキーを = / + にし、^ と ¥ のキーは何も入力しない
  ['hyphen', 'equal_sign'],
  ['equal_sign', 'vk_none'],
  ['international3', 'vk_none'],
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
  // Z の段: JIS の N M のキーを \ ; にし、, . / _ のキーを N M , . にする。右 Shift の / は slashFromRightShift で出す
  ['n', 'backslash'],
  ['m', 'semicolon'],
  ['comma', 'n'],
  ['period', 'm'],
  ['slash', 'comma'],
  ['international1', 'period'],
  [slashFromRightShift as FromKeyCode, 'slash'],
]

// JIS の M のキーで、単独なら :、Shift と一緒なら ; を入力する。Cmd などと一緒のときは上の keys のとおり ; のキーとして送り、ショートカットを変えない
const colonFirst = [
  map('m', null, 'caps_lock').to('semicolon', 'left_shift'),
  map('m', 'shift', 'caps_lock').to('semicolon'),
]

// Magic Keyboard を、右手のアルファベットを 2 つ右にずらした US 配列として使う
export default rule('magic-keyboard-wide-layout', ifMagicKeyboard).manipulators([
  ...colonFirst,
  ...keys.map(([from, to]) => map(from, null, 'any').to(to)),
])

// このルールを通ったあとに event のキーになるように、Magic Keyboard から届く JIS のキーに置き換える
// 1 段目のルールが出したキーもこのルールを通るため、1 段目で決まった文字を出したいときに使う
export function beforeWideLayout(event: ToEvent): ToEvent {
  if (!('key_code' in event)) return event
  const jisKey = keys.find(([, to]) => to === event.key_code)?.[0]
  return jisKey ? { ...event, key_code: jisKey as ToKeyCode } : event
}

// US 配列で key の位置にあるキーを、右手の分だけ 2 つ右にずらした物理キー。左手のキーはそのまま
// 1 段目のレイヤーのキーを、右手を置く位置に合わせて動かすために使う
const shiftedRightHandKeys: Partial<Record<FromKeyCode, FromKeyCode>> = {
  y: 'i',
  u: 'o',
  i: 'p',
  o: 'open_bracket',
  p: 'close_bracket',
  h: 'k',
  j: 'l',
  k: 'semicolon',
  l: 'quote',
  semicolon: 'backslash',
  n: 'comma',
  m: 'period',
  comma: 'slash',
  period: 'international1',
}

export function onWideLayout(key: FromKeyCode): FromKeyCode {
  return shiftedRightHandKeys[key] ?? key
}
