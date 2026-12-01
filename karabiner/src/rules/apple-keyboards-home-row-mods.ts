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

type Hand = 1 | 2
type Modifier = 'left_command' | 'left_control' | 'left_option' | 'left_shift'
type HomeRowKey = { key: FromKeyCode; modifier: Modifier; hand: Hand; balanced: boolean }

// 長押しで修飾キーになるキー。左右とも内側（人差し指）から Cmd・Ctrl・Option・Shift にする。hand は 1 が左手、2 が右手
// balanced が true のキーは、押している間に反対の手のキーを押して離したら、0.2 秒たつ前でも修飾キーにする
// Shift だけ false にして、0.2 秒押し続けたときだけ修飾キーにする。ai のように A のすぐあとに I を打つとき、小指の A を離すのが遅れて Shift+I になりやすいため
// 内蔵キーボードと Magic Keyboard では、配列の付け替え（src/apple-keyboards-layout.ts）で L の右のキーが - になる
const homeRowKeys: HomeRowKey[] = [
  { key: 'f', modifier: 'left_command', hand: 1, balanced: true },
  { key: 'd', modifier: 'left_control', hand: 1, balanced: true },
  { key: 's', modifier: 'left_option', hand: 1, balanced: true },
  { key: 'a', modifier: 'left_shift', hand: 1, balanced: false },
  { key: 'j', modifier: 'left_command', hand: 2, balanced: true },
  { key: 'k', modifier: 'left_control', hand: 2, balanced: true },
  { key: 'l', modifier: 'left_option', hand: 2, balanced: true },
  { key: 'hyphen', modifier: 'left_shift', hand: 2, balanced: false },
]

// 修飾キーと組み合わせるキーを手ごとに分けたもの。修飾キーは、反対の手のキーとだけ組み合わせる
// 同じ手のキーと組み合わせないのは、sa や da のように同じ手で続けて打つ文字を、修飾キーとまちがえないため
const keysByHand: Record<Hand, FromKeyCode[]> = {
  1: ['q', 'w', 'e', 'r', 't', 'a', 's', 'd', 'f', 'g', 'z', 'x', 'c', 'v', 'b', 'tab'],
  2: ['y', 'u', 'i', 'o', 'p', 'h', 'j', 'k', 'l', 'hyphen', 'n', 'm', 'comma', 'period', 'return_or_enter'],
}

// 修飾キーのキーを、ほかのキーを押さずにこの時間押し続けたら修飾キーにする
const tappingTermMs = 200

const heldKey = 'hrm_key' // タップか長押しかが決まっていない修飾キーのキーの番号。0 ならない
const heldHand = 'hrm_hand' // heldKey のキーを押している手
const heldBalanced = 'hrm_balanced' // heldKey のキーが balanced なら 1
const pressedAt = 'hrm_down_ms' // heldKey のキーを押した時刻
const pendingKey = 'hrm_pending_key' // heldKey のキーを押している間に押した、反対の手のキーの番号。どちらを先に離したかで決めるまで出さない
const decided = 'hrm_decided' // heldKey のキーを修飾キーとして使うと決まったら 1
const released = 'hrm_released' // pendingKey のキーを押している間に heldKey のキーを離したら 1
const holdModifier = 'hrm_hold_modifier' // 長押しで修飾キーにすると決まったら 1

const pendingKeys = [...keysByHand[1], ...keysByHand[2]]
const opposite = (hand: Hand): Hand => (hand === 1 ? 2 : 1)
const handOf = (key: FromKeyCode): Hand => (keysByHand[1].includes(key) ? 1 : 2)
const homeRowNumber = (k: HomeRowKey) => homeRowKeys.indexOf(k) + 1
const pendingNumber = (key: FromKeyCode) => pendingKeys.indexOf(key) + 1
const letter = (k: HomeRowKey) => toKey(k.key as ToKeyCode)

const is = (name: string, value: number): Condition => ({ type: 'variable_if', name, value })
const isNot = (name: string, value: number): Condition => ({ type: 'variable_unless', name, value })
const setVar = (name: string, value: number): ToEvent => ({ set_variable: { name, value } })
const setNow = (name: string): ToEvent => ({ set_variable: { name, expression: 'system.now.milliseconds' } })
const when = (conditions: Condition[], ...events: ToEvent[]): ToEvent[] =>
  events.map((e) => ({ ...e, conditions: [...conditions, ...(e.conditions ?? [])] }))

