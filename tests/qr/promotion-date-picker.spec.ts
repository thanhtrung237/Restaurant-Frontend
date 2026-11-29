import { expect, test } from "@playwright/test"
import { mockSessionRefresh } from "./staff-session"

test("edits the promotion dates and time window using pickers and saves them", async ({ page }) => {
  const promotion = {
    id: 1,
    restaurantId: 1,
    name: "Khuyến mãi tại quán",
    startDate: "2026-03-23",
    endDate: "2026-03-24",
    timeWindow: "08:10-09:20",
    allBranches: true,
    status: "ACTIVE",
    action: JSON.stringify({ type: "fixed_amount", value: 10000 }),
  }
  await page.setViewportSize({ width: 390, height: 844 })
  await page.addInitScript(() => {
    localStorage.setItem(
      "pho-viet-auth",
      JSON.stringify({
        version: 1,
        state: {
          role: "RESTAURANT_ADMIN",
          branchId: null,
          assignmentId: 7,
          account: { id: 1, restaurantId: 1, fullName: "Quản trị test" },
        },
      }),
    )
  })
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request()
    const path = new URL(request.url()).pathname
    const headers = {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Headers": "*",
      "Access-Control-Allow-Methods": "GET,PUT,OPTIONS",
    }
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers })
    let data: unknown = []
    if (path.endsWith("/promotions/1")) data = promotion
    if (path.endsWith("/assignments/account/1"))
      data = [{ id: 7, roleCode: "MANAGER", branchId: null }]
    if (path.endsWith("/restaurants/1")) data = { id: 1, name: "Nhà hàng test" }
    if (path.endsWith("/dishes/restaurant/1") || path.endsWith("/promotions/restaurant/1")) {
      data = { content: [], totalElements: 0 }
    }
    return route.fulfill({ headers, json: { data } })
  })

  await mockSessionRefresh(page)
  await page.goto("/restaurant-admin/promotions/1/edit")
  const start = page.getByRole("button", { name: /^Từ ngày/ })
  const end = page.getByRole("button", { name: /^Đến ngày/ })
  await expect(start).toHaveText("23/03/2026")
  await expect(end).toHaveText("24/03/2026")
  await start.click()
  const startCalendar = page.getByRole("dialog", { name: "Từ ngày" })
  await expect(startCalendar).toBeInViewport({ ratio: 1 })
  await expect(
    startCalendar.getByRole("button", { name: /Ngày 23\/03\/2026 · Đã chọn/ }),
  ).toBeVisible()
  await startCalendar.getByRole("button", { name: "Ngày 26/03/2026", exact: true }).click()
  await expect(startCalendar).toBeHidden()
  await expect(end).toHaveText("Chọn ngày")
  await end.click()
  const endCalendar = page.getByRole("dialog", { name: "Đến ngày" })
  await expect(
    endCalendar.getByRole("button", { name: "Ngày 25/03/2026", exact: true }),
  ).toBeDisabled()
  await endCalendar.getByRole("button", { name: "Ngày 26/03/2026", exact: true }).click()
  await expect(end).toHaveText("26/03/2026")

  const selectTime = async (label: string, hour: string, minute: string) => {
    const name = `Chọn giờ · ${label}`
    await page.getByRole("button", { name, exact: true }).click()
    const picker = page.getByRole("dialog", { name, exact: true })
    for (const [part, option] of [
      ["Giờ", hour],
      ["Phút", minute],
    ]) {
      await picker.getByRole("combobox", { name: part, exact: true }).click()
      await page.getByRole("option", { name: option, exact: true }).click()
    }
    await picker.getByRole("button", { name: "Áp dụng", exact: true }).click()
    await expect(picker).toBeHidden()
    await expect(page.getByRole("textbox", { name: label, exact: true })).toHaveValue(
      `${hour}:${minute}`,
    )
  }

  await expect(page.getByRole("textbox", { name: "Từ giờ", exact: true })).toHaveValue("08:10")
  await page.getByRole("button", { name: "Áp dụng cả ngày" }).click()
  await expect(page.getByRole("textbox", { name: "Từ giờ", exact: true })).toHaveValue("")
  await expect(page.getByRole("textbox", { name: "Đến giờ", exact: true })).toHaveValue("")
  await selectTime("Từ giờ", "05", "17")
  await selectTime("Đến giờ", "07", "59")

  const saveRequest = page.waitForRequest(
    (request) =>
      request.method() === "PUT" && new URL(request.url()).pathname.endsWith("/promotions/1"),
  )
  await page.getByRole("button", { name: "Lưu thay đổi", exact: true }).click()
  expect((await saveRequest).postDataJSON()).toMatchObject({
    startDate: "2026-03-26",
    endDate: "2026-03-26",
    timeWindow: "05:17-07:59",
  })
})
