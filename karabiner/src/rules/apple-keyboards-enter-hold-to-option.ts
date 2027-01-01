import { map, rule } from 'karabiner.ts'
import { ifAppleKeyboards } from '../conditions.ts'

// Enter をタップしたら Enter、200 ms 以上押すかほかのキーと一緒に押したら右 Option にする
export default rule('apple-keyboards-enter-hold-to-option', ifAppleKeyboards).manipulators([
  map('return_or_enter', null, 'any')
    .to('right_option')
    .toIfAlone('return_or_enter')
    .parameters({ 'basic.to_if_alone_timeout_milliseconds': 200 }),
])
