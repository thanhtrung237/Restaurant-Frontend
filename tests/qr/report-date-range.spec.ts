import { expect, test } from "@playwright/test"
import { mockSessionRefresh } from "./staff-session"

test("branch comparison charts and ranks the selected metric from the API", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.route("https://fonts.googleapis.com/**", (route) => route.abort())
  await page.route("**/ws/**", (route) => route.abort())
  await page.addInitScript(() => {
    localStorage.setItem(
      "pho-viet-auth",
      JSON.stringify({
        version: 1,
        state: {
          role: "RESTAURANT_ADMIN",
          branchId: null,
          account: { id: 1, restaurantId: 1, fullName: "Quản trị" },
        },
      }),
    )
  })
  const branches = [
    { branchName: "Chi nhánh A", totalRevenue: "5000000", totalInvoices: 12, totalCancelRate: 3 },
    { branchName: "Chi nhánh B", totalRevenue: "4000000", totalInvoices: 28, totalCancelRate: 1 },
    { branchName: "Chi nhánh C", totalRevenue: "3000000", totalInvoices: 15, totalCancelRate: 6.5 },
  ]
  await page.route("**/api/v1/**", (route) => {
    const path = new URL(route.request().url()).pathname
    const data = path.endsWith("/reports/branch-comparison")
      ? {
          avgRevenue: "4000000",
          avgCancelRate: 3.5,
          branches: branches.map((branch, index) => ({
            ...branch,
            branchId: index + 10,
            rank: index + 1,
            avgInvoiceValue: "250000",
          })),
        }
      : path.endsWith("/branches/restaurant/1")
        ? branches.map((branch, index) => ({ id: index + 10, name: branch.branchName }))
        : null
    return route.fulfill({ json: { data } })
  })
  await mockSessionRefresh(page)
  await page.goto("/restaurant-admin/reports")
  await page.getByRole("tab", { name: "So sánh chi nhánh" }).click()
  const panel = page.getByRole("tabpanel", { name: "So sánh chi nhánh" })
  const firstBranch = panel.getByRole("row").nth(1).getByRole("cell").first()

  await expect(panel.getByRole("heading", { name: "Doanh thu theo chi nhánh" })).toBeVisible()
  await expect(firstBranch).toContainText("Chi nhánh A")

  await page.getByRole("button", { name: "Theo doanh thu", exact: true }).click()
  await page.getByRole("button", { name: "Theo số hóa đơn", exact: true }).click()
  await expect(panel.getByRole("heading", { name: "Số hóa đơn theo chi nhánh" })).toBeVisible()
  await expect(firstBranch).toContainText("Chi nhánh B")
  await panel.locator(".recharts-bar-rectangle path").first().hover()
  await expect(panel.locator("foreignObject")).toContainText("28 hóa đơn")

  await page.getByRole("button", { name: "Theo số hóa đơn", exact: true }).click()
  await page.getByRole("button", { name: "Theo tỷ lệ hủy", exact: true }).click()
  await expect(panel.getByRole("heading", { name: "Tỷ lệ hủy theo chi nhánh" })).toBeVisible()
  await expect(firstBranch).toContainText("Chi nhánh C")
  await panel.locator(".recharts-bar-rectangle path").first().hover()
  await expect(panel.locator("foreignObject")).toContainText("6,5%")

  await page.setViewportSize({ width: 390, height: 844 })
  await panel.getByRole("combobox", { name: "Chỉ số so sánh chi nhánh" }).selectOption("revenue")
  await expect(firstBranch).toContainText("Chi nhánh A")
})

