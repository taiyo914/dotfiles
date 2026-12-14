-- Ghostty で3本指を横にスワイプしたら、nvim で前にいた場所に戻る・進む
-- 他のアプリの3本指スワイプと同じ向きになるように、指を左に動かすと F16、右に動かすと F17 を送り、nvim がそれを ctrl + o / ctrl + i として扱う（nvim/lua/config/keymaps.lua）
-- ctrl + o / ctrl + i をそのまま送らないのは、zsh や Claude Code では別の動作になってしまうため
-- F14 / F15 は macOS が画面の明るさを変えるキーとして先に使ってしまうので使わない
-- Karabiner も F16 / F17 を使っているが、Hammerspoon が送るキーは Karabiner を通らないのでぶつからない

local readFingers = require("trackpad-fingers").read

-- スワイプに使う指の本数
local FINGER_COUNT = 3
-- 指をこの距離だけ横に動かしたら、キーを送る（トラックパッドの横幅を 1 とした割合）
local SWIPE_DISTANCE = 0.15

local GHOSTTY_BUNDLE_ID = "com.mitchellh.ghostty"
local isTracking = false
local hasSent = false
local anchorX = 0

local function isGhosttyFrontmost()
  local app = hs.application.frontmostApplication()
  return app ~= nil and app:bundleID() == GHOSTTY_BUNDLE_ID
end

-- 3本指が一定の距離だけ横に動いたら、1回のスワイプにつき1回だけキーを送る
local function handleGesture(event)
  -- 3本指のスワイプ中は指の情報が空のイベントが交互に届くので、指が離れたとみなさずに読み飛ばす
  if #(event:getTouches() or {}) == 0 then return false end
  local count, averageX = readFingers(event)
  if count ~= FINGER_COUNT then
    isTracking = false
    return false
  end
  if not isTracking then
    isTracking, hasSent, anchorX = true, false, averageX
    return false
  end
  local movedX = averageX - anchorX
  if not hasSent and math.abs(movedX) >= SWIPE_DISTANCE then
    hasSent = true
    if isGhosttyFrontmost() then
      hs.eventtap.keyStroke({}, movedX < 0 and "f16" or "f17", 0)
    end
  end
  return false
end

threeFingerJumpTap = hs.eventtap.new({ hs.eventtap.event.types.gesture }, handleGesture)
threeFingerJumpTap:start()
