import { ifExpression, map, rule, type ToEvent } from 'karabiner.ts'
import { ifAppleKeyboards } from '../conditions.ts'

const tappedAt = 'left_control_tap_ms'
const setNow = (name: string): ToEvent => ({ set_variable: { name, expression: 'system.now.milliseconds' } })

// 左 Ctrl をタップしたら Backspace、200 ms 以上押すかほかのキーと一緒に押したら Ctrl にする
export default rule('apple-keyboards-ctrl-tap-to-backspace', ifAppleKeyboards).manipulators([
  // タップした直後にもう一度押したら、Ctrl にせず Backspace を押したままにする。押し続けると連続で消える
  map('left_control', null, 'any')
    .to('delete_or_backspace')
    .condition(ifExpression(`system.now.milliseconds - ${tappedAt} < 200`)),

  map('left_control', null, 'any')
    .to('left_control')
    .toIfAlone([{ key_code: 'delete_or_backspace' }, setNow(tappedAt)])
    .parameters({ 'basic.to_if_alone_timeout_milliseconds': 200 }),
])
