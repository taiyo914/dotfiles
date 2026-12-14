local M = {}

-- トラックパッドに触れている指の数と、指の横位置の平均を求める
-- 手のひらや親指を置いているだけの指（isResting）は数えない
function M.read(event)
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

return M
