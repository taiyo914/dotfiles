import { map, mapSimultaneous, rule, toConsumerKey } from 'karabiner.ts'
import { ifAppleKeyboards } from '../conditions.ts'

// アルファベットの真ん中の 6 つのキー（配列の付け替えで F15〜F20 にしたキー）を、マクロのキーにする
// 上の段は画面の明るさ、真ん中の段はスクリーンショット、下の段は音量。どの段も左が −、右が ＋
// 物理キーをルールで直接受けないのは、配列の付け替えで右手のアルファベットを 2 つ右にずらしていて、受けたいキーと区別できないため
export default rule('apple-keyboards-center-macros', ifAppleKeyboards).manipulators([
  // JIS の Y / U のキー
  map('f15', null, 'any').to(toConsumerKey('display_brightness_decrement')),
  map('f16', null, 'any').to(toConsumerKey('display_brightness_increment')),
  // JIS の H のキーで Shottr のスクリーンショット（Cmd+Shift+2）、J のキーで macOS の「範囲を選んでクリップボードに撮る」（Cmd+Ctrl+Shift+4）
  map('f17', null, 'any').to('2', ['command', 'shift']),
  map('f18', null, 'any').to('4', ['command', 'control', 'shift']),
  // JIS の N / M のキー。2 つを同時に押すとミュートを切り替える。同時押しを先に判定させるため、1 つずつ押したときより上に書く
  mapSimultaneous(['f19', 'f20']).to(toConsumerKey('mute')),
  map('f19', null, 'any').to(toConsumerKey('volume_decrement')),
  map('f20', null, 'any').to(toConsumerKey('volume_increment')),
])