test("keeps report filters and export aligned when resizing the page", async ({ page }) => {
  await page.setViewportSize({ width: 1760, height: 900 })
  await page.addInitScript(() => {
    localStorage.setItem(
      "pho-viet-auth",
      JSON.stringify({
        version: 1,
        state: {
          role: "RESTAURANT_ADMIN",
          branchId: null,
          account: { id: 1, restaurantId: 1, fullName: "Quản trị" },
        },
      }),
    )
  })
  await page.route("**/ws/**", (route) => route.abort())
  await page.route("**/api/v1/**", (route) => {
    const url = new URL(route.request().url())
    const path = url.pathname
    if (path.endsWith("/reports/export")) {
      expect(url.searchParams.get("format")).toBe("xlsx")
      expect(url.searchParams.get("type")).toBe("HOURLY")
      return route.fulfill({
        contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        body: "mock report workbook",
      })
    }
    const data = path.endsWith("/branches/restaurant/1")
      ? [{ id: 2, name: "Phở Việt Quận 1" }]
      : null
    return route.fulfill({ json: { data } })
  })

  await mockSessionRefresh(page)
  await page.goto("/restaurant-admin/reports")
  const exportButton = page.getByRole("button", { name: "Xuất báo cáo", exact: true })
  const branch = page.getByRole("button", { name: "Tất cả chi nhánh", exact: true })
  const date = page.getByRole("button", { name: /Chọn khoảng thời gian báo cáo/ })
  await expect(page.getByRole("button", { name: "Hôm qua", exact: true })).toBeVisible()

  for (const width of [1760, 1440, 1280, 1024, 834, 768]) {
    await page.setViewportSize({ width, height: 900 })
    await expect(exportButton).toBeInViewport({ ratio: 1 })
    const [branchBounds, dateBounds, exportBounds] = await Promise.all([
      branch.boundingBox(),
      date.boundingBox(),
      exportButton.boundingBox(),
    ])
    expect(branchBounds!.y).toBe(dateBounds!.y)
    expect(dateBounds!.y).toBe(exportBounds!.y)
    expect(exportBounds!.x).toBeGreaterThan(dateBounds!.x + dateBounds!.width)
  }

  await page.getByRole("button", { name: "Mở rộng thanh bên" }).click()
  await page.getByRole("tab", { name: "Theo khung giờ" }).click()
  await expect(exportButton).toBeInViewport({ ratio: 1 })
  await date.click()
  await expect(page.getByRole("dialog").getByRole("button", { name: "Hôm qua" })).toBeVisible()
  await page.keyboard.press("Escape")
  const downloaded = page.waitForEvent("download")
  await exportButton.click()
  expect((await downloaded).suggestedFilename()).toMatch(/^bao-cao-khung-gio-.*\.xlsx$/)
})

