import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { BasicManipulator, Condition, ToEvent } from 'karabiner.ts'
import { pipe } from './pipe.ts'
import { stages } from './stages.ts'

// 右 Command とほかのキーを、押したり離したりする時間を変えて動かし、出るキーを確かめる
// タイマーと判定の順番は、Karabiner-Elements 17.0.0 の basic.hpp・to_if_held_down.hpp・to_delayed_action.hpp に合わせている

const manipulators = pipe(...stages)
  .filter((r) => r.enabled !== false)
  .flatMap((r) => r.manipulators as BasicManipulator[])

const modifierPattern = /^(left|right)_(command|control|option|shift)$/
const covers = (a: string, b: string) => a === 'any' || a === b || b.replace(/^(left|right)_/, '') === a

type Pressed = { manipulator?: BasicManipulator; at: number; alone: boolean; heldModifiers?: string[]; outputKey?: string }
type Step = [time: number, action: 'down' | 'up', key: string]

// キーを押したり離したりした結果として出たキーを、出た順番に並べて返す。本物の修飾キーを押したままにしたときは「right_command を押す」のように書く
function simulate(steps: Step[], { app = 'com.apple.Terminal', until = 3000 } = {}): string[] {
  let now = 0
  let language = 'ja'
  const vars: Record<string, number> = {}
  const pressed = new Map<string, Pressed>()
  const heldDownTimers = new Map<BasicManipulator, { at: number; owner: Pressed }>()
  const delayedActions = new Map<BasicManipulator, { at: number }>()
  const outputs: string[] = []

  const heldModifiers = () => [...pressed.values()].flatMap((p) => p.heldModifiers ?? [])

  const holds = (c: Condition): boolean => {
    const result = (() => {
      switch (c.type) {
        case 'variable_if':
        case 'variable_unless':
          return (vars[c.name] ?? 0) === c.value
        case 'expression_if':
        case 'expression_unless': {
          const [, name, operator, limit] = c.expression.match(/^system\.now\.milliseconds - (\w+) (<|>=) (\d+)$/)!
          const elapsed = now + 100000 - (vars[name] ?? 0)
          return operator === '<' ? elapsed < Number(limit) : elapsed >= Number(limit)
        }
        case 'frontmost_application_if':
        case 'frontmost_application_unless':
          return (c.bundle_identifiers ?? []).some((re) => new RegExp(re).test(app))
        case 'device_if':
        case 'device_unless':
          return c.identifiers.some((id) => id.is_built_in_keyboard)
        case 'input_source_if':
        case 'input_source_unless':
          return c.input_sources.some((s) => new RegExp(s.language ?? '').test(language))
        default:
          throw new Error(`テストが対応していない条件: ${c.type}`)
      }
    })()
    return c.type.endsWith('_unless') ? !result : result
  }

  const press = (key: string, modifiers: string[]) => {
    outputs.push([...new Set([...heldModifiers(), ...modifiers])].sort().concat(key).join('+'))
    if (key === 'japanese_eisuu') language = 'en'
    if (key === 'japanese_kana') language = 'ja'
  }

  // 条件は、キーを出し始める前にまとめて調べる
  const post = (events: ToEvent[] | undefined, fromKey: string, owner?: Pressed) => {
    for (const e of (events ?? []).filter((event) => (event.conditions ?? []).every(holds))) {
      if ('set_variable' in e) {
        const { name, value } = e.set_variable
        vars[name!] = value === undefined ? now + 100000 : Number(value)
        continue
      }
      const key = 'from_event' in e ? fromKey : 'key_code' in e ? String(e.key_code) : JSON.stringify(e)
      if (owner && modifierPattern.test(key)) {
        owner.heldModifiers = [...((e as { modifiers?: string[] }).modifiers ?? []), key]
        outputs.push(`${owner.heldModifiers.join('+')} を押す`)
      } else {
        press(key, (e.modifiers ?? []) as string[])
      }
    }
  }

  const matches = (m: BasicManipulator, key: string) => {
    const from = m.from as { key_code?: string; any?: string; modifiers?: { mandatory?: string[]; optional?: string[] } }
    if (from.key_code !== key && from.any !== 'key_code') return false
    const held = heldModifiers()
    const mandatory = from.modifiers?.mandatory ?? []
    const optional = from.modifiers?.optional ?? []
    return (
      mandatory.every((x) => held.some((h) => covers(x, h))) &&
      held.every((h) => [...mandatory, ...optional].some((x) => covers(x, h))) &&
      (m.conditions ?? []).every(holds)
    )
  }

  const runTimersUntil = (time: number) => {
    for (;;) {
      const next = [...heldDownTimers].filter(([, t]) => t.at <= time).sort(([, a], [, b]) => a.at - b.at)[0]
      if (!next) break
      const [m, { at, owner }] = next
      heldDownTimers.delete(m)
      if (![...pressed.values()].includes(owner)) continue
      now = at
      post(m.to_if_held_down, '', owner)
    }
    now = time
    for (const [m, { at }] of delayedActions) if (at <= time) delayedActions.delete(m)
  }

  for (const [time, action, key] of steps) {
    runTimersUntil(time)
    if (action === 'down') {
      for (const p of pressed.values()) p.alone = false
      const current: Pressed = { at: now, alone: true }
      for (const m of manipulators) {
        heldDownTimers.delete(m)
        if (delayedActions.delete(m)) post(m.to_delayed_action!.to_if_canceled, '')
        if (current.manipulator || !matches(m, key)) continue
        current.manipulator = m
        pressed.set(key, current)
        post(m.to, key, current)
        const parameters = m.parameters ?? {}
        if (m.to_if_held_down) {
          heldDownTimers.set(m, { at: now + parameters['basic.to_if_held_down_threshold_milliseconds']!, owner: current })
        }
        if (m.to_delayed_action) {
          delayedActions.set(m, { at: now + parameters['basic.to_delayed_action_delay_milliseconds']! })
        }
      }
      if (!current.manipulator) {
        pressed.set(key, current)
        post([{ key_code: key } as ToEvent], key, current)
      }
    } else {
      const current = pressed.get(key)!
      pressed.delete(key)
      if (current.heldModifiers) outputs.push(`${current.heldModifiers.join('+')} を離す`)
      const m = current.manipulator
      if (!m) continue
      if (current.alone && now - current.at < (m.parameters?.['basic.to_if_alone_timeout_milliseconds'] ?? 1000)) {
        post(m.to_if_alone, key)
      }
      post(m.to_after_key_up, key)
    }
  }
  runTimersUntil(until)
  return outputs
}

