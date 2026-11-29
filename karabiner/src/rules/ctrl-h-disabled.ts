import { map, rule } from 'karabiner.ts'

// 左 Ctrl ＋ H を押しても何も起きないようにする。Backspace を左 Ctrl のタップで打つ練習のため。慣れたら消す
export default rule('ctrl-h-disabled').manipulators([map('h', 'left_control').toNone()])
