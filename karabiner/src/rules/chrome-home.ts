import { map, rule } from 'karabiner.ts'
import { ifChrome } from '../conditions.ts'

// Cmd+H でホームページを開く（Chrome のホームページを開くキー Cmd+Shift+H を送る）
export default rule('chrome-home', ifChrome).manipulators([
  map('h', 'command').to('h', ['command', 'shift']),
])
