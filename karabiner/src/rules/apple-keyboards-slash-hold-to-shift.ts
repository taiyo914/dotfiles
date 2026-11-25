import { map, rule } from 'karabiner.ts'
import { ifAppleKeyboards } from '../conditions.ts'
import { slashFromRightShift } from './apple-keyboards-custom-layout.ts'

// 右 Shift をタップしたら /、200 ms 以上押すかほかのキーと一緒に押したら右 Shift にする
// apple-keyboards-custom-layout で右 Shift の位置に / を置いたため
export default rule('apple-keyboards-slash-hold-to-shift', ifAppleKeyboards).manipulators([
  map('right_shift', null, 'any')
    .to('right_shift')
    .toIfAlone(slashFromRightShift)
    .parameters({ 'basic.to_if_alone_timeout_milliseconds': 200 }),
])
