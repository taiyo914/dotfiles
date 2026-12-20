import { map, rule } from 'karabiner.ts'
import { ifChrome } from '../conditions.ts'

// Cmd+I で開発者ツールを開く・閉じる（Chrome の開発者ツールのキー Cmd+Option+I を送る）
export default rule('chrome-devtools', ifChrome).manipulators([
  map('i', 'command').to('i', ['command', 'option']),
])
