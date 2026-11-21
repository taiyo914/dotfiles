import type { ConditionBuilder, FromKeyCode, ToEvent } from 'karabiner.ts'
import { ifMacbookKeyboard, ifMagicKeyboard, ifOtherKeyboards } from './conditions.ts'
import { beforeCustomUsLayout } from './rules/macbook-keyboard-custom-us-layout.ts'
import { beforeWideLayout, onWideLayout } from './rules/magic-keyboard-wide-layout.ts'

// 1 段目のレイヤーで、キーボードごとに「US 配列のどの位置のキーを、どの物理キーで受けるか」と
// 「下の段でキーを入れ替えたあとに狙ったキーになるには、何を出せばよいか」をまとめたもの
export type KeyboardLayout = {
  condition: ConditionBuilder
  physicalKey: (key: FromKeyCode) => FromKeyCode
  beforeLayout: (event: ToEvent) => ToEvent
}

export const macbookLayout: KeyboardLayout = {
  condition: ifMacbookKeyboard,
  physicalKey: (key) => key,
  beforeLayout: beforeCustomUsLayout,
}

export const magicKeyboardLayout: KeyboardLayout = {
  condition: ifMagicKeyboard,
  physicalKey: onWideLayout,
  beforeLayout: beforeWideLayout,
}

export const otherKeyboardsLayout: KeyboardLayout = {
  condition: ifOtherKeyboards,
  physicalKey: (key) => key,
  beforeLayout: (event) => event,
}
