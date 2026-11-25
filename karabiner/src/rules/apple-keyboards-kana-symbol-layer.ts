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
import { appleKeyboardsLayout } from '../keyboard-layouts.ts'

const { physicalKey, keyBeforeLayout, beforeLayout } = appleKeyboardsLayout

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
  u: toKey('9', 'left_shift'), // (
  i: toKey('0', 'left_shift'), // )
  p: toKey('equal_sign', 'left_shift'), // +
  a: toKey('2', 'left_shift'), // @
  s: toKey('8', 'left_shift'), // *
  d: toKey('4', 'left_shift'), // $
  g: toKey('grave_accent_and_tilde'), // `
  h: toKey('3', 'left_shift'), // #
  j: toKey('open_bracket'), // [
  k: toKey('close_bracket'), // ]
  x: toKey('1', 'left_shift'), // !
  // : / ; のキー。Shift なしで : になるのは、下の段の apple-keyboards-custom-layout が「単独なら :、Shift と一緒なら ;」にするため
  c: toKey('semicolon'),
  v: toKey('backslash', 'left_shift'), // |
  b: toKey('backslash'), // \
  n: toKey('7', 'left_shift'), // &
  m: toKey('5', 'left_shift'), // %
}

const tapEvent = toKey('japanese_kana')

const setVar = (name: string, value: number): ToEvent => ({ set_variable: { name, value } })
const setNow = (name: string): ToEvent => ({ set_variable: { name, expression: 'system.now.milliseconds' } })
const ifLayerUnused = { type: 'variable_if', name: layerUsed, value: 0 } as const
const withConditions = (event: ToEvent, conditions: Condition[]): ToEvent => ({
  ...event,
  conditions: [...conditions, ...(event.conditions ?? [])],
})

// かなキーを押してすぐにレイヤーのキーを押したとき、レイヤーか文章かの判定を保留しているキーの番号。0 なら保留していない
const pendingKey = 'kana_pending_key'
const pendingPhysicalKeys = Object.keys(layerKeys).map((key) => physicalKey(key as FromKeyCode))
const ifPending = (key: FromKeyCode) =>
  ({ type: 'variable_if', name: pendingKey, value: pendingPhysicalKeys.indexOf(key) + 1 }) as const
const ifKanaHeld = { type: 'variable_if', name: layerActive, value: 1 } as const
const ifKanaReleased = { type: 'variable_if', name: layerActive, value: 0 } as const

// 保留していたキーを、文章を打っていたものとしてかなのあとに入力する
const typeAfterKana = (key: FromKeyCode, conditions: Condition[]): ToEvent[] => [
  ...[beforeLayout(tapEvent), toKey(key as ToKeyCode)].map((e) => withConditions(e, conditions)),
  withConditions(setVar(layerActive, 0), conditions),
]

// かなキーを押してから 0.125 秒以内にレイヤーのキーを押したら、すぐには何も出さず、先に離したほうで決める
// そのキーを先に離したら（かなキーはまだ押している）記号、かなキーを先に離したら文章としてかなとそのキーを入力する
// 離す前にほかのキーを押したら、文章を打っているとみなしてかなとそのキーを先に入力する
function pendingLayerKey(key: string, event: ToEvent) {
  const pressed = physicalKey(key as FromKeyCode)
  return map(pressed, null, 'any')
    .to([setVar(pendingKey, pendingPhysicalKeys.indexOf(pressed) + 1), setVar(layerUsed, 1)])
    .toAfterKeyUp([
      withConditions(beforeLayout(event), [ifPending(pressed), ifKanaHeld]),
      ...typeAfterKana(pressed, [ifPending(pressed), ifKanaReleased]),
      setVar(pendingKey, 0),
    ])
    .toDelayedAction([], [...typeAfterKana(pressed, [ifPending(pressed)]), setVar(pendingKey, 0)])
    .parameters({ 'basic.to_delayed_action_delay_milliseconds': 1000 })
    .condition(ifVar(layerActive, 1), ifExpression(`system.now.milliseconds - ${pressedAt} < 125`))
}

// かなキー長押しで記号レイヤー、タップでかなにする
// 配列のルールでかなキーになる物理キーで受け、配列のルールを通ったあとにかなになるキーを出す
export default rule('apple-keyboards-kana-symbol-layer', ifAppleKeyboards).manipulators([
  // 判定を保留しているキーがあるときにほかのキーを押したら、保留していたキーは pendingLayerKey の toDelayedAction で先に入力されるので、押したキーはそのまま出す
  // 保留を解除したときの変数の変更が、このキーの判定より先に反映されるかわからないため、反映されていない場合に備えて置いている
  map({ any: 'key_code', modifiers: { optional: ['any'] } })
    .to([setVar(layerActive, 0), setVar(layerUsed, 1), { from_event: true }])
    .condition(ifVar(pendingKey, 0).unless()),

  map(keyBeforeLayout('japanese_kana') as FromKeyCode, null, 'any')
    .to([setVar(layerActive, 1), setVar(layerUsed, 0), setNow(pressedAt)])
    .toAfterKeyUp([setVar(layerActive, 0), { ...beforeLayout(tapEvent), conditions: [ifLayerUnused] }]),

  ...Object.entries(layerKeys).map(([key, event]) => pendingLayerKey(key, event)),

  // かなキーを押してから 0.125 秒以内にレイヤーのキー以外を押したら、文章を速く打っているとみなして、かなとそのキーを順番に出す
  map({ any: 'key_code', modifiers: { optional: ['any'] } })
    .to([beforeLayout(tapEvent), setVar(layerActive, 0), setVar(layerUsed, 1), { from_event: true }])
    .condition(ifVar(layerActive, 1), ifExpression(`system.now.milliseconds - ${pressedAt} < 125`)),

  ...Object.entries(layerKeys).map(([key, event]) =>
    map(physicalKey(key as FromKeyCode), null, 'any')
      .to([setVar(layerUsed, 1), beforeLayout(event)])
      .condition(ifVar(layerActive, 1)),
  ),

  map({ any: 'key_code', modifiers: { optional: ['any'] } })
    .to([setVar(layerUsed, 1), { from_event: true }])
    .condition(ifVar(layerActive, 1)),
])
