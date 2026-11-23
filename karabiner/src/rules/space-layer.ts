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
import { macbookLayout, magicKeyboardLayout, otherKeyboardsLayout, type KeyboardLayout } from '../keyboard-layouts.ts'
import { unlessImeComposing } from './ime-composing.ts'

const layerActive = 'space_layer'
const layerUsed = 'space_used'
const pressedAt = 'space_down_ms'
const tappedAt = 'space_tap_ms'

// Space を押している間にキーを押したときに出すキー。左手はカーソル移動と削除、右手は数字
const layerKeys = {
  e: toKey('up_arrow'),
  s: toKey('left_arrow'),
  d: toKey('down_arrow'),
  f: toKey('right_arrow'),
  a: toKey('left_arrow', 'left_command'),
  g: toKey('right_arrow', 'left_command'),
  w: toKey('left_arrow', 'left_option'),
  r: toKey('right_arrow', 'left_option'),
  q: toKey('delete_or_backspace', 'left_option'),
  t: toKey('delete_forward'),
  h: toKey('0'),
  j: toKey('1'),
  k: toKey('2'),
  l: toKey('3'),
  // US 配列で L の右にあるキー。キーボードごとの物理キーは keyboard-layouts.ts の physicalKey で決まる
  semicolon: toKey('4'),
  y: toKey('5'),
  u: toKey('6'),
  i: toKey('7'),
  o: toKey('8'),
  p: toKey('9'),
}

// Space をタップしたときに出すキー。Space を入力して英数に切り替える
const tapEvents: ToEvent[] = [toKey('spacebar'), unlessImeComposing(toKey('japanese_eisuu'))]

const setVar = (name: string, value: number): ToEvent => ({ set_variable: { name, value } })
const setNow = (name: string): ToEvent => ({ set_variable: { name, expression: 'system.now.milliseconds' } })
const ifLayerUnused = { type: 'variable_if', name: layerUsed, value: 0 } as const
const withConditions = (event: ToEvent, conditions: Condition[]): ToEvent => ({
  ...event,
  conditions: [...conditions, ...(event.conditions ?? [])],
})

const layouts = [magicKeyboardLayout, macbookLayout, otherKeyboardsLayout]

// Space を押してすぐにレイヤーのキーを押したとき、レイヤーか文章かの判定を保留しているキーの番号。0 なら保留していない
const pendingKey = 'space_pending_key'
const pendingPhysicalKeys = [
  ...new Set(layouts.flatMap((layout) => Object.keys(layerKeys).map((key) => layout.physicalKey(key as FromKeyCode)))),
]
const ifPending = (physicalKey: FromKeyCode) =>
  ({ type: 'variable_if', name: pendingKey, value: pendingPhysicalKeys.indexOf(physicalKey) + 1 }) as const
const ifSpaceHeld = { type: 'variable_if', name: layerActive, value: 1 } as const
const ifSpaceReleased = { type: 'variable_if', name: layerActive, value: 0 } as const

// 保留していたキーを、文章を打っていたものとして Space のあとに入力する
const typeAfterSpace = (physicalKey: FromKeyCode, conditions: Condition[]): ToEvent[] => [
  ...[...tapEvents, toKey(physicalKey as ToKeyCode)].map((e) => withConditions(e, conditions)),
  withConditions(setVar(layerActive, 0), conditions),
]

// Space を押してから 0.125 秒以内にレイヤーのキーを押したら、すぐには何も出さず、先に離したほうで決める
// そのキーを先に離したら（Space はまだ押している）レイヤーのキー、Space を先に離したら文章として Space とそのキーを入力する
// 離す前にほかのキーを押したら、文章を打っているとみなして Space とそのキーを先に入力する
function pendingLayerKey(layout: KeyboardLayout, key: string, event: ToEvent) {
  const physicalKey = layout.physicalKey(key as FromKeyCode)
  return map(physicalKey, null, 'any')
    .to([setVar(pendingKey, pendingPhysicalKeys.indexOf(physicalKey) + 1), setVar(layerUsed, 1)])
    .toAfterKeyUp([
      withConditions(layout.beforeLayout(event), [ifPending(physicalKey), ifSpaceHeld]),
      ...typeAfterSpace(physicalKey, [ifPending(physicalKey), ifSpaceReleased]),
      setVar(pendingKey, 0),
    ])
    .toDelayedAction([], [...typeAfterSpace(physicalKey, [ifPending(physicalKey)]), setVar(pendingKey, 0)])
    .parameters({ 'basic.to_delayed_action_delay_milliseconds': 1000 })
    .condition(ifVar(layerActive, 1), layout.condition, ifExpression(`system.now.milliseconds - ${pressedAt} < 125`))
}

// Space 長押しで矢印・削除レイヤー、タップで Space ＋ 英数にする
export default rule('space-layer').manipulators([
  // 判定を保留しているキーがあるときにほかのキーを押したら、保留していたキーは pendingLayerKey の toDelayedAction で先に入力されるので、押したキーはそのまま出す
  // 保留を解除したときの変数の変更が、このキーの判定より先に反映されるかわからないため、反映されていない場合に備えて置いている
  map({ any: 'key_code', modifiers: { optional: ['any'] } })
    .to([setVar(layerActive, 0), setVar(layerUsed, 1), { from_event: true }])
    .condition(ifVar(pendingKey, 0).unless()),

  // Space をタップした直後にもう一度押したら、レイヤーにせず Space を連続で入力する
  map('spacebar', null, 'any')
    .to([tapEvents[1], tapEvents[0]])
    .condition(ifExpression(`system.now.milliseconds - ${tappedAt} < 200`)),

  map('spacebar', null, 'any')
    .to([setVar(layerActive, 1), setVar(layerUsed, 0), setNow(pressedAt)])
    .toAfterKeyUp([
      setVar(layerActive, 0),
      ...tapEvents.map((e) => ({ ...e, conditions: [ifLayerUnused, ...(e.conditions ?? [])] })),
      { ...setNow(tappedAt), conditions: [ifLayerUnused] },
    ]),

  ...layouts.flatMap((layout) => Object.entries(layerKeys).map(([key, event]) => pendingLayerKey(layout, key, event))),

  // Space を押してから 0.125 秒以内にレイヤーのキー以外を押したら、文章を速く打っているとみなして Space とそのキーを順番に出す
  map({ any: 'key_code', modifiers: { optional: ['any'] } })
    .to([...tapEvents, setVar(layerActive, 0), setVar(layerUsed, 1), { from_event: true }])
    .condition(ifVar(layerActive, 1), ifExpression(`system.now.milliseconds - ${pressedAt} < 125`)),

  // キーボードごとに、右手を置く位置のキーで受けて、キーを入れ替える下の段のルールを通ったあとに表のとおりのキーになるキーを出す
  ...layouts.flatMap((layout) =>
    Object.entries(layerKeys).map(([key, event]) =>
      map(layout.physicalKey(key as FromKeyCode), null, 'any')
        .to([setVar(layerUsed, 1), layout.beforeLayout(event)])
        .condition(ifVar(layerActive, 1), layout.condition),
    ),
  ),

  map({ any: 'key_code', modifiers: { optional: ['any'] } })
    .to([setVar(layerUsed, 1), { from_event: true }])
    .condition(ifVar(layerActive, 1)),
])
