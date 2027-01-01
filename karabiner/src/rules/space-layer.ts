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
import { recordDPressed, recordDReleased } from './apple-keyboards-d-layer.ts'
import {
  allowedModifiers,
  ifCommandNotReal,
  ifCommandSpaceSent,
  spaceOrCommandSpace,
  withCommandWhileHeld,
} from './apple-keyboards-right-command-tap-to-eisuu.ts'
import { unlessImeComposing } from './ime-composing.ts'

const layerActive = 'space_layer'
const layerUsed = 'space_used'
const pressedAt = 'space_down_ms'
const tappedAt = 'space_tap_ms'

// Space を押している間にキーを押したときに出すキー。左手はカーソル移動、右手は数字と計算の基本の記号
const commonLayerKeys = {
  e: toKey('up_arrow'),
  s: toKey('left_arrow'),
  d: toKey('down_arrow'),
  f: toKey('right_arrow'),
  // W / R で 1 単語、A / G で行頭・行末まで動かす
  w: toKey('left_arrow', 'left_option'),
  r: toKey('right_arrow', 'left_option'),
  a: toKey('left_arrow', 'left_command'),
  g: toKey('right_arrow', 'left_command'),
  // Q / T は Option+↓ / Option+↑。ふつうは段落の末尾・先頭へ動き、VS Code などでは今いる行を下・上へ移す
  q: toKey('down_arrow', 'left_option'),
  t: toKey('up_arrow', 'left_option'),
  // 下の段で、上の S / F の動きと、行頭・行末までを、選択しながら動かす
  x: toKey('left_arrow', 'left_shift'),
  v: toKey('right_arrow', 'left_shift'),
  z: toKey('left_arrow', ['left_command', 'left_shift']),
  b: toKey('right_arrow', ['left_command', 'left_shift']),
  // 今いる行をまるごと選択する（行頭に移ってから行末まで選択する）
  c: [toKey('left_arrow', 'left_command'), toKey('right_arrow', ['left_command', 'left_shift'])],
  // 数字はキーボードの数字の段と同じく 1 から始めて、0 を最後に置く
  h: toKey('1'),
  j: toKey('2'),
  k: toKey('3'),
  l: toKey('4'),
  y: toKey('6'),
  u: toKey('7'),
  i: toKey('8'),
  o: toKey('9'),
  p: toKey('0'),
  n: toKey('equal_sign', 'left_shift'), // +
  m: toKey('hyphen'),
  comma: toKey('8', 'left_shift'), // *
}

type LayerKey = {
  key: FromKeyCode
  events: ToEvent[]
  conditions?: Array<Condition | ConditionBuilder>
  // 一緒に押していてもよい修飾キー。書かなければ、どの修飾キーでもよい
  optional?: Array<(typeof allowedModifiers)[number]>
}

// 5 は L の右のキーに置く。内蔵キーボードと Magic Keyboard では配列の付け替え（src/apple-keyboards-layout.ts）で L の右のキーが - になるので、キーボードごとに受けるキーを変える
const layerKeys: LayerKey[] = [
  ...Object.entries(commonLayerKeys).map(([key, events]) => ({ key: key as FromKeyCode, events: [events].flat() })),
  { key: 'hyphen', events: [toKey('5')], conditions: [ifAppleKeyboards] },
  { key: 'semicolon', events: [toKey('5')], conditions: [ifOtherKeyboards] },
]

// 右 Command を押してすぐ Space を押すと、本物の Command が押されない。そのときだけ、レイヤーのキーに Command を付けて出す
// いつも付けないのは、本物の Command や左 Command が押されているときに付けると、Chrome の Cmd+↓ → Ctrl+Tab などで Command が余分に残るため
const layerKeysWithCommand: LayerKey[] = layerKeys.map(({ key, events, conditions = [] }) => ({
  key,
  events: withCommandWhileHeld(events),
  conditions: [...conditions, ...ifCommandNotReal],
  optional: [...allowedModifiers],
}))

// Space をタップしたときに英数に切り替えるかどうか。一時的に false にして、Space だけを入力するようにしている
const switchToEisuuOnTap = false

const eisuuOnTap: ToEvent[] = switchToEisuuOnTap ? [unlessImeComposing(toKey('japanese_eisuu'))] : []

// Space をタップしたときに出すキー。Space を入力して英数に切り替える
const tapEvents: ToEvent[] = [toKey('spacebar'), ...eisuuOnTap]

const shortcutModifierKeys: FromKeyCode[] = [
  'left_control',
  'right_control',
  'left_option',
  'right_option',
  'left_command',
  'right_command',
]

const setVar = (name: string, value: number): ToEvent => ({ set_variable: { name, value } })
const setNow = (name: string): ToEvent => ({ set_variable: { name, expression: 'system.now.milliseconds' } })
const ifLayerUnused = { type: 'variable_if', name: layerUsed, value: 0 } as const
const withConditions = (event: ToEvent, conditions: Condition[]): ToEvent => ({
  ...event,
  conditions: [...conditions, ...(event.conditions ?? [])],
})

