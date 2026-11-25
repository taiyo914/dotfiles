import { map, rule } from 'karabiner.ts'
import { ifAppleKeyboards } from '../conditions.ts'

// 配列の付け替えで ; になったキー（JIS の M のキー）で、単独なら :、Shift と一緒なら ; を入力する
// simple modifications では修飾キーによって変えられないので、ルールで変える。Cmd などと一緒のときは ; のまま送り、ショートカットを変えない
export default rule('apple-keyboards-colon-first', ifAppleKeyboards).manipulators([
  map('semicolon', null, 'caps_lock').to('semicolon', 'left_shift'),
  map('semicolon', 'shift', 'caps_lock').to('semicolon'),
])
