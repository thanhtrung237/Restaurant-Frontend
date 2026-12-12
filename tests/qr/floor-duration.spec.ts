import { expect, test } from "@playwright/test"
import { formatDuration, kitchenWaitTone } from "../../src/lib/format-duration"

test("formats elapsed time across hour and day boundaries", () => {
  expect([59, 60, 72, 1439, 1440].map(formatDuration)).toEqual([
    "59 phút",
    "1 giờ",
    "1 giờ 12 phút",
    "23 giờ 59 phút",
    "hơn 1 ngày",
  ])
})

test("uses the kitchen wait thresholds", () => {
  expect([9, 10, 20, 21].map(kitchenWaitTone)).toEqual(["normal", "warning", "warning", "danger"])
})
