import { map, rule } from 'karabiner.ts'

// Ctrl+H / Ctrl+D 以外の消し方に慣れる練習のため、ctrl-emacs の Ctrl+H / Ctrl+D を押しても何も起きないようにする
// ctrl-emacs は下の段にあり、このルールの出力を受け取るので、Ctrl+H / Ctrl+D をそのまま出すと消せなくなる。そのため vk_none を出す
export default rule('ctrl-h-d-disabled').manipulators(
  (['h', 'd'] as const).map((key) => map(key, 'left_control').to('vk_none')),
)
