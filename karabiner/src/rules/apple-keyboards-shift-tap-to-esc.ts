import { map, rule } from 'karabiner.ts'
import { ifAppleKeyboards } from '../conditions.ts'

// 左 Shift をタップしたら Esc、200 ms 以上押すかほかのキーと一緒に押したら Shift にする
export default rule('apple-keyboards-shift-tap-to-esc', ifAppleKeyboards).manipulators([
  map('left_shift', null, 'any')
    .to('left_shift')
    .toIfAlone('escape')
    .parameters({ 'basic.to_if_alone_timeout_milliseconds': 200 }),
])
