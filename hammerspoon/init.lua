-- hs コマンドで外から Hammerspoon を操作できるようにする（nvim が入力ソースを英数に切り替えるときに使う）
require("hs.ipc")

require("window-dim")
require("copy-notify")
require("chrome-split")
require("window-focus-center")
require("image-paste")
-- 英数・かなのバッジは一時的に無効にしている。次の行のコメントを外すと、マウスポインタの横にまた表示される
-- require("input-source-badge")
require("close-other-apps")
require("app-hotkeys")
require("four-finger-app-switch")
require("three-finger-jump")
require("mouse-button-jump")

hs.alert.show("Hammerspoon loaded")
