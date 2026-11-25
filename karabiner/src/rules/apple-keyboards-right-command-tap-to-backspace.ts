import { ifExpression, map, rule, toKey, type ToEvent } from 'karabiner.ts'
import { ifAppleKeyboards } from '../conditions.ts'

const tappedAt = 'right_command_tap_ms'

const setNow = (name: string): ToEvent => ({ set_variable: { name, expression: 'system.now.milliseconds' } })

// 右 Command をタップしたら Backspace、200 ms 以上押すかほかのキーと一緒に押したら右 Command にする
// 配列の付け替え（src/apple-keyboards-layout.ts）でかなキーと右 Command を入れ替えたので、実際に押すのは印字がかなのキー
export default rule('apple-keyboards-right-command-tap-to-backspace', ifAppleKeyboards).manipulators([
  // タップした直後にもう一度押したら、押している間 Backspace を連続で入力する。長押しは右 Command に使っているため
  map('right_command', null, 'any')
    .to('delete_or_backspace')
    .condition(ifExpression(`system.now.milliseconds - ${tappedAt} < 200`)),

  map('right_command', null, 'any')
    .to('right_command')
    .toIfAlone([toKey('delete_or_backspace'), setNow(tappedAt)])
    .parameters({ 'basic.to_if_alone_timeout_milliseconds': 200 }),
])
