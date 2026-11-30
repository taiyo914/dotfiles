import { map, rule } from 'karabiner.ts'
import { ifAppleKeyboards } from '../conditions.ts'

// 左 Ctrl ＋ H と、内蔵キーボードと Magic Keyboard の Backspace キーを押しても何も起きないようにする。Backspace を D ＋ J（apple-keyboards-d-layer）で打つ練習のため。慣れたら消す
// Backspace キーを内蔵キーボードと Magic Keyboard に限るのは、CLine46 は Ctrl のキーのタップで Backspace を送るため
// 1 段目に置くのは、D ＋ J が出す Backspace まで消さないため
export default rule('ctrl-h-disabled').manipulators([
  map('h', 'left_control').toNone(),
  map('delete_or_backspace').toNone().condition(ifAppleKeyboards),
])
