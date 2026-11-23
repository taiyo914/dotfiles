import type { ConditionBuilder, FromKeyCode, ToEvent, ToKeyCode } from 'karabiner.ts'
import { ifMacbookKeyboard, ifMagicKeyboard, ifOtherKeyboards } from './conditions.ts'
import { customUsLayoutKeys } from './rules/macbook-keyboard-custom-us-layout.ts'
import { onWideLayout, wideLayoutKeys } from './rules/magic-keyboard-wide-layout.ts'

// 1 段目のルールで、キーボードごとに変える必要があるものをまとめたもの
// 1 段目のルールは物理キーを受け取り、出したキーは 2 段目の配列のルールを通るため
export type KeyboardLayout = {
  condition: ConditionBuilder
  // レイヤーのキーを受ける物理キー。US 配列で key の位置にあるキーを、手を置く位置に合わせて動かしたもの
  physicalKey: (key: FromKeyCode) => FromKeyCode
  // 2 段目の配列のルールを通ったあとに key になる物理キー。かなキーや右 Command のように、位置ではなく役割で探すときに使う
  keyBeforeLayout: (key: ToKeyCode) => ToKeyCode
  // 2 段目の配列のルールを通ったあとに event のキーになるように、key_code を置き換える
  beforeLayout: (event: ToEvent) => ToEvent
}

// 2 段目の配列のルールの「物理キー → US 配列のキー」の一覧から、KeyboardLayout を作る
function layoutFrom(
  condition: ConditionBuilder,
  keys: Array<[FromKeyCode, ToKeyCode]>,
  physicalKey: (key: FromKeyCode) => FromKeyCode = (key) => key,
): KeyboardLayout {
  const keyBeforeLayout = (key: ToKeyCode) => (keys.find(([, to]) => to === key)?.[0] as ToKeyCode) ?? key
  return {
    condition,
    physicalKey,
    keyBeforeLayout,
    beforeLayout: (event) =>
      'key_code' in event ? { ...event, key_code: keyBeforeLayout(event.key_code as ToKeyCode) } : event,
  }
}

export const macbookLayout = layoutFrom(ifMacbookKeyboard, customUsLayoutKeys)
export const magicKeyboardLayout = layoutFrom(ifMagicKeyboard, wideLayoutKeys, onWideLayout)
export const otherKeyboardsLayout = layoutFrom(ifOtherKeyboards, [])

// 内蔵キーボードと Magic Keyboard のルールで、キーボードごとに分けて書くときに使う
export const appleKeyboardLayouts = [magicKeyboardLayout, macbookLayout]
