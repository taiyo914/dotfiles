-- 閉じずに残すアプリ（Ghostty、Chrome、Obsidian、Slack）
local KEPT_BUNDLE_IDS = {
  ["com.mitchellh.ghostty"] = true,
  ["com.google.Chrome"] = true,
  ["md.obsidian"] = true,
  ["com.tinyspeck.slackmacgap"] = true,
}
-- Finder は終了できないので、ウィンドウを閉じるだけにする
local FINDER_BUNDLE_ID = "com.apple.finder"
-- Dock にアイコンが出るアプリ（hs.application:kind() が 1）。ウィンドウを閉じても AltTab に残るので終了する
local DOCK_APP_KIND = 1
-- 画面を持たない背景だけのプロセス（hs.application:kind() が -1）。閉じるウィンドウがないので調べない
local BACKGROUND_ONLY_KIND = -1

-- 普通のウィンドウだけを閉じる。通知センターのウィジェットのような、背景で動くアプリの特別なウィンドウは閉じない
local function closeStandardWindows(app)
  for _, window in ipairs(app:allWindows()) do
    if window:isStandard() then window:close() end
  end
end

-- 残すアプリ以外について、Dock に出るアプリは終了し、Dock に出ないアプリ（Hammerspoon など）はウィンドウだけ閉じる
-- 終了は Cmd+Q と同じやり方なので、保存していない書類があるアプリは保存するか聞いてくる
local function closeOtherApps()
  for _, app in ipairs(hs.application.runningApplications()) do
    local bundleId = app:bundleID()
    if not KEPT_BUNDLE_IDS[bundleId] and app:kind() ~= BACKGROUND_ONLY_KIND then
      if app:kind() == DOCK_APP_KIND and bundleId ~= FINDER_BUNDLE_ID then
        app:kill()
      else
        closeStandardWindows(app)
      end
    end
  end
end

-- control + option + w で、Ghostty、Chrome、Obsidian、Slack 以外のアプリを終了するか、ウィンドウを閉じる
closeOtherAppsHotkey = hs.hotkey.bind({ "alt", "ctrl" }, "W", closeOtherApps)
