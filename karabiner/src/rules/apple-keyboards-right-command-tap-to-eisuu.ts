import { map, rule, toKey, type FromKeyCode } from 'karabiner.ts'
import { ifAppleKeyboards } from '../conditions.ts'
import { appleKeyboardsLayout } from '../keyboard-layouts.ts'

const { keyBeforeLayout, beforeLayout } = appleKeyboardsLayout

// 右 Command をタップしたら英数、200 ms 以上押すかほかのキーと一緒に押したら右 Command にする
// 配列のルールで右 Command になる物理キー（かなキー）で受け、配列のルールを通ったあとに右 Command になるキーを出す
export default rule('apple-keyboards-right-command-tap-to-eisuu', ifAppleKeyboards).manipulators([
  map(keyBeforeLayout('right_command') as FromKeyCode, null, 'any')
    .to(beforeLayout(toKey('right_command')))
    .toIfAlone('japanese_eisuu')
    .parameters({ 'basic.to_if_alone_timeout_milliseconds': 200 }),
])
