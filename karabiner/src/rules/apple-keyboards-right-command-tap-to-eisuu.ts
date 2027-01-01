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
import { recordDPressed, recordDReleased, typeDBeforeNextKey } from './apple-keyboards-d-layer.ts'
import { imeComposing } from './ime-composing.ts'

const undecidedOrCommand = 'rcmd_layer'
const usedWithOtherKey = 'rcmd_used'
const realCommandHeld = 'rcmd_real'
const pressedAt = 'rcmd_down_ms'
// 右 Command を押している間に Cmd+Space を出したら 1 になる変数
const commandSpaceSent = 'rcmd_space'

// 右 Command と一緒に押したとき、先に離したほうで Command か文章かを決めるキー
const targetKeys = [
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
  'return_or_enter',
  'delete_or_backspace',
  'delete_forward',
  'escape',
  'up_arrow',
  'down_arrow',
  'left_arrow',
  'right_arrow',
] as Array<FromKeyCode & ToKeyCode>

// 左 Command も押しているときは、Command と一緒に押したことがはっきりしているので、判定せずにそのまま通す
export const allowedModifiers = ['shift', 'control', 'option', 'caps_lock', 'fn'] as const

const setVar = (name: string, value: number): ToEvent => ({ set_variable: { name, value } })
const setNow = (name: string): ToEvent => ({ set_variable: { name, expression: 'system.now.milliseconds' } })
const withConditions = (event: ToEvent, conditions: Condition[]): ToEvent => ({
  ...event,
  conditions: [...conditions, ...(event.conditions ?? [])],
})

const ifHeld = { type: 'variable_if', name: undecidedOrCommand, value: 1 } as const
const ifReleased = { type: 'variable_if', name: undecidedOrCommand, value: 0 } as const

// Space をタップしたときに、右 Command を押している間なら Cmd+Space、そうでなければ Space を出す。Space を先に受ける space-layer から使う
export const spaceOrCommandSpace: ToEvent[] = [
  withConditions(toKey('spacebar', 'right_command'), [ifHeld]),
  withConditions(setVar(usedWithOtherKey, 1), [ifHeld]),
  withConditions(setVar(commandSpaceSent, 1), [ifHeld]),
  withConditions(toKey('spacebar'), [ifReleased]),
]

// 右 Command を押したまま Cmd+Space を出したあとかどうか。Space の連打を先に受ける space-layer からも使う
// Karabiner は、出したキーに付けた Command を、次のキーを出すときまで離さない。次のキーにも Command を付ければ、Command を押したままにできる
// 付けないと Command が離れて、Cmd+Space で開いた AltTab の一覧が閉じる
export const ifCommandSpaceSent = [ifHeld, { type: 'variable_if', name: commandSpaceSent, value: 1 } as const]

// 右 Command を押しているが、本物の Command はまだ押されていないときの条件。space-layer から使う
export const ifCommandNotReal = [ifHeld, { type: 'variable_if', name: realCommandHeld, value: 0 } as const]

// 右 Command をまだ押していれば Command を付けて出し、もう離していればそのまま出す。Space のレイヤーのキーを出す space-layer から使う
export const withCommandWhileHeld = (events: ToEvent[]): ToEvent[] => [
  withConditions(setVar(usedWithOtherKey, 1), [ifHeld]),
  ...events.map((e) => withConditions(e, [ifReleased])),
  ...events.map((e) =>
    withConditions({ ...e, modifiers: [...[e.modifiers ?? []].flat(), 'right_command'] } as ToEvent, [ifHeld]),
  ),
]

const ifUnused = { type: 'variable_if', name: usedWithOtherKey, value: 0 } as const
const ifWithin200ms = ifExpression(`system.now.milliseconds - ${pressedAt} < 200`)

// 右 Command を押してすぐにほかのキーを押したとき、Command か文章かの判定を保留しているキーの番号。0 なら保留していない
const pendingKey = 'rcmd_pending_key'
const ifPending = (key: ToKeyCode) =>
  ({ type: 'variable_if', name: pendingKey, value: targetKeys.indexOf(key as (typeof targetKeys)[number]) + 1 }) as const

// 保留していたキーを、文章を打っていたものとして英数のあとに入力する
// 日本語入力のときに押したキーでも、英数に切り替えたあとに入力するので、ime_composing は入力途中ではない 0 に戻す
const typeAfterEisuu = (key: ToKeyCode, conditions: Condition[]): ToEvent[] =>
  [toKey('japanese_eisuu'), toKey(key), setVar(imeComposing, 0), setVar(undecidedOrCommand, 0)].map((e) =>
    withConditions(e, conditions),
  )

