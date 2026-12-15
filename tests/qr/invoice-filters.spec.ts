import { readFile } from "node:fs/promises"
import { strFromU8, unzipSync } from "fflate"
import { expect, test } from "@playwright/test"
import { mockSessionRefresh } from "./staff-session"

test.use({ timezoneId: "America/Los_Angeles" })

const branches = [
  { id: 2, name: "Chi nhánh 1", restaurantId: 1 },
  { id: 3, name: "Chi nhánh 2", restaurantId: 1 },
]
const invoices = [
  {
    id: 41,
    invoiceNumber: "HD-ISSUED",
    tableName: "Bàn 1",
    areaId: 11,
    areaName: "Tầng 1",
    status: "ISSUED",
    issuerName: "nguyen thu ngân",
    grandTotal: 120000,
    createdAt: "2026-11-26T17:30:00Z",
  },
  {
    id: 42,
    invoiceNumber: "HD-PAID",
    tableName: "Bàn 2",
    areaId: 12,
    areaName: "Tầng 2",
    status: "PAID",
    grandTotal: 200000,
    createdAt: "2026-11-27T10:00:00",
  },
  {
    id: 43,
    invoiceNumber: "HD-PENDING",
    tableName: "Bàn 2",
    areaId: 12,
    areaName: "Tầng 2",
    status: "PENDING",
    grandTotal: 70000,
    createdAt: "2026-11-27T16:00:00",
  },
  {
    id: 44,
    invoiceNumber: "HD-OLD",
    tableName: "Bàn 1",
    areaId: 11,
    areaName: "Tầng 1",
    status: "CANCELLED",
    grandTotal: 60000,
    createdAt: "2026-11-26T23:59:59",
  },
  {
    id: 45,
    invoiceNumber: "HD-TAKEAWAY-45",
    tableName: "Mang về #45",
    takeaway: true,
    status: "PENDING",
    grandTotal: 50000,
    createdAt: "2026-11-27T16:00:00",
  },
  {
    id: 46,
    invoiceNumber: "HD-TAKEAWAY-46",
    tableName: "Mang về #46",
    status: "PENDING",
    grandTotal: 50000,
    createdAt: "2026-11-27T16:00:00",
  },
]

test("paginates filtered invoices and keeps the total across pages", async ({ page }) => {
  test.setTimeout(90_000)
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.clock.setFixedTime(new Date("2026-11-26T18:00:00Z"))
  await page.addInitScript(() => {
    localStorage.setItem(
      "pho-viet-auth",
      JSON.stringify({
        version: 1,
        state: {
          role: "RESTAURANT_ADMIN",
          account: { id: 1, restaurantId: 1, fullName: "Quản trị" },
        },
      }),
    )
  })
  const rows = Array.from({ length: 12 }, (_, i) => ({
    ...invoices[1],
    id: i + 100,
    invoiceNumber: `HD-PAGER-${String(i + 1).padStart(2, "0")}`,
  }))
  await page.route("**/ws/**", (route) => route.abort())
  await page.route("**/api/v1/**", (route) => {
    const path = new URL(route.request().url()).pathname
    const data = path.endsWith("/invoices/branch/2")
      ? rows
      : path.endsWith("/branches/restaurant/1")
        ? branches
        : []
    return route.fulfill({ json: { data } })
  })
  await mockSessionRefresh(page)
  await page.goto("/restaurant-admin/invoices?chi-nhanh=2")
  await expect(page.getByText("Trang 1 / 2")).toBeVisible({ timeout: 30_000 })
  await expect(page.getByText("Hiển thị 10 / 12 hóa đơn")).toBeVisible()
  const heading = page.getByRole("heading", { name: "Hóa đơn", exact: true })
  for (const width of [1280, 360]) {
    await page.setViewportSize({ width, height: 620 })
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(120)
    await expect(heading).toBeInViewport()
    expect((await heading.boundingBox())?.y).toBeLessThan(80)
  }
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.getByRole("button", { name: "Trang sau" }).click()
  await expect(page.getByText("Trang 2 / 2")).toBeVisible()
  await expect(
    page.getByText("HD-PAGER-01", { exact: true }).filter({ visible: true }),
  ).toBeVisible()
  await expect(page.getByText("HD-PAGER-12", { exact: true })).toHaveCount(0)
  await expect(page.getByText("2.400.000đ", { exact: true })).toBeVisible()
  await expect(page.getByText("Hiển thị 2 / 12 hóa đơn")).toBeVisible()
  const search = page.getByRole("textbox", { name: "Tìm theo số hóa đơn, tên bàn hoặc nhân viên" })
  await search.fill("HD-PAGER-01")
  await search.press("Enter")
  await expect(
    page.getByText("HD-PAGER-01", { exact: true }).filter({ visible: true }),
  ).toBeVisible()
  await expect(page.getByRole("button", { name: "Trang sau" })).toHaveCount(0)
})

