import { map, rule } from 'karabiner.ts'
import { ifMacbookKeyboard, unlessLockScreen } from '../conditions.ts'
import { disabledByDefault } from '../pipe.ts'

// 掃除のときだけ、MacBook の内蔵キーボードのキーを無効にする。普段は OFF にしておき、Karabiner の画面で ON にする
// ON のままスリープしても内蔵キーボードでパスワードを打てるように、ロック画面では無効にしない
export default disabledByDefault(
  rule('macbook-keyboard-disabled (💡Turn on only while cleaning)', ifMacbookKeyboard, unlessLockScreen).manipulators([
    map({ any: 'key_code', modifiers: { optional: ['any'] } }).toNone(),
    map({ any: 'consumer_key_code', modifiers: { optional: ['any'] } }).toNone(),
  ]),
)
