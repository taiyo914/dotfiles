import { map, rule } from 'karabiner.ts'
import { ifAppleKeyboards } from '../conditions.ts'

// 英数キーをタップしたら英数、200 ms 以上押すかほかのキーと一緒に押したら左 Command にする
export default rule('apple-keyboards-eisuu-hold-to-command', ifAppleKeyboards).manipulators([
  map('japanese_eisuu', null, 'any')
    .to('left_command')
    .toIfAlone('japanese_eisuu')
    .parameters({ 'basic.to_if_alone_timeout_milliseconds': 200 }),
])
