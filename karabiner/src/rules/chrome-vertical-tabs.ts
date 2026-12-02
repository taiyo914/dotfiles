import { map, rule } from 'karabiner.ts'
import { ifChrome } from '../conditions.ts'

// Cmd+B で縦のタブバーの表示を切り替える（Chrome の切り替えのキー Cmd+Shift+L を送る）
export default rule('chrome-vertical-tabs', ifChrome).manipulators([
  map('b', 'command').to('l', ['command', 'shift']),
])
