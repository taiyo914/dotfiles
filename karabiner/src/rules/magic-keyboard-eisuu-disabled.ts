import { map, rule } from 'karabiner.ts'
import { ifMagicKeyboard } from '../conditions.ts'

// Magic Keyboard の左の英数キーを、タップしても長押ししても何も起きないようにする
// 英数への切り替えを、右 Command のタップ（magic-keyboard-right-command-tap-to-eisuu）だけに慣れる練習のため
export default rule('magic-keyboard-eisuu-disabled', ifMagicKeyboard).manipulators([
  map('japanese_eisuu', null, 'any').toNone(),
])