// 右 Command を押してから 200 ms 以内にほかのキーを押したら、すぐには何も出さず、先に離したほうで決める
// 英数に切り替えてすぐ w を打つとき、右 Command を離す前に W を押してしまう打ち方と、Cmd+W を見分けるため
// そのキーを先に離したら（右 Command はまだ押している）Command と一緒に、右 Command を先に離したら文章として英数とそのキーを入力する
// 離す前にほかのキーを押したら、文章を打っているとみなして英数とそのキーを先に入力する
function pendingTargetKey(key: (typeof targetKeys)[number]) {
  return map(key, null, [...allowedModifiers])
    .to([
      setVar(pendingKey, targetKeys.indexOf(key) + 1),
      setVar(usedWithOtherKey, 1),
      // D を押したまま文章と判定したときに、D レイヤーを使えるようにする
      ...(key === 'd' ? recordDPressed : []),
    ])
    .toAfterKeyUp([
      withConditions(toKey(key, 'right_command'), [ifPending(key), ifHeld]),
      ...typeAfterEisuu(key, [ifPending(key), ifReleased]),
      setVar(pendingKey, 0),
      ...(key === 'd' ? recordDReleased : []),
    ])
    .toDelayedAction([], [...typeAfterEisuu(key, [ifPending(key)]), setVar(pendingKey, 0)])
    .parameters({ 'basic.to_delayed_action_delay_milliseconds': 1000 })
    .condition(ifVar(pendingKey, 0), ifVar(undecidedOrCommand, 1), ifVar(realCommandHeld, 0), ifWithin200ms)
}

// 右 Command をタップしたら英数、200 ms 以上押したら右 Command にする。200 ms 以内にほかのキーを押したときは、先に離したほうで決める
// 配列の付け替え（src/apple-keyboards-layout.ts）でかなキーと右 Command を入れ替えたので、実際に押すのは印字がかなのキー
export default rule('apple-keyboards-right-command-tap-to-eisuu', ifAppleKeyboards).manipulators([
  // 保留していたキーは、次のキーを押したときに toDelayedAction のキャンセルで入力される
  // Karabiner はキャンセルの処理も上のマニピュレーターから順に動かすので、一番上に置いて、次のキーより先に入力されるようにする
  ...targetKeys.map(pendingTargetKey),

  map('right_command', null, 'any')
    .to([
      ...typeDBeforeNextKey,
      setVar(undecidedOrCommand, 1),
      setVar(usedWithOtherKey, 0),
      setVar(realCommandHeld, 0),
      setVar(commandSpaceSent, 0),
      setNow(pressedAt),
    ])
    // クリックや、Cmd+Tab を押したまま選ぶ操作でも使えるように、本物の右 Command を押したままにする
    .toIfHeldDown([setVar(realCommandHeld, 1), toKey('right_command')])
    .toAfterKeyUp([
      withConditions(toKey('japanese_eisuu'), [
        ifHeld,
        ifUnused,
        { type: 'variable_if', name: realCommandHeld, value: 0 },
        ifWithin200ms.build(),
      ]),
      setVar(undecidedOrCommand, 0),
      setVar(realCommandHeld, 0),
    ])
    .parameters({ 'basic.to_if_held_down_threshold_milliseconds': 200 }),

  // Cmd+Space を出したあとに Shift を押しても、Command を離さない。AltTab の一覧で Shift を使えるようにするため
  ...(['left_shift', 'right_shift'] as const).map((key) =>
    map(key, null, 'any')
      .to(key, 'right_command')
      .condition(...ifCommandSpaceSent, ifVar(realCommandHeld, 0)),
  ),

  // Tab は長押しで Option にするキー（apple-keyboards-tab-hold-to-option）なので、保留せずに、タップしたときだけ先に離したほうで決める
  map('tab', null, 'any')
    .to('left_option')
    .toIfAlone([
      withConditions(toKey('tab', 'right_command'), [ifHeld]),
      withConditions(setVar(usedWithOtherKey, 1), [ifHeld]),
      withConditions(toKey('tab'), [ifReleased]),
    ])
    .parameters({ 'basic.to_if_alone_timeout_milliseconds': 200 })
    .condition(ifVar(undecidedOrCommand, 1), ifVar(realCommandHeld, 0)),

  // Karabiner は、ほかのキーを押すと長押しの判定（toIfHeldDown）をやめるので、200 ms 以内にほかのキーを押したあとは本物の右 Command が押されない
  // Cmd+C に続けて Cmd+V を押すときのように、右 Command を押し続けている間は、200 ms を過ぎてから押したキーに Command を付ける
  ...targetKeys.map((key) =>
    map(key, null, [...allowedModifiers])
      .to([setVar(usedWithOtherKey, 1), toKey(key, 'right_command')])
      .condition(ifVar(pendingKey, 0), ifVar(undecidedOrCommand, 1), ifVar(realCommandHeld, 0)),
  ),
])
