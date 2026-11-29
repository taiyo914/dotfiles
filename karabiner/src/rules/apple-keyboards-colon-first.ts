import { map, rule } from 'karabiner.ts'
import { ifAppleKeyboards } from '../conditions.ts'

// 記号レイヤー（apple-keyboards-kana-symbol-layer）の C で出す ; を、単独なら :、Shift と一緒なら ; にする
// Cmd などと一緒のときは ; のまま送り、ショートカットを変えない
export default rule('apple-keyboards-colon-first', ifAppleKeyboards).manipulators([
  map('semicolon', null, 'caps_lock').to('semicolon', 'left_shift'),
  map('semicolon', 'shift', 'caps_lock').to('semicolon'),
])