// heldKey のキーの状態を消す
// conditions で見ている変数を先に消すと、残りの変数が消えなくなるので、lastName の変数を最後に消す
function clearHeld(conditions: Condition[], lastName = heldKey): ToEvent[] {
  const names = [heldHand, decided, released, heldKey].filter((name) => name !== lastName)
  return when(conditions, ...[...names, lastName].map((name) => setVar(name, 0)))
}

// balanced のキーを押してから 0.2 秒以内に反対の手のキーを押したら、すぐには出さず、先に離したほうで決める
// そのキーを先に離したら修飾キーと一緒に押したことにし、修飾キーのキーを先に離したら 2 つの文字を順番に入力する
// 0.2 秒たっても両方押したままなら修飾キーと一緒に押したことにし、離す前にほかのキーを押したら文章を打っているとみなして 2 つの文字を先に入力する
function pendingTarget(key: FromKeyCode) {
  const isPending = is(pendingKey, pendingNumber(key))
  const modifierKeys = homeRowKeys.filter((k) => k.hand === opposite(handOf(key)) && k.balanced)
  const typeBoth = (conditions: Condition[]) => [
    ...modifierKeys.flatMap((k) => when([...conditions, is(heldKey, homeRowNumber(k))], letter(k))),
    ...when(conditions, toKey(key as ToKeyCode)),
  ]
  const decide = [
    ...modifierKeys.flatMap((k) =>
      when([isPending, is(heldKey, homeRowNumber(k)), is(released, 0)], toKey(key as ToKeyCode, k.modifier)),
    ),
    ...when([isPending, is(released, 0)], setVar(decided, 1)),
    ...typeBoth([isPending, is(released, 1)]),
    ...clearHeld([isPending, is(released, 1)], released),
    ...when([isPending], setVar(pendingKey, 0)),
  ]
  const typeBothFirst = [...typeBoth([isPending]), ...clearHeld([isPending]), ...when([isPending], setVar(pendingKey, 0))]

  return map(key, null, 'caps_lock')
    .to(setVar(pendingKey, pendingNumber(key)))
    .toAfterKeyUp(decide)
    .toDelayedAction(decide, typeBothFirst)
    .parameters({ 'basic.to_delayed_action_delay_milliseconds': tappingTermMs })
    .condition(
      ifVar(pendingKey, 0),
      ifVar(decided, 0),
      ifVar(heldBalanced, 1),
      ifVar(heldHand, opposite(handOf(key))),
      ifExpression(`system.now.milliseconds - ${pressedAt} < ${tappingTermMs}`),
    )
}

// 修飾キーとして使うと決まったあとは、反対の手のキーを押したらすぐに修飾キーと一緒に出す
const whileDecided = homeRowKeys
  .filter((k) => k.balanced)
  .flatMap((k) =>
    keysByHand[opposite(k.hand)].map((key) =>
      map(key, null, 'any')
        .to(key as ToKeyCode, k.modifier)
        .condition(ifVar(heldKey, homeRowNumber(k)), ifVar(decided, 1)),
    ),
  )

