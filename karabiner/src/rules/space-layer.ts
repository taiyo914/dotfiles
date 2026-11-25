import {
  ifExpression,
  ifVar,
  map,
  rule,
  toKey,
  type Condition,
  type ConditionBuilder,
  type FromKeyCode,
  type ToEvent,
  type ToKeyCode,
} from 'karabiner.ts'
import { ifAppleKeyboards, ifOtherKeyboards } from '../conditions.ts'
import { unlessImeComposing } from './ime-composing.ts'

const layerActive = 'space_layer'
const layerUsed = 'space_used'
const pressedAt = 'space_down_ms'
const tappedAt = 'space_tap_ms'

// Space を押している間にキーを押したときに出すキー。左手はカーソル移動と削除、右手は数字
const commonLayerKeys = {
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
  // かなキーのタップはかなに切り替えるので、Space と一緒に押したら英数に切り替える
  japanese_kana: toKey('japanese_eisuu'),
  h: toKey('0'),
  j: toKey('1'),
  k: toKey('2'),
  l: toKey('3'),
  y: toKey('5'),
  u: toKey('6'),
  i: toKey('7'),
  o: toKey('8'),
  p: toKey('9'),
}

type LayerKey = { key: FromKeyCode; event: ToEvent; condition?: ConditionBuilder }

// 4 は L の右のキーに置く。内蔵キーボードと Magic Keyboard では配列の付け替え（src/apple-keyboards-layout.ts）で L の右のキーが - になるので、キーボードごとに受けるキーを変える
const layerKeys: LayerKey[] = [
  ...Object.entries(commonLayerKeys).map(([key, event]) => ({ key: key as FromKeyCode, event })),
  { key: 'hyphen', event: toKey('4'), condition: ifAppleKeyboards },
  { key: 'semicolon', event: toKey('4'), condition: ifOtherKeyboards },
]

// Space をタップしたときに出すキー。Space を入力して英数に切り替える
const tapEvents: ToEvent[] = [toKey('spacebar'), unlessImeComposing(toKey('japanese_eisuu'))]

const setVar = (name: string, value: number): ToEvent => ({ set_variable: { name, value } })
const setNow = (name: string): ToEvent => ({ set_variable: { name, expression: 'system.now.milliseconds' } })
const ifLayerUnused = { type: 'variable_if', name: layerUsed, value: 0 } as const
const withConditions = (event: ToEvent, conditions: Condition[]): ToEvent => ({
  ...event,
  conditions: [...conditions, ...(event.conditions ?? [])],
})

const onKeyboard = (condition?: ConditionBuilder) => (condition ? [condition] : [])

// Space を押してすぐにレイヤーのキーを押したとき、レイヤーか文章かの判定を保留しているキーの番号。0 なら保留していない
const pendingKey = 'space_pending_key'
const pendingKeys = layerKeys.map(({ key }) => key)
const ifPending = (key: FromKeyCode) =>
  ({ type: 'variable_if', name: pendingKey, value: pendingKeys.indexOf(key) + 1 }) as const
const ifSpaceHeld = { type: 'variable_if', name: layerActive, value: 1 } as const
const ifSpaceReleased = { type: 'variable_if', name: layerActive, value: 0 } as const

// 保留していたキーを、文章を打っていたものとして Space のあとに入力する
const typeAfterSpace = (key: FromKeyCode, conditions: Condition[]): ToEvent[] => [
  ...[...tapEvents, toKey(key as ToKeyCode)].map((e) => withConditions(e, conditions)),
  withConditions(setVar(layerActive, 0), conditions),
]

// Space を押してから 0.125 秒以内にレイヤーのキーを押したら、すぐには何も出さず、先に離したほうで決める
// そのキーを先に離したら（Space はまだ押している）レイヤーのキー、Space を先に離したら文章として Space とそのキーを入力する
// 離す前にほかのキーを押したら、文章を打っているとみなして Space とそのキーを先に入力する
function pendingLayerKey({ key, event, condition }: LayerKey) {
  return map(key, null, 'any')
    .to([setVar(pendingKey, pendingKeys.indexOf(key) + 1), setVar(layerUsed, 1)])
    .toAfterKeyUp([
      withConditions(event, [ifPending(key), ifSpaceHeld]),
      ...typeAfterSpace(key, [ifPending(key), ifSpaceReleased]),
      setVar(pendingKey, 0),
    ])
    .toDelayedAction([], [...typeAfterSpace(key, [ifPending(key)]), setVar(pendingKey, 0)])
    .parameters({ 'basic.to_delayed_action_delay_milliseconds': 1000 })
    .condition(
      ifVar(layerActive, 1),
      ...onKeyboard(condition),
      ifExpression(`system.now.milliseconds - ${pressedAt} < 125`),
    )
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

  ...layerKeys.map(pendingLayerKey),

  // Space を押してから 0.125 秒以内にレイヤーのキー以外を押したら、文章を速く打っているとみなして Space とそのキーを順番に出す
  map({ any: 'key_code', modifiers: { optional: ['any'] } })
    .to([...tapEvents, setVar(layerActive, 0), setVar(layerUsed, 1), { from_event: true }])
    .condition(ifVar(layerActive, 1), ifExpression(`system.now.milliseconds - ${pressedAt} < 125`)),

  ...layerKeys.map(({ key, event, condition }) =>
    map(key, null, 'any')
      .to([setVar(layerUsed, 1), event])
      .condition(ifVar(layerActive, 1), ...onKeyboard(condition)),
  ),

  map({ any: 'key_code', modifiers: { optional: ['any'] } })
    .to([setVar(layerUsed, 1), { from_event: true }])
    .condition(ifVar(layerActive, 1)),
])
