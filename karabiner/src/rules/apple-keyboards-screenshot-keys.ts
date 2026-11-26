import { map, rule } from 'karabiner.ts'
import { ifAppleKeyboards } from '../conditions.ts'

// JIS の ^ / ¥ のキー（配列の付け替えで F18 / F19 にしたキー）で、スクリーンショットを撮る
// ^ は macOS の「範囲を選んでクリップボードに撮る」（Cmd+Ctrl+Shift+4）、¥ は Shottr のスクリーンショット（Cmd+Shift+2）
export default rule('apple-keyboards-screenshot-keys', ifAppleKeyboards).manipulators([
  map('f18', null, 'any').to('4', ['command', 'control', 'shift']),
  map('f19', null, 'any').to('2', ['command', 'shift']),
])
