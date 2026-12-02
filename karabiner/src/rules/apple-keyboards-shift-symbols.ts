import { map, rule } from 'karabiner.ts'
import { ifAppleKeyboards } from '../conditions.ts'

// Shift と一緒に押したときの記号を、, → !、. → ?、/ → \ にする
// ! と ? は 、。と同じく文の終わりに付ける記号の仲間、\ は / を左右反対にした記号なので、この組み合わせにする
// Cmd などと一緒のときは変えず、Cmd+Shift+. などのショートカットはそのまま使えるようにする
export default rule('apple-keyboards-shift-symbols', ifAppleKeyboards).manipulators([
  map('comma', 'shift', 'caps_lock').to('1', 'left_shift'),
  map('period', 'shift', 'caps_lock').to('slash', 'left_shift'),
  // / は右 Shift のタップで出すので、左 Shift を押しながら右 Shift をタップしたら \ を出す。長押しの動きは apple-keyboards-slash-hold-to-shift と同じ
  map('right_shift', 'shift', 'caps_lock')
    .to('right_shift')
    .toIfAlone('backslash')
    .parameters({ 'basic.to_if_alone_timeout_milliseconds': 200 }),
])