// 修飾キーのキーを、タップで文字、ほかのキーを押さずに 0.2 秒押し続けたら修飾キーにする
// 判定の途中のキーがあれば、文章を打っているとみなしてその文字を先に出す。反対の手のキーは 0.2 秒以内なら pendingTarget が受けるので、ここに来るのは 0.2 秒たったあとか、判定の途中のキーが balanced でないとき
function homeRowKey(k: HomeRowKey) {
  const n = homeRowNumber(k)
  const isUndecided = [is(heldKey, n), is(pendingKey, 0)]
  const typeIfUndecided = (others: HomeRowKey[]) =>
    others.flatMap((o) => when([is(heldKey, homeRowNumber(o)), is(decided, 0)], letter(o)))
  const start = [
    setVar(heldKey, n),
    setVar(heldHand, k.hand),
    setVar(heldBalanced, k.balanced ? 1 : 0),
    setVar(decided, 0),
    setVar(released, 0),
    setNow(pressedAt),
  ]
  const build = (others: HomeRowKey[]) =>
    map(k.key, null, 'caps_lock')
      .to([...typeIfUndecided(others), ...start])
      // 修飾キーを最後に出すのは、Karabiner が最後のキーだけをキーを離すまで押したままにし、それより前のキーはすぐに離すため
      // 状態を消すと isUndecided で判定できなくなるので、消す前に holdModifier に結果を残しておく
      .toIfHeldDown([
        setVar(holdModifier, 0),
        ...when(isUndecided, setVar(holdModifier, 1)),
        ...clearHeld(isUndecided),
        ...when([is(holdModifier, 1)], toKey(k.modifier)),
      ])
      .toAfterKeyUp([
        ...when([...isUndecided, is(decided, 0)], letter(k)),
        ...when([is(heldKey, n), isNot(pendingKey, 0)], setVar(released, 1)),
        ...clearHeld(isUndecided),
      ])
      .parameters({ 'basic.to_if_held_down_threshold_milliseconds': tappingTermMs })

  // 先に出す文字の候補を手ごとに分けるのは、1 つのマニピュレーターから出すキーが多すぎると pipe() で組み合わせられないため
  return [
    build(homeRowKeys.filter((o) => o.hand !== k.hand)).condition(ifVar(pendingKey, 0), ifVar(heldHand, opposite(k.hand))),
    build(homeRowKeys.filter((o) => o.hand === k.hand && o !== k)).condition(ifVar(pendingKey, 0)),
  ]
}

// ほかの修飾キーを押しているときは、押した瞬間から修飾キーにし、0.2 秒以内にほかのキーを押さずに離したときだけ文字を出す
// J を長押しして Cmd にしてから - を押しながら T を押すと Cmd+Shift+T、- をタップすると Cmd+- になる
// 修飾キーを押している間は文章を打っていないので、時間を待たずに修飾キーにしても打ちまちがいにならない
// lazy にするのは、タップしたときに、文字の前に修飾キーだけが押されたことにならないようにするため
function homeRowKeyWithModifiers(k: HomeRowKey) {
  return map(k.key, null, 'any')
    .to({ key_code: k.modifier, lazy: true })
    .toIfAlone(letter(k))
    .parameters({ 'basic.to_if_alone_timeout_milliseconds': tappingTermMs })
}

// 修飾キーのタップか長押しかが決まる前にほかのキーを押したら、文章を打っているとみなして、修飾キーのキーの文字を先に出す
// 修飾キーもここで受けるのは、Shift などを押したときに、文字が大文字やショートカットにならないようにするため
// optional を any にしないのは、pipe() が下の段のルールのために足す修飾キーが、そのまま出すキー（from_event）に付かなくなるため。判定の途中は、修飾キーのキーより前から押していた修飾キーはない（あれば homeRowKeyWithModifiers が受ける）
const typeFirst = ([1, 2] as const).map((hand) =>
  map({ any: 'key_code', modifiers: { optional: ['caps_lock'] } })
    .to([
      ...homeRowKeys
        .filter((k) => k.hand === hand)
        .flatMap((k) => when([is(heldKey, homeRowNumber(k))], letter(k))),
      ...clearHeld([]),
      { from_event: true },
    ])
    .condition(ifVar(heldHand, hand), ifVar(pendingKey, 0), ifVar(decided, 0)),
)

// A S D F と J K L - を、長押しで修飾キーにする
export default rule('apple-keyboards-home-row-mods', ifAppleKeyboards).manipulators([
  // 保留していたキーは、次のキーを押したときに toDelayedAction のキャンセルで入力される
  // Karabiner はキャンセルの処理も上のマニピュレーターから順に動かすので、一番上に置いて、次のキーより先に入力されるようにする
  ...pendingKeys.map(pendingTarget),
  ...whileDecided,
  ...homeRowKeys.flatMap(homeRowKey),
  // homeRowKeyWithModifiers は homeRowKey より後ろに置き、homeRowKey が受けない「修飾キーを押しているとき」だけ受ける
  ...homeRowKeys.map(homeRowKeyWithModifiers),
  ...typeFirst,
])