for (const width of [390, 1280]) {
  test(`report calendar jumps to past years at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 })
    await page.clock.setFixedTime(new Date("2026-11-21T05:00:00Z"))
    await page.addInitScript(() => {
      localStorage.setItem(
        "pho-viet-auth",
        JSON.stringify({
          version: 1,
          state: {
            role: "BRANCH_MANAGER",
            branchId: 2,
            account: { id: 1, restaurantId: 1, fullName: "Quản lý" },
          },
        }),
      )
    })
    await page.route("**/ws/**", (route) => route.abort())
    await page.route("**/api/v1/**", async (route) => {
      const url = new URL(route.request().url())
      if (url.pathname.endsWith("/operational-permissions/branches/2/me")) {
        return route.fulfill({ json: { data: ["VIEW_REPORT"] } })
      }
      const historical = url.searchParams.get("from")?.startsWith("2023-02-10")
      const data = url.pathname.endsWith("/reports/revenue")
        ? {
            totalRevenue: historical ? "6000000" : "0",
            avgRevenuePerInvoice: "0",
            revenueByPaymentMethod: historical ? { CASH: "1000000", BANK_TRANSFER: "3000000" } : {},
            totalInvoices: 0,
            totalGuests: 0,
            trend: historical
              ? [
                  { label: "2023-02", revenue: "1000000" },
                  { label: "2023-03", revenue: "2000000" },
                  { label: "2024-02", revenue: "3000000" },
                ]
              : [],
          }
        : url.pathname.endsWith("/reports/hourly") &&
            url.searchParams.get("from")?.startsWith("2026-11-20")
          ? { hourlySlots: [{ hour: 13, label: "13:00–14:00", revenue: "3614625" }] }
          : null
      await route.fulfill({ json: { data } })
    })

    await mockSessionRefresh(page)
    await page.goto("/branch-manager/reports")
    await expect(page.getByText("Chưa có doanh thu trong khoảng này")).toBeVisible()
    const paymentChart = page.getByRole("region", { name: "Phương thức thanh toán" })
    await expect(paymentChart.getByText("Chưa có thanh toán phát sinh")).toBeVisible()
    const rangeButton = page.getByRole("button", { name: /Chọn khoảng thời gian báo cáo/ })
    await rangeButton.click()
    await page.getByRole("dialog").getByRole("button", { name: "Hôm qua", exact: true }).click()
    await page.getByRole("button", { name: "Áp dụng", exact: true }).click()
    const hourlyChart = page.locator("div.rounded-card").filter({
      has: page.getByRole("heading", { name: /Doanh thu theo khung giờ · Hôm qua/ }),
    })
    await hourlyChart.locator(".recharts-bar-rectangle path").hover()
    await expect(hourlyChart.locator('path[fill="#EA4A2A"]')).toBeVisible()
    await expect(hourlyChart.locator("foreignObject")).toContainText("3.614.625đ")

    await rangeButton.click()
    const calendar = page.getByRole("dialog", { name: "Khoảng ngày báo cáo" })
    const year = page.getByRole("combobox", { name: "Năm hiển thị" })
    const month = page.getByRole("combobox", { name: "Tháng hiển thị" })
    await expect(month.getByRole("option", { name: "Tháng 11", exact: true })).toHaveCount(1)
    await expect(month.getByRole("option", { name: "Tháng 12" })).toBeDisabled()
    await expect(calendar.getByRole("button", { name: "30 ngày qua" })).toBeVisible()
    await calendar.getByRole("button", { name: "Tùy chỉnh" }).click()

    await year.selectOption("2023")
    await month.selectOption("1")
    await page.getByRole("button", { name: "10/02/2023", exact: true }).click()
    await year.selectOption("2024")
    await page.getByRole("button", { name: "29/02/2024", exact: true }).click()
    await expect(rangeButton).toHaveAccessibleName(/20\/11\/2026/)
    const requestedRange = page.waitForRequest((request) => {
      const url = new URL(request.url())
      return (
        url.pathname.endsWith("/reports/revenue") &&
        url.searchParams.get("from") === "2023-02-10T00:00:00" &&
        url.searchParams.get("to") === "2024-02-29T23:59:59" &&
        url.searchParams.get("groupBy") === "MONTH"
      )
    })
    await page.getByRole("button", { name: "Áp dụng", exact: true }).click()
    await requestedRange
    await expect(page.getByRole("heading", { name: "Doanh thu theo tháng" })).toBeVisible()
    await expect(rangeButton).toHaveAccessibleName(/10\/02\/2023 – 29\/02\/2024/)
    const legend = paymentChart.getByRole("list", { name: "Số tiền và tỷ trọng theo phương thức" })
    await expect(paymentChart.locator("path.recharts-sector")).toHaveCount(2)
    await expect(paymentChart.getByText(/4\.000\.000/)).toBeVisible()
    await expect(legend.getByRole("listitem").filter({ hasText: "Tiền mặt" })).toContainText(
      "25.0%",
    )
    await expect(legend.getByRole("listitem").filter({ hasText: "Chuyển khoản QR" })).toContainText(
      "75.0%",
    )
    await paymentChart.locator("path.recharts-sector").first().dispatchEvent("mouseover")
    await expect(paymentChart.locator(".recharts-tooltip-item-value")).toHaveText(
      /1\.000\.000.*25\.0%/,
    )

    await rangeButton.click()
    await page.getByRole("button", { name: "Năm trước", exact: true }).click()
    await expect(calendar.getByText("01/01/2025 – 31/12/2025", { exact: true })).toBeVisible()
    await page.getByRole("button", { name: "Hủy", exact: true }).click()
    await expect(rangeButton).toHaveAccessibleName(/10\/02\/2023 – 29\/02\/2024/)

    await rangeButton.click()
    await calendar.getByRole("button", { name: "Tùy chỉnh" }).click()
    await year.selectOption("2023")
    await month.selectOption("1")
    await page.getByRole("button", { name: "10/02/2023", exact: true }).click()
    await year.selectOption("2026")
    await month.selectOption("4")
    await page.getByRole("button", { name: "01/05/2026", exact: true }).click()
    await page.getByRole("button", { name: "Áp dụng", exact: true }).click()
    const yearlyChart = page.locator("div.rounded-card").filter({
      has: page.getByRole("heading", { name: "Doanh thu theo năm" }),
    })
    await expect(yearlyChart.getByText("2023", { exact: true })).toBeVisible()
    await expect(yearlyChart.getByText("2026", { exact: true })).toBeVisible()
    const firstBar = yearlyChart.locator(".recharts-bar-rectangle").first()
    await expect(firstBar.locator("path")).toHaveCSS("fill", "rgb(253, 215, 199)")
    await firstBar.locator("path").hover()
    await expect(yearlyChart.locator('path[fill="#EA4A2A"]')).toBeVisible()
    await expect(yearlyChart.locator("foreignObject")).toContainText("Năm 2023")
    await expect(yearlyChart.locator("foreignObject")).toContainText("3.000.000")
    await yearlyChart.getByRole("heading").hover()
    await expect(yearlyChart.locator("foreignObject")).toHaveCount(0)
  })
}
