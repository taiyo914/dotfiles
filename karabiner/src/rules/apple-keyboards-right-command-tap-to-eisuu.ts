import { map, rule } from 'karabiner.ts'
import { ifAppleKeyboards } from '../conditions.ts'

// 右 Command をタップしたら英数、200 ms 以上押すかほかのキーと一緒に押したら右 Command にする
// 配列の付け替え（src/apple-keyboards-layout.ts）でかなキーと右 Command を入れ替えたので、実際に押すのは印字がかなのキー
export default rule('apple-keyboards-right-command-tap-to-eisuu', ifAppleKeyboards).manipulators([
  map('right_command', null, 'any')
    .to('right_command')
    .toIfAlone('japanese_eisuu')
    .parameters({ 'basic.to_if_alone_timeout_milliseconds': 200 }),
])