const cases: { name: string; steps: Step[]; app?: string; expected: string[] }[] = [
  {
    name: '右 Command をタップすると英数になる',
    steps: [[0, 'down', 'right_command'], [80, 'up', 'right_command'], [120, 'down', 'w'], [180, 'up', 'w']],
    expected: ['japanese_eisuu', 'w'],
  },
  {
    name: '右 Command を先に離すと、英数にしてから w を入力する',
    steps: [[0, 'down', 'right_command'], [70, 'down', 'w'], [100, 'up', 'right_command'], [150, 'up', 'w']],
    expected: ['japanese_eisuu', 'w'],
  },
  {
    name: '右 Command を先に離したあと、w を離す前に次のキーを押しても順番どおりに入力する',
    steps: [
      [0, 'down', 'right_command'], [70, 'down', 'w'], [100, 'up', 'right_command'],
      [130, 'down', 'a'], [160, 'up', 'w'], [200, 'up', 'a'],
    ],
    expected: ['japanese_eisuu', 'w', 'a'],
  },
  {
    name: '右 Command も w も離す前に次のキーを押したら、文章として入力する',
    steps: [
      [0, 'down', 'right_command'], [60, 'down', 'w'], [110, 'down', 'd'],
      [140, 'up', 'right_command'], [160, 'up', 'w'], [200, 'up', 'd'],
    ],
    expected: ['japanese_eisuu', 'w', 'd'],
  },
  {
    name: 'w を先に離すと Cmd+W になる',
    steps: [[0, 'down', 'right_command'], [70, 'down', 'w'], [120, 'up', 'w'], [160, 'up', 'right_command']],
    expected: ['right_command+w'],
  },
  {
    name: '200 ms 以上押してから w を押すと、すぐに Cmd+W になる',
    steps: [[0, 'down', 'right_command'], [250, 'down', 'w'], [260, 'up', 'right_command'], [300, 'up', 'w']],
    expected: ['right_command を押す', 'right_command+w', 'right_command を離す'],
  },
  {
    name: '200 ms 以上押してから離しても英数にならない',
    steps: [[0, 'down', 'right_command'], [400, 'up', 'right_command']],
    expected: ['right_command を押す', 'right_command を離す'],
  },
  {
    name: '右 Command を押したまま C、V と続けて押すと、Cmd+C、Cmd+V になる',
    steps: [
      [0, 'down', 'right_command'], [100, 'down', 'c'], [150, 'up', 'c'],
      [400, 'down', 'v'], [450, 'up', 'v'], [500, 'up', 'right_command'],
    ],
    expected: ['right_command+c', 'right_command+v'],
  },
  {
    name: 'D レイヤーの D も、先に離したほうで決める（英数と d）',
    steps: [[0, 'down', 'right_command'], [70, 'down', 'd'], [100, 'up', 'right_command'], [150, 'up', 'd']],
    expected: ['japanese_eisuu', 'd'],
  },
  {
    name: 'd を離す前に右 Command をタップしても、d、英数、w の順番になる',
    steps: [
      [0, 'down', 'd'], [50, 'down', 'right_command'], [80, 'up', 'd'],
      [120, 'down', 'w'], [140, 'up', 'right_command'], [180, 'up', 'w'],
    ],
    expected: ['d', 'japanese_eisuu', 'w'],
  },
  {
    name: 'Space を先に離すと Cmd+Space になる',
    steps: [[0, 'down', 'right_command'], [70, 'down', 'spacebar'], [120, 'up', 'spacebar'], [150, 'up', 'right_command']],
    expected: ['right_command+spacebar'],
  },
  {
    name: '右 Command を先に離すと、英数にしてから Space を入力する',
    steps: [[0, 'down', 'right_command'], [70, 'down', 'spacebar'], [100, 'up', 'right_command'], [150, 'up', 'spacebar']],
    expected: ['japanese_eisuu', 'spacebar'],
  },
  {
    name: '右 Command を押したまま Space を素早く 2 回押すと、2 回とも Cmd+Space になる',
    steps: [
      [0, 'down', 'right_command'], [70, 'down', 'spacebar'], [120, 'up', 'spacebar'],
      [200, 'down', 'spacebar'], [250, 'up', 'spacebar'], [400, 'up', 'right_command'],
    ],
    expected: ['right_command+spacebar', 'right_command+spacebar'],
  },
  {
    name: 'Cmd+Space のあとに Shift を押しても、Command が付いたままになる',
    steps: [
      [0, 'down', 'right_command'], [70, 'down', 'spacebar'], [120, 'up', 'spacebar'],
      [400, 'down', 'left_shift'], [450, 'up', 'left_shift'], [700, 'up', 'right_command'],
    ],
    expected: ['right_command+spacebar', 'right_command+left_shift を押す', 'right_command+left_shift を離す'],
  },
  {
    name: 'Cmd+Space のあと、右 Command を離してから押した Shift には Command が付かない',
    steps: [
      [0, 'down', 'right_command'], [70, 'down', 'spacebar'], [120, 'up', 'spacebar'], [150, 'up', 'right_command'],
      [200, 'down', 'left_shift'], [250, 'up', 'left_shift'],
    ],
    expected: ['right_command+spacebar', 'left_shift を押す', 'left_shift を離す'],
  },
  {
    name: '右 Command なしで Space を素早く 2 回押すと、ただの Space が 2 回になる',
    steps: [[0, 'down', 'spacebar'], [50, 'up', 'spacebar'], [130, 'down', 'spacebar'], [180, 'up', 'spacebar']],
    expected: ['spacebar', 'spacebar'],
  },
  {
    name: '右 Command のすぐあとに Space を押しても、レイヤーの矢印に Command が付く',
    steps: [
      [0, 'down', 'right_command'], [100, 'down', 'spacebar'], [400, 'down', 'd'], [460, 'up', 'd'], [600, 'up', 'spacebar'], [700, 'up', 'right_command'],
    ],
    expected: ['right_command+down_arrow'],
  },
  {
    name: '右 Command、Space、レイヤーのキーを続けて素早く押しても、Command が付く',
    steps: [
      [0, 'down', 'right_command'], [100, 'down', 'spacebar'], [150, 'down', 'j'], [210, 'up', 'j'], [600, 'up', 'spacebar'], [700, 'up', 'right_command'],
    ],
    expected: ['right_command+2'],
  },
  {
    name: '右 Command のすぐあとに Space を押しても、レイヤーの Cmd+↓ が Chrome のルールに渡る',
    app: 'com.google.Chrome',
    steps: [
      [0, 'down', 'right_command'], [100, 'down', 'spacebar'], [400, 'down', 'd'], [460, 'up', 'd'], [600, 'up', 'spacebar'], [700, 'up', 'right_command'],
    ],
    expected: ['control+tab'],
  },
  {
    name: '英数のあとに Space と d を素早く打ったときは、文章として入力する',
    steps: [
      [0, 'down', 'right_command'], [60, 'down', 'spacebar'], [110, 'down', 'd'],
      [130, 'up', 'right_command'], [150, 'up', 'spacebar'], [190, 'up', 'd'],
    ],
    expected: ['japanese_eisuu', 'spacebar', 'd'],
  },
  {
    name: 'Tab を先に離すと Cmd+Tab になる',
    steps: [[0, 'down', 'right_command'], [70, 'down', 'tab'], [120, 'up', 'tab'], [150, 'up', 'right_command']],
    expected: ['left_option を押す', 'left_option を離す', 'right_command+tab'],
  },
  {
    name: 'Shift と一緒に押すと Cmd+Shift+T になる',
    steps: [
      [0, 'down', 'right_command'], [40, 'down', 'left_shift'], [80, 'down', 't'],
      [130, 'up', 't'], [160, 'up', 'left_shift'], [250, 'up', 'right_command'],
    ],
    expected: ['left_shift を押す', 'left_shift+right_command+t', 'left_shift を離す'],
  },
  {
    name: 'Chrome のルールにも渡り、Cmd+↓ が次のタブになる',
    app: 'com.google.Chrome',
    steps: [[0, 'down', 'right_command'], [70, 'down', 'down_arrow'], [120, 'up', 'down_arrow'], [150, 'up', 'right_command']],
    expected: ['control+tab'],
  },
]

for (const { name, steps, app, expected } of cases) {
  test(name, () => assert.deepEqual(simulate(steps, { app }), expected))
}
