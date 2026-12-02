local CHROME_BUNDLE_ID = "com.google.Chrome"
local NEW_WINDOW_CHECK_INTERVAL_SECONDS = 0.05
local NEW_WINDOW_MAX_CHECKS = 40

-- 相方を前に出したあと、フォーカスの変化に反応しない時間（秒）
local IGNORE_FOCUS_AFTER_RAISE_SECONDS = 0.5

local newWindowWatcher = nil
local ignoreFocusUntil = 0
-- 左右に並べた 2 つのウィンドウの組。ウィンドウの ID から相方のウィンドウの ID を引けるように、両方向に入れる
local partnerIds = {}

-- 2 つのウィンドウを組にする。どちらかが前から別のウィンドウと組になっていたら、その組は解く
local function pairWindows(windowA, windowB)
  for _, window in ipairs({ windowA, windowB }) do
    local oldPartnerId = partnerIds[window:id()]
    if oldPartnerId then partnerIds[oldPartnerId] = nil end
  end
  partnerIds[windowA:id()] = windowB:id()
  partnerIds[windowB:id()] = windowA:id()
end

-- 相方のウィンドウを返す。相方が閉じられていたら組を解いて nil を返す
local function partnerOf(window)
  local partnerId = partnerIds[window:id()]
  if not partnerId then return nil end

  local partner = hs.window.get(partnerId)
  if not partner then
    partnerIds[window:id()] = nil
    partnerIds[partnerId] = nil
  end
  return partner
end

local function isRightBehind(frontWindow, backWindow)
  local orderedWindows = hs.window.orderedWindows()
  return #orderedWindows >= 2
    and orderedWindows[1]:id() == frontWindow:id()
    and orderedWindows[2]:id() == backWindow:id()
end

-- 組になったウィンドウが前に来たら、相方もそのすぐ後ろまで前に出す
-- 並べ替えた直後は反応しない。相方を前に出すと一瞬だけ相方が選ばれてまたこの処理が呼ばれ、重なり順の更新も遅れるので、2 つが交互に前に出続けてしまうため
local function bringPartnerForward(window)
  if hs.timer.secondsSinceEpoch() < ignoreFocusUntil then return end

  local partner = partnerOf(window)
  if not partner or not partner:isVisible() or isRightBehind(window, partner) then return end

  ignoreFocusUntil = hs.timer.secondsSinceEpoch() + IGNORE_FOCUS_AFTER_RAISE_SECONDS
  partner:raise()
  window:focus()
end

local function placeSideBySide(leftWindow, rightWindow)
  local screenFrame = leftWindow:screen():frame()
  local halfWidth = screenFrame.w / 2
  leftWindow:setFrame({ x = screenFrame.x, y = screenFrame.y, w = halfWidth, h = screenFrame.h }, 0)
  rightWindow:setFrame({ x = screenFrame.x + halfWidth, y = screenFrame.y, w = halfWidth, h = screenFrame.h }, 0)
end

local function waitForNewWindow(app, originalWindow, onNewWindowFocused)
  if newWindowWatcher then newWindowWatcher:stop() end

  local checkCount = 0
  newWindowWatcher = hs.timer.doEvery(NEW_WINDOW_CHECK_INTERVAL_SECONDS, function()
    checkCount = checkCount + 1
    local focusedWindow = app:focusedWindow()
    if focusedWindow and focusedWindow:id() ~= originalWindow:id() then
      newWindowWatcher:stop()
      onNewWindowFocused(focusedWindow)
    elseif checkCount >= NEW_WINDOW_MAX_CHECKS then
      newWindowWatcher:stop()
    end
  end)
end

-- Raycast の Script Command から `hs -c` で呼び出すので、グローバル関数にしている
function splitChromeWindow()
  local app = hs.application.frontmostApplication()
  if app:bundleID() ~= CHROME_BUNDLE_ID then return end

  local originalWindow = app:focusedWindow()
  if not originalWindow then return end

  hs.eventtap.keyStroke({ "cmd" }, "n", 0, app)
  waitForNewWindow(app, originalWindow, function(newWindow)
    placeSideBySide(originalWindow, newWindow)
    pairWindows(originalWindow, newWindow)
  end)
end

-- 組になったウィンドウを、1 つのウィンドウのように一緒に前に出す
chromeSplitPairFilter = hs.window.filter.new(false):setAppFilter("Google Chrome")
chromeSplitPairFilter:subscribe(hs.window.filter.windowFocused, bringPartnerForward)

-- cmd + ctrl + option + shift + F13 で、Chrome の新しいウィンドウを開いて左右半分ずつに並べる
-- 手で押すキーではなく Karabiner（chrome-split-window）が Cmd+D から送るキーなので、他のショートカットと重ならないキーにしている
chromeSplitHotkey = hs.hotkey.bind({ "cmd", "alt", "ctrl", "shift" }, "f13", splitChromeWindow)
