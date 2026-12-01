import { ifVar, map, rule, toKey, type FromKeyCode, type ToEvent } from 'karabiner.ts'
import { ifAppleKeyboards } from '../conditions.ts'

const layerActive = 'delete_layer'

// A の左のキー（左 Ctrl）を押している間にキーを押したときに出すキー。左の列はカーソルの左を、右の列はカーソルの右を消す
// 上の段（U / I）は行頭・行末まで、真ん中の段は 1 単語（H / L）と 1 文字（J / K）
// U / I を行頭・行末にするのは、ターミナル（zsh）で行頭・行末まで消す Ctrl+U / Ctrl+K とそろえるため
const layerKeys: Record<string, ToEvent> = {
  u: toKey('delete_or_backspace', 'left_command'),
  // 行末までを消すふつうのキーがないので、macOS の入力欄やシェルで行末まで消す Ctrl+K を送る
  i: toKey('k', 'left_control'),
  h: toKey('delete_or_backspace', 'left_option'),
  j: toKey('delete_or_backspace'),
  k: toKey('delete_forward'),
  l: toKey('delete_forward', 'left_option'),
  // L の右のキーで Esc を出す
  hyphen: toKey('escape'),
}

// 左 Ctrl を押している間を削除レイヤーにし、0.2 秒以内にほかのキーを押さずに離したら Backspace を出す
export default rule('apple-keyboards-delete-layer', ifAppleKeyboards).manipulators([
  map('left_control', null, 'any')
    .toVar(layerActive, 1)
    .toAfterKeyUp({ set_variable: { name: layerActive, value: 0 } })
    .toIfAlone('delete_or_backspace')
    .parameters({ 'basic.to_if_alone_timeout_milliseconds': 200 }),

  ...Object.entries(layerKeys).map(([key, event]) =>
    map(key as FromKeyCode, null, 'any').to(event).condition(ifVar(layerActive, 1)),
  ),
])
