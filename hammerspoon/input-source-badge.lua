-- マウスポインタのすぐ右に、今の入力が英数かかなかを表す丸いバッジをいつも表示する

-- バッジの直径と、白いふちと影が切れないように丸のまわりに空ける余白
local BADGE_SIZE = 17
local PADDING = 4
local CANVAS_SIZE = BADGE_SIZE + PADDING * 2

-- バッジの置き場所。初期設定の大きさの矢印ポインタの真横に置く
-- 矢印の先からバッジの左端までの距離と、矢印の先からバッジの真ん中までの高さ
local GAP_FROM_POINTER_X = 16
local POINTER_MIDDLE_Y = 6

-- 英数は水色の「A」、かなはピンクの「あ」にする。丸ゴシックで丸っこく見せる
local FONT = "HiraMaruProN-W4"
local FONT_SIZE = 10
local STYLES = {
    eisuu = { text = "A", color = { hex = "#7EC8E3" } },
    kana = { text = "あ", color = { hex = "#F5A3C7" } },
}

local function currentInputKind()
    local sourceID = hs.keycodes.currentSourceID() or ""
    if sourceID:find("keylayout") or sourceID:find("Roman") then
        return "eisuu"
    end
    return "kana"
end

-- バッジを作る
-- canvas と eventtap と watcher は、local にすると GC で回収されて動かなくなるので、グローバルに置く
InputSourceBadge_canvas = hs.canvas.new({ x = 0, y = 0, w = CANVAS_SIZE, h = CANVAS_SIZE })
InputSourceBadge_canvas:level(hs.canvas.windowLevels.cursor)
InputSourceBadge_canvas:behavior({ "canJoinAllSpaces", "stationary", "fullScreenAuxiliary" })
InputSourceBadge_canvas:appendElements({
    type = "circle",
    action = "strokeAndFill",
    center = { x = CANVAS_SIZE / 2, y = CANVAS_SIZE / 2 },
    radius = BADGE_SIZE / 2,
    fillColor = STYLES.eisuu.color,
    strokeColor = { white = 1, alpha = 0.9 },
    strokeWidth = 1.5,
    withShadow = true,
    shadow = { blurRadius = 3, offset = { h = -1, w = 0 }, color = { white = 0, alpha = 0.3 } },
}, {
    type = "text",
    text = STYLES.eisuu.text,
    textFont = FONT,
    textSize = FONT_SIZE,
    textColor = { white = 1 },
    textAlignment = "center",
})

local function centerBadgeText()
    local textSize = InputSourceBadge_canvas:minimumTextSize(2, InputSourceBadge_canvas[2].text)
    local top = (CANVAS_SIZE - textSize.h) / 2
    -- 文字の下が切れないように、枠はキャンバスの下の端まで広げる。文字は枠の上から描かれるので位置は変わらない
    InputSourceBadge_canvas[2].frame = { x = 0, y = top, w = CANVAS_SIZE, h = CANVAS_SIZE - top }
end

local function updateBadgeStyle()
    local style = STYLES[currentInputKind()]
    InputSourceBadge_canvas[1].fillColor = style.color
    InputSourceBadge_canvas[2].text = style.text
    centerBadgeText()
end

local function moveBadgeToPointer()
    local pointer = hs.mouse.absolutePosition()
    InputSourceBadge_canvas:topLeft({
        x = pointer.x + GAP_FROM_POINTER_X - PADDING,
        y = pointer.y + POINTER_MIDDLE_Y - CANVAS_SIZE / 2,
    })
end

updateBadgeStyle()
moveBadgeToPointer()
InputSourceBadge_canvas:show()

-- 入力ソースが変わったら、バッジの色と文字を変える
-- hs.keycodes.inputSourceChanged は macOS 26.6 だと英数（ABC）に切り替えたときに呼ばれないので、macOS 全体に流れる知らせを受け取る
InputSourceBadge_sourceWatcher = hs.distributednotifications.new(
    updateBadgeStyle,
    "com.apple.Carbon.TISNotifySelectedKeyboardInputSourceChanged"
)
InputSourceBadge_sourceWatcher:start()

-- ポインタが動いたら、バッジもついていく
local mouseEvents = hs.eventtap.event.types
InputSourceBadge_mouseTap = hs.eventtap.new({
    mouseEvents.mouseMoved,
    mouseEvents.leftMouseDragged,
    mouseEvents.rightMouseDragged,
    mouseEvents.otherMouseDragged,
}, function()
    moveBadgeToPointer()
    return false
end)
InputSourceBadge_mouseTap:start()

-- eventtap はスリープ復帰などで止まることがあるので、止まっていたら動かし直す
InputSourceBadge_heartbeat = hs.timer.doEvery(30, function()
    if not InputSourceBadge_mouseTap:isEnabled() then
        InputSourceBadge_mouseTap:start()
    end
end)
