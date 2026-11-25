import type { BasicManipulator, Condition, DeviceIdentifier } from 'karabiner.ts'
import { ifMacbookKeyboard, magicKeyboardIdentifier } from '../conditions.ts'
import type { PipeRule } from '../pipe.ts'

const description = 'macbook-keyboard-wide-layout (💡Overrides custom-us-layout when on)'

// Magic Keyboard だけの練習用のルール。内蔵キーボードには使わない
const excludedRules = new Set(['magic-keyboard-eisuu-disabled'])

// 内蔵キーボードを、Magic Keyboard と同じ配列（magic-keyboard-wide-layout）にするルールを、pipe() の結果に足す
// 2 段目の配列のルールは Karabiner の画面で切り替えられないので、Magic Keyboard の動きを丸ごと写したルールを作り、
// 画面で ON にしたときだけ macbook-keyboard-custom-us-layout を含むほかのルールより先に判定させる
export default function withMacbookKeyboardWideLayout(rules: PipeRule[]): PipeRule[] {
  const wideLayoutRule: PipeRule = {
    description,
    enabled: false,
    manipulators: rules
      .filter((rule) => rule.enabled !== false && !excludedRules.has(rule.description ?? ''))
      .flatMap((rule) => rule.manipulators.flatMap((m) => asMacbookKeyboard(m as BasicManipulator))),
  }
  // macbook-keyboard-disabled など、画面で ON にしたときに一番先に判定させるルールより後ろに置く
  const insertAt = rules.findIndex((rule) => rule.enabled !== false)
  return [...rules.slice(0, insertAt), wideLayoutRule, ...rules.slice(insertAt)]
}

// Magic Keyboard で動くマニピュレーターを、内蔵キーボードで動くものに書き換える。Magic Keyboard では動かないものは消す
function asMacbookKeyboard(m: BasicManipulator): BasicManipulator[] {
  const conditions: Condition[] = []
  for (const c of m.conditions ?? []) {
    if (c.type !== 'device_if' && c.type !== 'device_unless') {
      conditions.push(c)
      continue
    }
    const holdsOnMagicKeyboard = c.identifiers.some(matchesMagicKeyboard) === (c.type === 'device_if')
    if (!holdsOnMagicKeyboard) return []
  }
  return [{ ...m, conditions: [ifMacbookKeyboard.build(), ...conditions] }]
}

function matchesMagicKeyboard(identifier: DeviceIdentifier) {
  const magicKeyboard: DeviceIdentifier = { ...magicKeyboardIdentifier, is_built_in_keyboard: false }
  return Object.entries(identifier).every(([key, value]) => magicKeyboard[key as keyof DeviceIdentifier] === value)
}
