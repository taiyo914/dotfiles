import { map, rule } from 'karabiner.ts'
import { ifAppleKeyboards } from '../conditions.ts'

// 下の段の左の修飾キーを、左から caps lock・Option・Ctrl・Command（英数のキー）の並びにする。上の段の Tab（Option）・Ctrl と同じ順番
// Simple Modifications で付け替えないのは、左 Ctrl にすると apple-keyboards-ctrl-tap-to-backspace に当たり、タップで Backspace になってしまうため
export default rule('apple-keyboards-bottom-modifiers', ifAppleKeyboards).manipulators([
  map('left_command', null, 'any').to('left_control'),
])
