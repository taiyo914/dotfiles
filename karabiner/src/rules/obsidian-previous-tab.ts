import { map, rule } from 'karabiner.ts'
import { ifObsidian } from '../conditions.ts'

// Cmd+[ で前のタブ（Obsidian の Ctrl+Shift+Tab）に移る
// Obsidian の設定で Cmd+[ を割り当てないのは、Cmd+[ が Obsidian に届かず効かないため（原因はわかっていない）
export default rule('obsidian-previous-tab', ifObsidian).manipulators([
  map('open_bracket', 'command').to('tab', ['control', 'shift']),
])
