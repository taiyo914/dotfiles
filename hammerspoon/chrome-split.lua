local CHROME_BUNDLE_ID = "com.google.Chrome"
local NEW_WINDOW_CHECK_INTERVAL_SECONDS = 0.05
local NEW_WINDOW_MAX_CHECKS = 40

-- 別のウィンドウが選ばれてから、相方が閉じられていないかを確かめるまでの時間（秒）。閉じたウィンドウは、0.25 秒ほど遅れて一覧から消えるため
local CLOSED_PARTNER_CHECK_DELAY_SECONDS = 0.35
-- 別のウィンドウが選ばれなくても、相方が閉じられていないかを確かめる間隔（秒）
local CLOSED_PARTNER_FALLBACK_INTERVAL_SECONDS = 2

-- 相方を前に出したあと、フォーカスの変化に反応しない時間（秒）
local IGNORE_FOCUS_AFTER_RAISE_SECONDS = 0.5

local newWindowWatcher = nil
local ignoreFocusUntil = 0
-- 左右に並べた 2 つのウィンドウの組。ウィンドウの ID から相方のウィンドウの ID を引けるように、両方向に入れる
local partnerIds = {}

-- 他のデスクトップにあるウィンドウや、最小化したウィンドウの ID も含めて返す
local function openWindowIds()
  local ids = {}
  for _, windowInfo in ipairs(hs.window.list(true)) do
    ids[windowInfo.kCGWindowNumber] = true
  end
  return ids
end

-- 組の片方が閉じられていたら、組を解いて、残ったウィンドウを画面いっぱいに広げる
local function expandWindowsWithClosedPartner()
  local isOpen = openWindowIds()
  for windowId, partnerId in pairs(partnerIds) do
    if not isOpen[windowId] then
      partnerIds[windowId] = nil
      partnerIds[partnerId] = nil
      local remainingWindow = isOpen[partnerId] and hs.window.get(partnerId)
      if remainingWindow then remainingWindow:maximize(0) end
    end
  end
  if next(partnerIds) == nil then closedPartnerFallbackTimer:stop() end
end

-- Chrome のウィンドウを閉じても windowDestroyed のイベントが届かないので、別のウィンドウが選ばれたときに、ウィンドウの一覧を見て確かめる
closedPartnerCheckTimer = hs.timer.delayed.new(CLOSED_PARTNER_CHECK_DELAY_SECONDS, expandWindowsWithClosedPartner)

local function checkClosedPartnerSoon()
  if next(partnerIds) ~= nil then closedPartnerCheckTimer:start() end
end

-- 後ろのウィンドウをマウスで閉じたときなど、選ばれているウィンドウが変わらない場合のために、組があるあいだだけ一定の間隔でも確かめる
closedPartnerFallbackTimer = hs.timer.new(CLOSED_PARTNER_FALLBACK_INTERVAL_SECONDS, expandWindowsWithClosedPartner)

-- 2 つのウィンドウを組にする。どちらかが前から別のウィンドウと組になっていたら、その組は解く
local function pairWindows(windowA, windowB)
  for _, window in ipairs({ windowA, windowB }) do
    local oldPartnerId = partnerIds[window:id()]
    if oldPartnerId then partnerIds[oldPartnerId] = nil end
  end
  partnerIds[windowA:id()] = windowB:id()
  partnerIds[windowB:id()] = windowA:id()
  closedPartnerFallbackTimer:start()
end

-- 相方のウィンドウを返す。組になっていないときや、相方がもう閉じられているときは nil を返す
local function partnerOf(window)
  local partnerId = partnerIds[window:id()]
  return partnerId and hs.window.get(partnerId)
end

-- ピクチャーインピクチャーのようにいつも手前に出ているウィンドウ（layer が 0 以外）と、アドレスバーの候補のような付属の表示は、普通のウィンドウとして扱わない
local function isNormalWindow(windowInfo)
  if windowInfo.kCGWindowLayer ~= 0 then return false end
  local window = hs.window.get(windowInfo.kCGWindowNumber)
  return window ~= nil and window:isStandard()
end

-- 相方が、組のウィンドウ以外の普通のウィンドウに少しでも隠れているかを返す
local function isCoveredByOthers(partner, window)
  local partnerFrame = partner:frame()
  for _, windowInfo in ipairs(hs.window.list(false)) do
    local id = windowInfo.kCGWindowNumber
    if id == partner:id() then return false end

    local bounds = windowInfo.kCGWindowBounds
    local overlap = partnerFrame:intersect({ x = bounds.X, y = bounds.Y, w = bounds.Width, h = bounds.Height })
    if id ~= window:id() and overlap.area > 0 and isNormalWindow(windowInfo) then return true end
  end
  return false
end

-- 組になったウィンドウが前に来たときに、相方が他のウィンドウに隠れていたら、相方もそのすぐ後ろまで前に出す
-- 隠れていないときは何もしない。左右を切り替えるたびに前に出すと、選ばれているウィンドウが何度も入れ替わって画面がちらつくため
-- 並べ替えた直後は反応しない。相方を前に出すと一瞬だけ相方が選ばれてまたこの処理が呼ばれ、重なり順の更新も遅れるので、2 つが交互に前に出続けてしまうため
local function bringPartnerForward(window)
  if hs.timer.secondsSinceEpoch() < ignoreFocusUntil then return end

  local partner = partnerOf(window)
  if not partner or not partner:isVisible() or not isCoveredByOthers(partner, window) then return end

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
chromeSplitPairFilter:subscribe(hs.window.filter.windowFocused, { bringPartnerForward, checkClosedPartnerSoon })

-- cmd + ctrl + option + shift + F13 で、Chrome の新しいウィンドウを開いて左右半分ずつに並べる
-- 手で押すキーではなく Karabiner（chrome-split-window）が Cmd+D から送るキーなので、他のショートカットと重ならないキーにしている
chromeSplitHotkey = hs.hotkey.bind({ "cmd", "alt", "ctrl", "shift" }, "f13", splitChromeWindow)
