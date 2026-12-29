import {
  ifExpression,
  ifVar,
  map,
  rule,
  toKey,
  type Condition,
  type FromKeyCode,
  type ToEvent,
  type ToKeyCode,
} from 'karabiner.ts'
import { ifAppleKeyboards } from '../conditions.ts'
import { recordDPressed, recordDReleased } from './apple-keyboards-d-layer.ts'

const layerActive = 'kana_layer'
const layerUsed = 'kana_used'
const pressedAt = 'kana_down_ms'

// かなキーを押している間にキーを押したときに出す記号。CLine46 の記号レイヤー（zmk-config の layer_2）と同じ位置にする
const layerKeys: Record<string, ToEvent> = {
  q: toKey('quote'), // '
  w: toKey('quote', 'left_shift'), // "
  e: toKey('equal_sign'), // =
  r: toKey('6', 'left_shift'), // ^
  t: toKey('grave_accent_and_tilde', 'left_shift'), // ~
  y: toKey('slash', 'left_shift'), // ?
  u: toKey('9', 'left_shift'), // (
  i: toKey('0', 'left_shift'), // )
  o: toKey('open_bracket', 'left_shift'), // {
  p: toKey('close_bracket', 'left_shift'), // }
  a: toKey('2', 'left_shift'), // @
  s: toKey('8', 'left_shift'), // *
  d: toKey('4', 'left_shift'), // $
  f: toKey('slash'), // /
  g: toKey('grave_accent_and_tilde'), // `
  h: toKey('3', 'left_shift'), // #
  j: toKey('open_bracket'), // [
  k: toKey('close_bracket'), // ]
  l: toKey('comma', 'left_shift'), // <
  hyphen: toKey('period', 'left_shift'), // >
  z: toKey('equal_sign', 'left_shift'), // +
  x: toKey('1', 'left_shift'), // !
  // : / ; のキー。Shift なしで : になるのは、下の段の apple-keyboards-colon-first が「単独なら :、Shift と一緒なら ;」にするため
  c: toKey('semicolon'),
  v: toKey('backslash', 'left_shift'), // |
  b: toKey('backslash'), // \
  n: toKey('7', 'left_shift'), // &
  m: toKey('5', 'left_shift'), // %
}

const tapEvent = toKey('japanese_kana')

const modifierKeys: FromKeyCode[] = [
  'left_shift',
  'right_shift',
  'left_control',
  'right_control',
  'left_option',
  'right_option',
  'left_command',
  'right_command',
  'fn',
]

const setVar = (name: string, value: number): ToEvent => ({ set_variable: { name, value } })
const setNow = (name: string): ToEvent => ({ set_variable: { name, expression: 'system.now.milliseconds' } })
const ifLayerUnused = { type: 'variable_if', name: layerUsed, value: 0 } as const
const withConditions = (event: ToEvent, conditions: Condition[]): ToEvent => ({
  ...event,
  conditions: [...conditions, ...(event.conditions ?? [])],
})

// かなキーを押してすぐにレイヤーのキーを押したとき、レイヤーか文章かの判定を保留しているキーの番号。0 なら保留していない
const pendingKey = 'kana_pending_key'
const pendingKeys = Object.keys(layerKeys)
const ifPending = (key: FromKeyCode) =>
  ({ type: 'variable_if', name: pendingKey, value: pendingKeys.indexOf(key) + 1 }) as const
const ifKanaHeld = { type: 'variable_if', name: layerActive, value: 1 } as const
const ifKanaReleased = { type: 'variable_if', name: layerActive, value: 0 } as const

// 保留していたキーを、文章を打っていたものとしてかなのあとに入力する
const typeAfterKana = (key: FromKeyCode, conditions: Condition[]): ToEvent[] => [
  ...[tapEvent, toKey(key as ToKeyCode)].map((e) => withConditions(e, conditions)),
  withConditions(setVar(layerActive, 0), conditions),
]

// かなキーを押してから 0.125 秒以内にレイヤーのキーを押したら、すぐには何も出さず、先に離したほうで決める
// そのキーを先に離したら（かなキーはまだ押している）記号、かなキーを先に離したら文章としてかなとそのキーを入力する
// 離す前にほかのキーを押したら、文章を打っているとみなしてかなとそのキーを先に入力する
// 判定を保留しているキーがあるときは、次のキーを保留せず、保留していたキーを出したあとに普通に入力させる
function pendingLayerKey(key: FromKeyCode, event: ToEvent) {
  return map(key, null, 'any')
    // D を押したまま文章と判定したときに、D レイヤーを使えるようにする
    .to([setVar(pendingKey, pendingKeys.indexOf(key) + 1), setVar(layerUsed, 1), ...(key === 'd' ? recordDPressed : [])])
    .toAfterKeyUp([
      withConditions(event, [ifPending(key), ifKanaHeld]),
      ...typeAfterKana(key, [ifPending(key), ifKanaReleased]),
      setVar(pendingKey, 0),
      ...(key === 'd' ? recordDReleased : []),
    ])
    .toDelayedAction([], [...typeAfterKana(key, [ifPending(key)]), setVar(pendingKey, 0)])
    .parameters({ 'basic.to_delayed_action_delay_milliseconds': 1000 })
    .condition(
      ifVar(pendingKey, 0),
      ifVar(layerActive, 1),
      ifExpression(`system.now.milliseconds - ${pressedAt} < 125`),
    )
}

// かなキー長押しで記号レイヤー、タップでかなにする
export default rule('apple-keyboards-kana-symbol-layer', ifAppleKeyboards).manipulators([
  // 保留していたキーは、次のキーを押したときに toDelayedAction のキャンセルで入力される
  // Karabiner はキャンセルの処理も上のマニピュレーターから順に動かすので、一番上に置いて、次のキーより先に入力されるようにする
  ...Object.entries(layerKeys).map(([key, event]) => pendingLayerKey(key as FromKeyCode, event)),

  map('japanese_kana', null, 'any')
    .to([setVar(layerActive, 1), setVar(layerUsed, 0), setNow(pressedAt)])
    .toAfterKeyUp([setVar(layerActive, 0), { ...tapEvent, conditions: [ifLayerUnused] }]),

  // 修飾キーは文章を速く打っているかの判定に入れず、そのまま通す。かなキーのすぐあとに Shift を押しても、記号レイヤーが OFF にならないようにする
  ...modifierKeys.map((key) =>
    map(key, null, 'any')
      .to([setVar(layerUsed, 1), { from_event: true }])
      .condition(ifVar(layerActive, 1)),
  ),

  // かなキーを押してから 0.125 秒以内にレイヤーのキー以外を押したら、文章を速く打っているとみなして、かなとそのキーを順番に出す
  map({ any: 'key_code', modifiers: { optional: ['any'] } })
    .to([tapEvent, setVar(layerActive, 0), setVar(layerUsed, 1), { from_event: true }])
    .condition(ifVar(layerActive, 1), ifExpression(`system.now.milliseconds - ${pressedAt} < 125`)),

  ...Object.entries(layerKeys).map(([key, event]) =>
    map(key as FromKeyCode, null, 'any')
      .to([setVar(layerUsed, 1), event])
      .condition(ifVar(layerActive, 1)),
  ),

  map({ any: 'key_code', modifiers: { optional: ['any'] } })
    .to([setVar(layerUsed, 1), { from_event: true }])
    .condition(ifVar(layerActive, 1)),
])