// Space を押してすぐにレイヤーのキーを押したとき、レイヤーか文章かの判定を保留しているキーの番号。0 なら保留していない
const pendingKey = 'space_pending_key'
const pendingKeys = layerKeys.map(({ key }) => key)
const ifPending = (key: FromKeyCode) =>
  ({ type: 'variable_if', name: pendingKey, value: pendingKeys.indexOf(key) + 1 }) as const
export const ifSpaceHeld = { type: 'variable_if', name: layerActive, value: 1 } as const
const ifSpaceReleased = { type: 'variable_if', name: layerActive, value: 0 } as const

// 保留していたキーを、文章を打っていたものとして Space のあとに入力する
const typeAfterSpace = (key: FromKeyCode, conditions: Condition[]): ToEvent[] => [
  ...[...tapEvents, toKey(key as ToKeyCode)].map((e) => withConditions(e, conditions)),
  withConditions(setVar(layerActive, 0), conditions),
]

// Space を押してから 0.125 秒以内にレイヤーのキーを押したら、すぐには何も出さず、先に離したほうで決める
// そのキーを先に離したら（Space はまだ押している）レイヤーのキー、Space を先に離したら文章として Space とそのキーを入力する
// 離す前にほかのキーを押したら、文章を打っているとみなして Space とそのキーを先に入力する
// 判定を保留しているキーがあるときは、次のキーを保留せず、保留していたキーを出したあとに普通に入力させる
function pendingLayerKey({ key, events, conditions = [], optional }: LayerKey) {
  return map(key, null, optional ?? 'any')
    // D を押したまま文章と判定したときに、D レイヤーを使えるようにする
    .to([setVar(pendingKey, pendingKeys.indexOf(key) + 1), setVar(layerUsed, 1), ...(key === 'd' ? recordDPressed : [])])
    .toAfterKeyUp([
      ...events.map((e) => withConditions(e, [ifPending(key), ifSpaceHeld])),
      ...typeAfterSpace(key, [ifPending(key), ifSpaceReleased]),
      setVar(pendingKey, 0),
      ...(key === 'd' ? recordDReleased : []),
    ])
    .toDelayedAction([], [...typeAfterSpace(key, [ifPending(key)]), setVar(pendingKey, 0)])
    .parameters({ 'basic.to_delayed_action_delay_milliseconds': 1000 })
    .condition(
      ifVar(pendingKey, 0),
      ifVar(layerActive, 1),
      ...conditions,
      ifExpression(`system.now.milliseconds - ${pressedAt} < 125`),
    )
}

// Space 長押しで矢印・削除レイヤー、タップで Space ＋ 英数にする
export default rule('space-layer').manipulators([
  // 保留していたキーは、次のキーを押したときに toDelayedAction のキャンセルで入力される
  // Karabiner はキャンセルの処理も上のマニピュレーターから順に動かすので、一番上に置いて、次のキーより先に入力されるようにする
  ...[...layerKeysWithCommand, ...layerKeys].map(pendingLayerKey),

  // 右 Command を押したまま Space を素早く 2 回押したら、2 回目も Cmd+Space にする
  map('spacebar', null, 'any')
    .to('spacebar', 'right_command')
    .condition(ifExpression(`system.now.milliseconds - ${tappedAt} < 200`), ...ifCommandSpaceSent),

  // Space をタップした直後にもう一度押したら、レイヤーにせず Space を連続で入力する
  map('spacebar', null, 'any')
    .to([...tapEvents].reverse())
    .condition(ifExpression(`system.now.milliseconds - ${tappedAt} < 200`)),

  map('spacebar', null, 'any')
    .to([setVar(layerActive, 1), setVar(layerUsed, 0), setNow(pressedAt)])
    .toAfterKeyUp([
      setVar(layerActive, 0),
      ...[...spaceOrCommandSpace, ...eisuuOnTap].map((e) => withConditions(e, [ifLayerUnused])),
      { ...setNow(tappedAt), conditions: [ifLayerUnused] },
    ]),

  // Ctrl・Option・Command は文章を速く打っているかの判定に入れず、そのまま通す。Space のすぐあとに押しても、Ctrl+Option+1 などを出せるようにする
  // Shift は入れない。文章で Space のすぐあとに大文字を打つとき、Space が入力されなくなるため
  ...shortcutModifierKeys.map((key) =>
    map(key, null, 'any')
      .to([setVar(layerUsed, 1), { from_event: true }])
      .condition(ifVar(layerActive, 1)),
  ),

  // Space を押してから 0.125 秒以内にレイヤーのキー以外を押したら、文章を速く打っているとみなして Space とそのキーを順番に出す
  map({ any: 'key_code', modifiers: { optional: ['any'] } })
    .to([...tapEvents, setVar(layerActive, 0), setVar(layerUsed, 1), { from_event: true }])
    .condition(ifVar(layerActive, 1), ifExpression(`system.now.milliseconds - ${pressedAt} < 125`)),

  ...[...layerKeysWithCommand, ...layerKeys].map(({ key, events, conditions = [], optional }) =>
    map(key, null, optional ?? 'any')
      .to([setVar(layerUsed, 1), ...events])
      .condition(ifVar(layerActive, 1), ...conditions),
  ),

  map({ any: 'key_code', modifiers: { optional: ['any'] } })
    .to([setVar(layerUsed, 1), { from_event: true }])
    .condition(ifVar(layerActive, 1)),
])
