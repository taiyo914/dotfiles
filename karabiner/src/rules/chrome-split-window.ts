import { map, rule } from 'karabiner.ts'
import { ifChrome } from '../conditions.ts'

// Cmd+D で Chrome の新しいウィンドウを開いて、今のウィンドウと左右半分ずつに並べる（hammerspoon/chrome-split.lua のショートカット Cmd+Ctrl+Option+Shift+F13 を送る）
export default rule('chrome-split-window', ifChrome).manipulators([
  map('d', 'command').to('f13', ['command', 'control', 'option', 'shift']),
])
