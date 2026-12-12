import { map, rule } from 'karabiner.ts'
import { ifLine } from '../conditions.ts'
import { imeComposing } from './ime-composing.ts'

// LINE で Enter を改行（Shift+Enter）、Cmd+Enter を送信（Enter）にする。
// 日本語の入力途中の Enter は変換の確定に使うので、変えずにそのまま通す
export default rule('line-enter-newline', ifLine).manipulators([
  map('return_or_enter', null, 'caps_lock')
    .to('return_or_enter', 'shift')
    .condition({ type: 'variable_if', name: imeComposing, value: 0 }),
  map('return_or_enter', 'command', 'caps_lock').to('return_or_enter'),
])
