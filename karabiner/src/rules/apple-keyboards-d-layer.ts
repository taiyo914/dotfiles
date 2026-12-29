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

const layerActive = 'd_layer'
const layerUsed = 'd_used'
const pressedAt = 'd_down_ms'

// D を押している間にキーを押したときに出すキー。左の列はカーソルの左を、右の列はカーソルの右を消す
// 上の段は内側が行頭・行末まで、外側が 1 単語。真ん中の段は内側が 1 文字、外側が 2 文字
const layerKeys: Record<string, ToEvent[]> = {
  y: [toKey('delete_or_backspace', 'left_option')],
  u: [toKey('delete_or_backspace', 'left_command')],
  // 行末までを消すふつうのキーがないので、macOS の入力欄やシェルで行末まで消す Ctrl+K を送る
  i: [toKey('k', 'left_control')],
  o: [toKey('delete_forward', 'left_option')],
  // 日本語の単語の区切りはアプリによって違い、Option での単語削除はどこまで消えるか予想しにくいので、2 文字ずつ消す
  // Karabiner は最後のキーだけを離すまで押したままにするので、押し続けると 2 文字消したあと 1 文字ずつ消し続ける
  h: [toKey('delete_or_backspace'), toKey('delete_or_backspace')],
  j: [toKey('delete_or_backspace')],
  k: [toKey('delete_forward')],
  l: [toKey('delete_forward'), toKey('delete_forward')],
}

const tapEvent = toKey('d')

const setVar = (name: string, value: number): ToEvent => ({ set_variable: { name, value } })
const setNow = (name: string): ToEvent => ({ set_variable: { name, expression: 'system.now.milliseconds' } })
const ifLayerUnused = { type: 'variable_if', name: layerUsed, value: 0 } as const
const withConditions = (event: ToEvent, conditions: Condition[]): ToEvent => ({
  ...event,
  conditions: [...conditions, ...(event.conditions ?? [])],
})

// D を押してすぐにレイヤーのキーを押したとき、レイヤーか文章かの判定を保留しているキーの番号。0 なら保留していない
const pendingKey = 'd_pending_key'
const pendingKeys = Object.keys(layerKeys)
const ifPending = (key: FromKeyCode) =>
  ({ type: 'variable_if', name: pendingKey, value: pendingKeys.indexOf(key) + 1 }) as const
const ifDHeld = { type: 'variable_if', name: layerActive, value: 1 } as const
const ifDReleased = { type: 'variable_if', name: layerActive, value: 0 } as const

// D を実際に押している間は 1 になる変数。d_layer は文章と判定した時点で 0 に戻るので、それとは別に覚えておく
const physicallyHeld = 'd_held'

// D を押したとき・離したときに記録する。Space やかなキーのルールが先に D を受けたときも記録できるように、ほかのルールからも使う
export const recordDPressed: ToEvent[] = [setVar(physicallyHeld, 1), setNow(pressedAt)]
export const recordDReleased: ToEvent[] = [setVar(physicallyHeld, 0)]

// D を離す前に、このルールより上のルールが受けるキーを押したとき、文章を打っているとみなして d を先に入力する。d を入力し終えていれば何もしない
export const typeDBeforeNextKey: ToEvent[] = [tapEvent, setVar(layerActive, 0), setVar(layerUsed, 1)].map((e) =>
  withConditions(e, [{ type: 'variable_if', name: layerActive, value: 1 }, ifLayerUnused]),
)

// 保留していたキーを、文章を打っていたものとして d のあとに入力する
const typeAfterD = (key: FromKeyCode, conditions: Condition[]): ToEvent[] => [
  ...[tapEvent, toKey(key as ToKeyCode)].map((e) => withConditions(e, conditions)),
  withConditions(setVar(layerActive, 0), conditions),
]

// D を押してから 0.125 秒以内にレイヤーのキーを押したら、すぐには何も出さず、先に離したほうで決める
// adjust の dj のように、D を離す前に J を押してしまう打ち方と見分けるため
// そのキーを先に離したら（D はまだ押している）レイヤーのキー、D を先に離したら文章として d とそのキーを入力する
// 離す前にほかのキーを押したら、文章を打っているとみなして d とそのキーを先に入力する
function pendingLayerKey(key: FromKeyCode, events: ToEvent[]) {
  return map(key, null, 'any')
    .to([setVar(pendingKey, pendingKeys.indexOf(key) + 1), setVar(layerUsed, 1)])
    .toAfterKeyUp([
      ...events.map((e) => withConditions(e, [ifPending(key), ifDHeld])),
      ...typeAfterD(key, [ifPending(key), ifDReleased]),
      setVar(pendingKey, 0),
    ])
    .toDelayedAction([], [...typeAfterD(key, [ifPending(key)]), setVar(pendingKey, 0)])
    .parameters({ 'basic.to_delayed_action_delay_milliseconds': 1000 })
    .condition(
      ifVar(pendingKey, 0),
      ifVar(layerActive, 1),
      ifExpression(`system.now.milliseconds - ${pressedAt} < 125`),
    )
}

// D 長押しで削除レイヤー、タップで d にする
export default rule('apple-keyboards-d-layer', ifAppleKeyboards).manipulators([
  // 保留していたキーは、次のキーを押したときに toDelayedAction のキャンセルで入力される
  // Karabiner はキャンセルの処理も上のマニピュレーターから順に動かすので、一番上に置いて、次のキーより先に入力されるようにする
  ...Object.entries(layerKeys).map(([key, events]) => pendingLayerKey(key as FromKeyCode, events)),

  // 修飾キーと一緒に押したとき（Shift+D や Cmd+D、Ctrl+D）は、レイヤーにせず D のまま通す
  map('d')
    .to([setVar(layerActive, 1), setVar(layerUsed, 0), ...recordDPressed])
    .toAfterKeyUp([setVar(layerActive, 0), ...recordDReleased, { ...tapEvent, conditions: [ifLayerUnused] }]),

  ...Object.entries(layerKeys).map(([key, events]) =>
    map(key as FromKeyCode, null, 'any')
      .to([setVar(layerUsed, 1), ...events])
      .condition(ifVar(layerActive, 1)),
  ),

  // 文章と判定したあとも D を押し続けていたら、D を押してから 0.25 秒たったところで、レイヤーのキーをまた使えるようにする
  // これがないと、D を離すまで jjjj のように文字が入力され続ける
  // 修飾キーと一緒のときは、Cmd+J などのショートカットのつもりで押したとみなして戻さない
  ...Object.entries(layerKeys).map(([key, events]) =>
    map(key as FromKeyCode, null, 'caps_lock')
      .to(events)
      .condition(ifVar(physicallyHeld, 1), ifExpression(`system.now.milliseconds - ${pressedAt} >= 250`)),
  ),

  // レイヤーを使う前にほかのキーを押したら、文章を打っているとみなして d とそのキーを順番に出す
  // 修飾キーもここで受けるのは、D を離す前に Shift などを押したとき、d が大文字やショートカットにならないようにするため
  map({ any: 'key_code', modifiers: { optional: ['any'] } })
    .to([tapEvent, setVar(layerActive, 0), setVar(layerUsed, 1), { from_event: true }])
    .condition(ifVar(layerActive, 1), ifVar(layerUsed, 0)),
])
