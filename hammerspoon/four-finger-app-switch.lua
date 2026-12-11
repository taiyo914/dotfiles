-- 4本指を横に動かして、cmd + tab のアプリ切り替え（AltTab）を操作する
-- 指が触れている間は cmd を押したままにして、一覧を開いたままにする。指を離すと、選んでいるアプリに切り替わる

-- 切り替えに使う指の本数
local FINGER_COUNT = 4
-- 指をこの距離だけ横に動かすたびに、選ぶアプリを1つずらす（トラックパッドの横幅を 1 とした割合）
local STEP_DISTANCE = 0.08

local cmdKeyCode = hs.keycodes.map.cmd
local shiftKeyCode = hs.keycodes.map.shift
local isTracking = false
local isCmdHeld = false
local anchorX = 0

-- トラックパッドに触れている指の数と、指の横位置の平均を求める
-- 手のひらや親指を置いているだけの指（isResting）は数えない
local function readFingers(event)
  local count, sumX = 0, 0
  for _, touch in ipairs(event:getTouches() or {}) do
    local isTouching = touch.phase ~= "ended" and touch.phase ~= "cancelled"
    if isTouching and not touch.isResting then
      count = count + 1
      sumX = sumX + touch.normalizedPosition.x
    end
  end
  if count == 0 then return 0, nil end
  return count, sumX / count
end

-- cmd を押したまま tab を押して離し、選ぶアプリを1つ先に進める
local function pressTab()
  hs.eventtap.event.newKeyEvent({ "cmd" }, "tab", true):post()
  hs.eventtap.event.newKeyEvent({ "cmd" }, "tab", false):post()
end

-- cmd を押したまま shift だけを押して離し、選ぶアプリを1つ前に戻す
-- AltTab の「前に戻る」を shift だけにしているので、shift + tab ではなく shift だけを送る
local function pressShift()
  hs.eventtap.event.newKeyEvent(shiftKeyCode, true):setFlags({ cmd = true, shift = true }):post()
  hs.eventtap.event.newKeyEvent(shiftKeyCode, false):setFlags({ cmd = true }):post()
end

-- アプリ一覧が開いていなければ、cmd を押して tab で開く
-- 左に動かして開いたときは shift を2回押して、cmd + shift + tab と同じく一覧の一番後ろを選ぶ
local function stepSwitcher(direction)
  if not isCmdHeld then
    hs.eventtap.event.newKeyEvent(cmdKeyCode, true):post()
    isCmdHeld = true
    pressTab()
    if direction < 0 then
      pressShift()
      pressShift()
    end
    return
  end
  if direction > 0 then pressTab() else pressShift() end
end

-- 指を離したときに cmd を離して、選んでいるアプリに切り替える
local function finishSwitch()
  if isCmdHeld then
    hs.eventtap.event.newKeyEvent(cmdKeyCode, false):post()
    isCmdHeld = false
  end
  isTracking = false
end

-- トラックパッドの指の動きを見て、アプリ切り替えを始める・進める・終える
local function handleGesture(event)
  local count, averageX = readFingers(event)
  if count ~= FINGER_COUNT then
    if isTracking then finishSwitch() end
    return false
  end
  if not isTracking then
    isTracking = true
    anchorX = averageX
    return false
  end
  local movedX = averageX - anchorX
  while math.abs(movedX) >= STEP_DISTANCE do
    local direction = movedX > 0 and 1 or -1
    stepSwitcher(direction)
    anchorX = anchorX + direction * STEP_DISTANCE
    movedX = averageX - anchorX
  end
  return false
end

fourFingerAppSwitchTap = hs.eventtap.new({ hs.eventtap.event.types.gesture }, handleGesture)
fourFingerAppSwitchTap:start()