for (const width of [360, 834, 1440]) {
  test(`filters invoices by Vietnam dates and keeps applied state on return at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 850 })
    await page.clock.setFixedTime(new Date("2026-11-26T18:00:00Z"))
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

    const listRequests: string[] = []
    await page.route("**/ws/**", (route) => route.abort())
    await page.route("**/api/v1/**", (route) => {
      const path = new URL(route.request().url()).pathname
      if (path.includes("/invoices/branch/")) listRequests.push(path)
      const data = path.endsWith("/branches/restaurant/1")
        ? branches
        : path.endsWith("/invoices/branch/2")
          ? invoices
          : path.endsWith("/invoices/41")
            ? {
                ...invoices[0],
                branchId: 2,
                branchName: branches[0].name,
                tableSessionId: 1,
                totalPaid: 120000,
              }
            : path.endsWith("/restaurants/1")
              ? { id: 1, name: "Nhà hàng" }
              : []
      return route.fulfill({ json: { data } })
    })

    await mockSessionRefresh(page)
    await page.goto("/restaurant-admin/invoices?chi-nhanh=999")
    const invoice = (code: string) => page.getByRole("link", { name: code, exact: true })
    const branch = page.getByRole("combobox", { name: "Chi nhánh", exact: true })
    const date = page.getByRole("button", { name: /Chọn khoảng ngày hóa đơn/ })
    const payment = page.getByRole("group", { name: "Trạng thái thanh toán" })
    const search = page.getByRole("textbox", {
      name: "Tìm theo số hóa đơn, tên bàn hoặc nhân viên",
    })
    const area = page.getByRole("combobox", { name: "Khu vực", exact: true })
    const table = page.getByRole("combobox", { name: "Bàn", exact: true })
    await expect(branch).toContainText("Chi nhánh 1")
    await expect(invoice("HD-ISSUED")).toBeVisible()
    await expect(page.getByRole("columnheader", { name: "Nhân viên" })).toBeVisible()
    await expect(page.getByText(/nguyen thu ngân/).filter({ visible: true })).toBeVisible()
    await expect(date).toHaveAccessibleName(/27\/11\/2026/)
    await expect(invoice("HD-OLD")).toHaveCount(0)
    await expect(payment.getByRole("button", { name: /^Đã thanh toán/ })).toHaveText(/2$/)
    await expect(
      page.getByText("Đã phát hành", { exact: true }).filter({ visible: true }),
    ).toBeVisible()

    const initialRequests = listRequests.length
    await date.click()
    const calendar = page.getByRole("dialog", { name: "Khoảng ngày hóa đơn" })
    await calendar.getByRole("button", { name: "Hôm qua", exact: true }).click()
    await expect(invoice("HD-ISSUED")).toHaveCount(0)
    expect(listRequests).toHaveLength(initialRequests)
    await expect(invoice("HD-OLD")).toBeVisible()

    await date.click()
    await expect(calendar.getByRole("button", { name: "Hôm qua", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true",
    )
    await calendar.getByRole("button", { name: "30 ngày qua", exact: true }).click()
    await expect(invoice("HD-ISSUED")).toBeVisible()
    await date.click()
    await calendar.getByRole("button", { name: "Tùy chỉnh" }).click()
    await calendar.getByRole("button", { name: "26/11/2026", exact: true }).click()
    await calendar.getByRole("button", { name: "27/11/2026", exact: true }).click()
    await expect(date).toHaveAccessibleName(/26\/11\/2026 – 27\/11\/2026/)

    await search.fill("HD-ISSUED")
    await expect(invoice("HD-PAID")).toHaveCount(0)
    await page.getByRole("button", { name: "Xóa từ khóa tìm kiếm" }).click()
    await expect(page).not.toHaveURL(/[?&]q=/)
    await search.fill("nguyen thu ngân")
    await expect(invoice("HD-PAID")).toBeVisible()
    await search.press("Enter")
    await expect(invoice("HD-ISSUED")).toBeVisible()
    await expect(invoice("HD-PAID")).toHaveCount(0)
    await expect(page).toHaveURL(/q=nguyen\+thu\+ng%C3%A2n/)
    await search.fill("ngan  nguyen")
    await search.press("Enter")
    await expect(page).toHaveURL(/q=ngan\+\+nguyen/)
    await expect(invoice("HD-ISSUED")).toBeVisible()
    await expect(invoice("HD-PAID")).toHaveCount(0)
    await page.getByRole("button", { name: "Xóa từ khóa tìm kiếm" }).click()
    await expect(page).not.toHaveURL(/[?&]q=/)
    await search.fill("Bàn 1")
    await search.press("Enter")
    await expect(invoice("HD-ISSUED")).toBeVisible()
    await expect(invoice("HD-PAID")).toHaveCount(0)
    await page.getByRole("button", { name: "Xóa từ khóa tìm kiếm" }).click()
    await expect(page).not.toHaveURL(/[?&]q=/)
    await payment.getByRole("button", { name: /^Đã thanh toán/ }).click()
    await expect(invoice("HD-PAID")).toBeVisible()
    await expect(invoice("HD-PENDING")).toHaveCount(0)

    await expect(table).toBeDisabled()
    await area.click()
    await expect(page.getByRole("option", { name: "Mang về", exact: true })).toHaveCount(1)
    await page.getByRole("option", { name: "Tầng 1" }).click()
    await table.click()
    await expect(page.getByRole("option", { name: "Bàn 2", exact: true })).toHaveCount(0)
    await page.getByRole("option", { name: "Bàn 1", exact: true }).click()
    await page.getByRole("combobox", { name: "HĐĐT", exact: true }).click()
    await page.getByRole("option", { name: "Đã phát hành", exact: true }).click()
    await page.getByRole("button", { name: "Khoảng tiền", exact: true }).click()
    const amount = page.getByRole("dialog", { name: "Khoảng tiền hóa đơn" })
    await amount.getByRole("textbox", { name: "Từ số tiền" }).fill("100000")
    await expect(page).toHaveURL(/min=100000/)
    await expect(amount.getByRole("textbox", { name: "Từ số tiền" })).toHaveValue("100000")
    await amount.getByRole("textbox", { name: "Đến số tiền" }).fill("90000")
    await expect(amount.getByRole("alert")).toBeVisible()
    await amount.getByRole("textbox", { name: "Đến số tiền" }).fill("150000")
    await expect(page).toHaveURL(/max=150000/)
    await page.keyboard.press("Escape")
    await expect(invoice("HD-PAID")).toHaveCount(0)
    expect(listRequests).toHaveLength(initialRequests)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    )

    await search.fill("nguyen thu ngan")
    await search.press("Enter")
    await invoice("HD-ISSUED").click()
    await expect(page).toHaveURL(/\/invoices\/lookup\/41$/)
    await page.getByRole("button", { name: "Về danh sách hóa đơn" }).click()
    await expect(date).toHaveAccessibleName(/26\/11\/2026 – 27\/11\/2026/)
    await expect(page.getByRole("button", { name: "Bỏ lọc HĐĐT: Đã phát hành" })).toBeVisible()
    await expect(search).toHaveValue("nguyen thu ngan")
    await expect(invoice("HD-PAID")).toHaveCount(0)
    await page.getByRole("button", { name: "Xóa bộ lọc", exact: true }).click()
    await expect(invoice("HD-OLD")).toBeVisible()
    await expect(invoice("HD-PENDING")).toBeVisible()
    await area.click()
    await page.getByRole("option", { name: "Mang về", exact: true }).click()
    await expect(table).toBeDisabled()
    await expect(invoice("HD-TAKEAWAY-45")).toBeVisible()
    await expect(invoice("HD-TAKEAWAY-46")).toBeVisible()
    await expect(invoice("HD-PENDING")).toHaveCount(0)
    expect(listRequests.some((path) => path.endsWith("/branch/3"))).toBe(true)
  })
}

test("combines authorized branches, sorts, shows filtered KPIs and exports the results", async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      "pho-viet-auth",
      JSON.stringify({
        version: 1,
        state: { role: "RESTAURANT_ADMIN", branchId: 2, account: { id: 1, restaurantId: 1 } },
      }),
    )
  })
  await page.route("**/ws/**", (route) => route.abort())
  await page.route("**/api/v1/**", (route) => {
    const path = new URL(route.request().url()).pathname
    const data = path.endsWith("/branches/restaurant/1")
      ? branches
      : path.endsWith("/invoices/branch/2")
        ? invoices
        : path.endsWith("/invoices/branch/3")
          ? [{ ...invoices[0], id: 65, invoiceNumber: "HD-BRANCH-3" }]
          : []
    return route.fulfill({ json: { data } })
  })
  await mockSessionRefresh(page)
  await page.goto("/restaurant-admin/invoices?date=all")
  await page.getByRole("combobox", { name: "Chi nhánh", exact: true }).click()
  await page.getByRole("option", { name: "Tất cả chi nhánh", exact: true }).click()
  const summary = page.getByRole("region", { name: "Tóm tắt hóa đơn" })
  await expect(summary.getByText("440.000đ", { exact: true })).toBeVisible()
  await expect(summary.getByText("146.667đ", { exact: true })).toBeVisible()
  const table = page.getByRole("table", { name: "Hóa đơn" })
  await expect(table.getByRole("columnheader", { name: "Chi nhánh" })).toBeVisible()
  await expect(table.getByRole("rowgroup").nth(1)).toContainText("Thứ Sáu, 27/11/2026 · 6 hóa đơn")
  await page.getByRole("combobox", { name: "Sắp xếp" }).click()
  await page.getByRole("option", { name: "Cũ nhất trước" }).click()
  await expect(table.getByRole("rowgroup").nth(1)).toContainText("Thứ Năm, 26/11/2026 · 1 hóa đơn")
  const downloadPromise = page.waitForEvent("download")
  await page.getByRole("button", { name: "Xuất báo cáo" }).click()
  const download = await downloadPromise
  expect(download.suggestedFilename()).toMatch(/^hoa-don-.*\.xlsx$/)
  const workbook = unzipSync(await readFile(await download.path()))
  const sheet = strFromU8(workbook["xl/worksheets/sheet1.xml"])
  const strings = strFromU8(workbook["xl/sharedStrings.xml"])
  expect(strings).toContain("<t>Chi nhánh</t>")
  expect(strings).toContain("<t>HD-BRANCH-3</t>")
  expect(strings).toContain("<t>Chi nhánh 2</t>")
  const dateColumn = sheet.match(/<col min="4" max="4" width="([\d.]+)"/)
  expect(Number(dateColumn?.[1])).toBeGreaterThanOrEqual(24)
  await summary.getByRole("button", { name: /3 chờ thanh toán/ }).click()
  await expect(page).toHaveURL(/status=PENDING/)
  await expect(table.getByRole("link", { name: "HD-ISSUED", exact: true })).toHaveCount(0)
  await expect(summary.getByText("0đ", { exact: true })).toBeVisible()
  await page.reload()
  await expect(page.getByRole("combobox", { name: "Sắp xếp" })).toContainText("Cũ nhất trước")
  await expect(table.getByRole("link", { name: "HD-PENDING", exact: true })).toBeVisible()
})

test("keeps the cashier on the assigned branch and retries a failed list", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      "pho-viet-auth",
      JSON.stringify({
        version: 1,
        state: {
          role: "CASHIER",
          branchId: 2,
          assignmentId: 7,
          account: { id: 1, restaurantId: 1 },
        },
      }),
    )
  })
  let fail = true
  const requested: string[] = []
  await page.route("**/ws/**", (route) => route.abort())
  await page.route("**/api/v1/**", (route) => {
    const path = new URL(route.request().url()).pathname
    if (path.includes("/invoices/branch/")) {
      requested.push(path)
      return fail
        ? route.fulfill({ status: 503, json: {} })
        : route.fulfill({ json: { data: invoices } })
    }
    return route.fulfill({ json: { data: path.endsWith("/branches/2") ? branches[0] : [] } })
  })
  await mockSessionRefresh(page)
  await page.goto("/cashier/invoices?chi-nhanh=all&date=all")
  const branch = page.getByRole("combobox", { name: "Chi nhánh", exact: true })
  await expect(branch).toBeDisabled()
  await expect(branch).toContainText("Chi nhánh 1")
  const error = page.getByRole("alert").filter({ hasText: "Không thể tải danh sách hóa đơn." })
  await expect(error).toContainText("Không thể tải danh sách hóa đơn.", { timeout: 15_000 })
  fail = false
  await error.getByRole("button", { name: "Thử lại" }).click()
  const table = page.getByRole("table", { name: "Hóa đơn" })
  await expect(table).toBeVisible()
  await expect(table.getByRole("columnheader", { name: "Chi nhánh" })).toHaveCount(0)
  expect(requested.every((path) => path.endsWith("/branch/2"))).toBe(true)
})
