export const kitchenWait = { warning: 10, danger: 20 }

export function formatDuration(minutes: number) {
  if (!Number.isFinite(minutes)) return "—"
  const elapsed = Math.max(0, Math.floor(minutes))
  if (elapsed >= 1440)
    return elapsed < 2880 ? "hơn 1 ngày" : `hơn ${Math.floor(elapsed / 1440)} ngày`
  if (elapsed < 60) return `${elapsed} phút`
  const rest = elapsed % 60
  return `${Math.floor(elapsed / 60)} giờ${rest ? ` ${rest} phút` : ""}`
}

export function kitchenWaitTone(minutes: number) {
  return minutes > kitchenWait.danger
    ? "danger"
    : minutes >= kitchenWait.warning
      ? "warning"
      : "normal"
}
