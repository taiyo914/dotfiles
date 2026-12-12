import { ifApp, ifDevice, type DeviceIdentifier } from 'karabiner.ts'

// Magic Keyboard with Touch ID を見分けるための ID
const magicKeyboardIdentifier: DeviceIdentifier = { vendor_id: 1452, product_id: 666 }

// 内蔵キーボードと Magic Keyboard with Touch ID（Vendor ID 1452 / Product ID 666）のときだけ動かす
export const ifAppleKeyboards = ifDevice([{ is_built_in_keyboard: true }, magicKeyboardIdentifier])

// karabiner.json の devices で、内蔵キーボードと Magic Keyboard with Touch ID を指すもの
// 内蔵キーボードは Vendor ID と Product ID を持たないので、is_keyboard だけで指す（karabiner_cli --list-connected-devices で確かめられる）
export const appleKeyboardIdentifiers = [
  { is_keyboard: true },
  { is_keyboard: true, ...magicKeyboardIdentifier },
]

// 内蔵キーボードと Magic Keyboard 以外のキーボードのときだけ動かす
export const ifOtherKeyboards = ifAppleKeyboards.unless()

// MacBook の内蔵キーボードのときだけ動かす
export const ifMacbookKeyboard = ifDevice({ is_built_in_keyboard: true })

// Magic Keyboard with Touch ID のときだけ動かす
export const ifMagicKeyboard = ifDevice(magicKeyboardIdentifier)

// 前面のアプリが Chrome / Slack のときだけ動かす
export const ifChrome = ifApp(/^com\.google\.Chrome$/)
export const ifSlack = ifApp(/^com\.tinyspeck\.slackmacgap$/)

// ロック画面（前面が loginwindow）のときは動かさない
export const unlessLockScreen = ifApp(/^com\.apple\.loginwindow$/).unless()

// 前面のアプリが Obsidian のときだけ動かす
export const ifObsidian = ifApp(/^md\.obsidian$/)

// 前面のアプリが LINE のときだけ動かす
export const ifLine = ifApp(/^jp\.naver\.line\.mac$/)
