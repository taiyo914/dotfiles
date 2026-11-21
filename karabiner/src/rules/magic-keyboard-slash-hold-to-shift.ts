import { map, rule } from 'karabiner.ts'
import { ifMagicKeyboard } from '../conditions.ts'
import { slashFromRightShift } from './magic-keyboard-wide-layout.ts'

// 右 Shift をタップしたら /、200 ms 以上押すかほかのキーと一緒に押したら右 Shift にする
// magic-keyboard-wide-layout で右 Shift の位置に / を置いたため
export default rule('magic-keyboard-slash-hold-to-shift', ifMagicKeyboard).manipulators([
  map('right_shift', null, 'any')
    .to('right_shift')
    .toIfAlone(slashFromRightShift)
    .parameters({ 'basic.to_if_alone_timeout_milliseconds': 200 }),
])
