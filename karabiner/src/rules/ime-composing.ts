import { ifInputSource, map, rule, type ToEvent } from 'karabiner.ts'

// 日本語の入力途中（変換が確定する前）なら 1、そうでなければ 0 になる変数
export const imeComposing = 'ime_composing'

// 日本語入力で打つと入力途中になるキー。アルファベットだけでなく、数字や記号も入力途中になる（- の「ー」など）
const composingKeys = [
  ...'abcdefghijklmnopqrstuvwxyz1234567890'.split(''),
  'hyphen',
  'equal_sign',
  'open_bracket',
  'close_bracket',
  'backslash',
  'non_us_pound',
  'semicolon',
  'quote',
  'grave_accent_and_tilde',
  'comma',
  'period',
  'slash',
  'international1',
  'international3',
] as Array<'a'>

// 日本語入力で文字を打ったら入力途中、Enter・英数・かなで確定したとみなす
export default rule('ime-composing').manipulators([
  ...(['return_or_enter', 'japanese_eisuu', 'japanese_kana'] as const).map((key) =>
    map(key, null, 'any').to(key).toVar(imeComposing, 0),
  ),
  ...composingKeys.map((key) =>
    map(key, null, ['shift', 'caps_lock'])
      .to(key)
      .toVar(imeComposing, 1)
      .condition(ifInputSource({ language: '^ja$' })),
  ),
  // Ctrl + Backspace は確定した文字を変換の途中に戻すキーなので、入力途中とみなす
  map('delete_or_backspace', 'control', 'caps_lock')
    .to('delete_or_backspace', 'left_control')
    .toVar(imeComposing, 1)
    .condition(ifInputSource({ language: '^ja$' })),
  // Esc で入力途中の文字を全部消したあとも 1 のまま残ると、LINE で Enter が改行ではなく送信になってしまうので、0 に戻す
  map('escape', null, 'caps_lock').to('escape').toVar(imeComposing, 0),
])

// 日本語の入力途中でないときだけ出すキーにする
export function unlessImeComposing(event: ToEvent): ToEvent {
  return { ...event, conditions: [{ type: 'variable_if', name: imeComposing, value: 0 }] }
}
