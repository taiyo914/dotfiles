import { map, rule } from 'karabiner.ts'
import { ifAppleKeyboards } from '../conditions.ts'

// 右 Shift をタップしたら /、200 ms 以上押すかほかのキーと一緒に押したら右 Shift にする
// 配列の付け替え（src/apple-keyboards-layout.ts）で JIS の / のキーを , にしたため、右 Shift の位置に / を置く
export default rule('apple-keyboards-slash-hold-to-shift', ifAppleKeyboards).manipulators([
  map('right_shift', null, 'any')
    .to('right_shift')
    .toIfAlone('slash')
    .parameters({ 'basic.to_if_alone_timeout_milliseconds': 200 }),
])
