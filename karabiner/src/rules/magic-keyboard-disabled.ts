import { map, rule } from 'karabiner.ts'
import { ifMagicKeyboard, unlessLockScreen } from '../conditions.ts'
import { disabledByDefault } from '../pipe.ts'

// Magic Keyboard with Touch ID のキーを、Touch ID 以外すべて無効にする
// ON のままスリープしても Magic Keyboard でパスワードを打てるように、ロック画面では無効にしない
export default disabledByDefault(
  rule('magic-keyboard-disabled', ifMagicKeyboard, unlessLockScreen).manipulators([
    map({ any: 'key_code', modifiers: { optional: ['any'] } }).toNone(),
    map({ any: 'consumer_key_code', modifiers: { optional: ['any'] } }).toNone(),
  ]),
)
