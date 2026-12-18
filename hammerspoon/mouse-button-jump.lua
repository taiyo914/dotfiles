-- Ghostty でマウスの「戻る」「進む」ボタンを押したら、nvim で前にいた場所に戻る・進む
-- ボタンの代わりに F16 / F17 を送り、nvim がそれを ctrl + o / ctrl + i として扱う（nvim/lua/config/keymaps.lua）
-- F16 / F17 を使う理由は hammerspoon/three-finger-jump.lua と同じ
-- nvim の <X1Mouse> / <X2Mouse> に割り当てる方法は、Ghostty がボタンの入力を nvim に届けないので使えない

local GHOSTTY_BUNDLE_ID = "com.mitchellh.ghostty"

-- ボタンの番号と、代わりに送るキー（mouseEventButtonNumber は 0 始まりなので、button4 が 3、button5 が 4）
local KEY_FOR_BUTTON = {
  [3] = "f16",
  [4] = "f17",
}

local buttonNumberProperty = hs.eventtap.event.properties.mouseEventButtonNumber
local otherMouseDown = hs.eventtap.event.types.otherMouseDown

local function isGhosttyFrontmost()
  local app = hs.application.frontmostApplication()
  return app ~= nil and app:bundleID() == GHOSTTY_BUNDLE_ID
end

-- Ghostty で「戻る」「進む」ボタンが押されたら、ボタンの入力を捨てて代わりにキーを送る
local function handleMouseButton(event)
  local key = KEY_FOR_BUTTON[event:getProperty(buttonNumberProperty)]
  if key == nil or not isGhosttyFrontmost() then return false end
  if event:getType() == otherMouseDown then
    hs.eventtap.keyStroke({}, key, 0)
  end
  return true
end

mouseButtonJumpTap = hs.eventtap.new(
  { otherMouseDown, hs.eventtap.event.types.otherMouseUp },
  handleMouseButton
)
mouseButtonJumpTap:start()
