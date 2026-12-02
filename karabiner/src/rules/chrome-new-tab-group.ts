import { map, rule } from 'karabiner.ts'
import { ifChrome } from '../conditions.ts'

// Cmd+N で新しいウィンドウの代わりに新しいタブグループを作る（Chrome のタブグループを作るキー Cmd+Ctrl+P を送る）。ウィンドウを増やさずにタブグループで分けるため
export default rule('chrome-new-tab-group', ifChrome).manipulators([
  map('n', 'command').to('p', ['command', 'control']),
])
