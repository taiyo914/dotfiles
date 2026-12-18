-- control + option + 1〜5 で、よく使うアプリを前面に出す
local APPS_BY_KEY = {
  { key = "1", bundleId = "com.apple.systempreferences" }, -- システム設定
  { key = "2", bundleId = "com.mitchellh.ghostty" }, -- Ghostty
  { key = "3", bundleId = "md.obsidian" }, -- Obsidian
  { key = "4", bundleId = "com.google.Chrome" }, -- Chrome
  { key = "5", bundleId = "com.tinyspeck.slackmacgap" }, -- Slack
}

-- 今いるデスクトップにある、そのアプリのウィンドウのうち一番手前のものを探す
local function frontmostWindowOnCurrentSpace(bundleId)
  for _, window in ipairs(hs.window.orderedWindows()) do
    local app = window:application()
    if app and app:bundleID() == bundleId and window:isStandard() then return window end
  end
end

-- 今いるデスクトップにウィンドウがあればそれを前面に出す。なければアプリを起動するか、ウィンドウのあるデスクトップに移る
-- launchOrFocus だけだと、別のデスクトップのウィンドウが前面に出て、今のデスクトップから移ってしまうことがあるため
local function focusApp(bundleId)
  local window = frontmostWindowOnCurrentSpace(bundleId)
  if window then
    window:focus()
  else
    hs.application.launchOrFocusByBundleID(bundleId)
  end
end

-- キーを割り当てる。グローバル変数に入れて、ガベージコレクションで割り当てが消えないようにする
appHotkeys = {}
for _, app in ipairs(APPS_BY_KEY) do
  table.insert(appHotkeys, hs.hotkey.bind({ "alt", "ctrl" }, app.key, function() focusApp(app.bundleId) end))
end
