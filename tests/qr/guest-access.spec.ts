import { test, expect, type Page } from "@playwright/test"

const table = {
  tableId: 1,
  branchId: 1,
  tableName: "Bàn test",
  branchName: "Chi nhánh test",
  restaurantName: "Nhà hàng test",
  locationRequired: true,
  joinRequired: false,
}
const session = {
  id: 10,
  tableId: 1,
  branchId: 1,
  tableName: "Bàn test",
  status: "WAITING_FOR_OPEN",
  guestCount: 2,
}
const TOKEN = "server-issued-guest-capability"

test("guest support buttons send authorized calls and report the API result", async ({ page }) => {
  const qrCode = "QR-B1-T1"
  const activeSession = { ...session, status: "SERVING" }
  await page.route("https://fonts.googleapis.com/**", (route) => route.abort())
  await page.route("**/ws/**", (route) => route.abort())
  await page.addInitScript(
    ({ token, session, qrCode }) => {
      sessionStorage.setItem(
        "restaurant-guest-credential-v1",
        JSON.stringify({ sessionId: session.id, token }),
      )
      localStorage.setItem(
        "pho-viet-customer-session",
        JSON.stringify({ state: { qrCode, tableSession: session }, version: 2 }),
      )
    },
    { token: TOKEN, session: activeSession, qrCode },
  )

  let requests = 0
  let responseStatus = 200
  let allowResponse = Promise.resolve()
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request()
    const path = new URL(request.url()).pathname
    if (path.endsWith("/call-staff")) {
      requests += 1
      expect(path).toBe("/api/v1/table-sessions/10/call-staff")
      expect(request.method()).toBe("POST")
      expect(request.headers()["x-guest-token"]).toBe(TOKEN)
      await allowResponse
      return route.fulfill({ status: responseStatus, json: { data: null } })
    }

    if (path.endsWith("/guest/table")) {
      const { searchParams } = new URL(request.url())
      const otherBranch = searchParams.get("qrCode") === "QR-B5-T2"
      const branchId = otherBranch ? 5 : table.branchId
      expect(searchParams.get("branchId")).toBe(String(branchId))
      const data = otherBranch ? { ...table, branchId, branchName: "Chi nhánh khác" } : table
      return route.fulfill({ json: { data } })
    }

    const data = path.includes("/tables/branch/1/qr/")
      ? { id: table.tableId, name: table.tableName, branchName: table.branchName }
      : path.endsWith("/table-sessions/table/1/open") || path.endsWith("/table-sessions/10")
        ? activeSession
        : path.includes("/order-details/")
          ? []
          : null
    await route.fulfill({ json: { data } })
  })

  for (const [path, label, status] of [
    ["invoice", "Hoặc gọi nhân viên thu tiền mặt", 200],
    ["payment-failed", "Gọi nhân viên hỗ trợ", 403],
    ["rejected", "Gọi nhân viên hỗ trợ", 200],
  ] as const) {
    responseStatus = status
    let finish!: () => void
    allowResponse = new Promise((resolve) => {
      finish = resolve
    })
    try {
      await page.goto(`/table/${qrCode}/${path}`)
      if (path !== "payment-failed") {
        await expect(
          page.getByText("Nhà hàng test · Chi nhánh test", { exact: true }),
        ).toBeVisible()
      }
      await page.getByRole("button", { name: label, exact: true }).click()
      await expect(page.getByRole("button", { name: "Đang gửi yêu cầu..." })).toBeDisabled()
      await expect(page.getByText("Đã gửi yêu cầu gọi nhân viên", { exact: true })).toHaveCount(0)
    } finally {
      finish()
    }
    const result = status === 200 ? "Đã gửi yêu cầu gọi nhân viên" : "Chưa gọi được nhân viên"
    await expect(page.getByText(result, { exact: true })).toBeVisible()
  }

  await page.goto("/table/QR-B5-T2/rejected")
  await expect(page.getByText("Nhà hàng test · Chi nhánh khác", { exact: true })).toBeVisible()
  await expect(page.getByText("Vui lòng liên hệ nhân viên", { exact: false })).toBeVisible()
  await expect(page.getByRole("button", { name: "Gọi nhân viên hỗ trợ" })).toHaveCount(0)
  expect(requests).toBe(3)
})

test("guests can cancel a pending dish and see when the kitchen has already accepted it", async ({
  page,
}) => {
  const qrCode = "QR-B1-T1"
  const activeSession = { ...session, status: "SERVING" }
  const items = [
    { id: 51, orderId: 5, dishName: "Gỏi cuốn", quantity: 1, price: 49000, status: "PENDING" },
    { id: 52, orderId: 5, dishName: "Cơm gà", quantity: 1, price: 60000, status: "PENDING" },
  ]
  await page.addInitScript(
    ({ token, session, qrCode }) => {
      sessionStorage.setItem(
        "restaurant-guest-credential-v1",
        JSON.stringify({ sessionId: session.id, token }),
      )
      localStorage.setItem(
        "pho-viet-customer-session",
        JSON.stringify({ state: { qrCode, tableSession: session }, version: 2 }),
      )
    },
    { token: TOKEN, session: activeSession, qrCode },
  )
  await page.route("**/ws/**", (route) => route.abort())
  await page.route("**/api/v1/**", (route) => {
    const request = route.request()
    const path = new URL(request.url()).pathname
    if (path.endsWith("/cancel")) {
      expect(request.method()).toBe("POST")
      expect(request.headers()["x-guest-token"]).toBe(TOKEN)
      if (path.endsWith("/51/cancel")) {
        items[0].status = "CANCELLED"
        return route.fulfill({ json: { data: { ...items[0], isBillable: false } } })
      }
      expect(path).toMatch(/\/52\/cancel$/)
      items[1].status = "PREPARING"
      return route.fulfill({ status: 409, json: { message: "Món đã được bếp xác nhận." } })
    }
    const data: Record<string, unknown> = {
      "/api/v1/order-details/session/10": items.map((item) => ({
        ...item,
        isBillable: item.status !== "CANCELLED",
      })),
      "/api/v1/tables/branch/1/qr/QR-B1-T1": { id: table.tableId, name: table.tableName },
      "/api/v1/table-sessions/10": activeSession,
      "/api/v1/table-sessions/table/1/open": activeSession,
      "/api/v1/guest/table": table,
    }
    return route.fulfill({ json: { data: data[path] ?? [] } })
  })

  await page.goto(`/table/${qrCode}/ordered-items`)
  const subtotal = page.getByText("Tạm tính", { exact: true }).locator("..")
  await expect(subtotal).toContainText("109.000đ")
  await page.getByRole("button", { name: "Hủy món", exact: true }).first().click()
  await expect(page.getByText("Đã hủy món", { exact: true })).toBeVisible()
  await expect(subtotal).toContainText("60.000đ")

  await page.getByRole("button", { name: "Hủy món", exact: true }).click()
  await expect(page.getByText("Món đã được bếp xác nhận.", { exact: true })).toBeVisible()
  await expect(page.getByRole("button", { name: "Hủy món", exact: true })).toHaveCount(0)
  await expect(subtotal).toContainText("60.000đ")
})

test("the customer domain guides guests without a QR code and opens a scanned table", async ({
  page,
  baseURL,
}) => {
  const customerOrigin = "https://order.pos.test"
  await page.setViewportSize({ width: 360, height: 800 })
  await page.addInitScript(() => {
    localStorage.setItem(
      "pho-viet-auth",
      JSON.stringify({ state: { account: { id: 1 } }, version: 1 }),
    )
  })
  await page.route(`${customerOrigin}/**`, async (route) => {
    const { pathname, search, searchParams } = new URL(route.request().url())
    if (pathname.startsWith("/api/v1/")) {
      expect(pathname).toBe("/api/v1/guest/table")
      expect(searchParams.get("qrCode")).toBe("QR-B1-T1")
      return route.fulfill({ json: { data: table } })
    }
    const response = await page.request.get(new URL(pathname + search, baseURL).href)
    await route.fulfill({ response })
  })

  for (const path of ["/", "/table", "/table/", "/ban/"]) {
    await page.goto(customerOrigin + path)
    await expect(page.getByRole("heading", { name: "Quét mã QR tại bàn để gọi món" })).toBeVisible()
    await expect(page.getByText("Mở camera điện thoại")).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360)
  }

  await page.goto(`${customerOrigin}/table/QR-B1-T1`)
  await expect(page.getByRole("heading", { name: table.restaurantName })).toBeVisible()
  await expect(page.getByText(table.tableName, { exact: true })).toBeVisible()
})

test("confirms the QR total and displays the recorded payment time after settlement", async ({
  page,
}) => {
  let invoicePaid = false
  let includePaymentTimes = true
  await page.addInitScript(
    ({ token, session }) => {
      sessionStorage.setItem(
        "restaurant-guest-credential-v1",
        JSON.stringify({ sessionId: session.id, token }),
      )
    },
    { token: TOKEN, session },
  )
  await page.route("**/api/v1/**", (route) => {
    const path = new URL(route.request().url()).pathname
    const headers = {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Headers": "*",
      "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
    }
    if (route.request().method() === "OPTIONS" || path.endsWith("/qr-opened"))
      return route.fulfill({ status: 204, headers })
    // The detail endpoint can detect settlement before the session query refreshes.
    const settled =
      invoicePaid && (path.endsWith("/invoices/45") || page.url().endsWith("/payment-success"))
    let data: unknown = {
      id: 45,
      tableSessionId: 10,
      invoiceNumber: "HD-45",
      grandTotal: 22680,
      status: settled ? "PAID" : "PENDING",
      payments:
        settled && includePaymentTimes
          ? [{ paidAt: "2025-03-08T19:42:12.123" }, { paidAt: "2025-03-08T19:30:00" }]
          : [],
    }
    if (path.endsWith("/tables/branch/1/qr/QR-B1-T1")) data = { id: 1, name: "Bàn test" }
    if (path.endsWith("/table-sessions/table/1/open"))
      data = { ...session, status: "WAITING_FOR_PAY" }
    if (path.endsWith("/qr-code"))
      data = {
        invoiceId: 45,
        remainingAmount: 22680,
        grandTotal: 22680,
        totalPaid: 0,
        bankName: "MB",
        accountNo: "123456789",
        accountName: "Chi nhánh",
        transferContent: "PV45X",
        automaticVerification: true,
        qrImageUrl:
          "data:image/svg+xml,%3Csvg%20xmlns='http://www.w3.org/2000/svg'%20width='1'%20height='1'/%3E",
      }
    return route.fulfill({ headers, json: { data } })
  })
  const reported = page.waitForRequest(
    (request) =>
      request.method() === "POST" && request.url().endsWith("/invoices/session/10/qr-opened"),
  )
  await page.goto("/table/QR-B1-T1/payment-qr")
  const request = await reported
  expect(request.headers()["x-guest-token"]).toBe(TOKEN)
  expect(request.postDataJSON()).toEqual({ expectedTotal: 22680 })
  await expect(page.getByRole("img", { name: "VietQR Thanh toán" })).toBeVisible()

  invoicePaid = true
  await expect(page).toHaveURL(/payment-success$/)
  const completedAt = page.getByText("Đã hoàn tất · 08/03/2025 19:42", { exact: true })
  await expect(completedAt).toBeVisible()
  await page.reload()
  await expect(completedAt).toBeVisible()

  includePaymentTimes = false
  await page.reload()
  await expect(page.getByText("Đã hoàn tất", { exact: true })).toBeVisible()

  await page.getByRole("button", { name: "Hoàn tất", exact: true }).click()
  await expect(page).toHaveURL("/table")
  const guide = page.getByRole("heading", { name: "Quét mã QR tại bàn để gọi món" })
  await expect(guide).toBeVisible()
  expect(
    await page.evaluate(() => sessionStorage.getItem("restaurant-guest-credential-v1")),
  ).toBeNull()
  await page.reload()
  await expect(guide).toBeVisible()
})

async function mockApi(page: Page, info = table, activeSession = session) {
  await page.route("**/api/v1/**", async (route) => {
    const url = new URL(route.request().url())
    if (route.request().method() === "OPTIONS") {
      await route.fulfill({
        status: 204,
        headers: {
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Headers": "*",
          "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
        },
      })
      return
    }
    let data: unknown = []
    if (url.pathname.endsWith("/guest/table")) data = info
    else if (url.pathname.includes(`/tables/branch/${info.branchId}/qr/`))
      data = { id: info.tableId }
    else if (url.pathname.endsWith("/guest/access")) data = { token: TOKEN, session: activeSession }
    else if (/\/table-sessions\/(10|table\/1\/open)$/.test(url.pathname)) data = activeSession
    await route.fulfill({
      json: { status: 200, message: "OK", data },
      headers: { "Access-Control-Allow-Origin": "*" },
    })
  })
}

test("a printed QR link still opens a guest session and polling uses only the server token", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["geolocation"])
  await context.setGeolocation({ latitude: 10, longitude: 106, accuracy: 10 })
  await page.addInitScript(() =>
    localStorage.setItem(
      "pho-viet-auth-tokens",
      JSON.stringify({ accessToken: "staff-token-must-not-leak", refreshToken: "staff-refresh" }),
    ),
  )
  await mockApi(page)
  await page.goto("/ban/QR-B1-T1?source=printed#table")
  await expect(page).toHaveURL("/table/QR-B1-T1?source=printed#table")
  const admission = page.waitForRequest((r) => r.url().endsWith("/guest/access"))
  await page.getByRole("button", { name: "Gửi yêu cầu mở bàn" }).click()
  const request = await admission
  expect(request.postDataJSON().location.latitude).toBe(10)
  expect(request.headers().authorization).toBeUndefined()
  await expect(page).toHaveURL(/waiting-for-table/)
  await expect(page.getByText("Nhà hàng test · Chi nhánh test", { exact: true })).toBeVisible()
  await expect
    .poll(() =>
      page.evaluate(
        () => JSON.parse(sessionStorage.getItem("restaurant-guest-credential-v1") ?? "null")?.token,
      ),
    )
    .toBe(TOKEN)
  const polling = await page.waitForRequest((r) => /table-sessions\/10$/.test(r.url()))
  expect(polling.headers()["x-guest-token"]).toBe(TOKEN)
  await page.reload()
  await expect(page).toHaveURL(/waiting-for-table/)
})

test("permission denied gives staff assistance and sends no admission", async ({
  page,
  context,
}) => {
  await context.clearPermissions()
  await page.addInitScript(() => {
    navigator.geolocation.getCurrentPosition = (_success, failure) =>
      failure?.({ code: 1, message: "denied" } as GeolocationPositionError)
  })
  let admissions = 0
  page.on("request", (r) => {
    if (r.url().endsWith("/guest/access")) admissions++
  })
  await mockApi(page)
  await page.goto("/table/QR-B1-T1")
  await page.getByRole("button", { name: "Gửi yêu cầu mở bàn" }).click()
  await expect(page.getByRole("alert")).toContainText("Không lấy được vị trí")
  expect(admissions).toBe(0)
})

test("location failure can use an optional staff assistance code", async ({ page }) => {
  await mockApi(page, { ...table, joinRequired: true })
  await page.goto("/table/QR-B1-T1")
  await expect(page.getByLabel("Mã hỗ trợ", { exact: true })).toHaveCount(0)
  await page.getByText("Không thể định vị? Nhờ nhân viên hỗ trợ", { exact: true }).click()
  await page.getByRole("checkbox").check()
  await page.getByLabel("Mã hỗ trợ", { exact: true }).fill("12345678")
  const admission = page.waitForRequest((r) => r.url().endsWith("/guest/access"))
  await page.getByRole("button", { name: "Đúng bàn, tiếp tục" }).click()
  const body = (await admission).postDataJSON()
  expect(body.joinCode).toBe("12345678")
  expect(body.location).toBeUndefined()
  await expect(page).toHaveURL(/waiting-for-table/)
})

test("a backend rejection is shown and does not save a token", async ({ page, context }) => {
  await context.grantPermissions(["geolocation"])
  await context.setGeolocation({ latitude: 11, longitude: 106 })
  await mockApi(page)
  await page.route("**/api/v1/guest/access", (route) =>
    route.fulfill({
      status: 403,
      json: { message: "Bạn đang ngoài phạm vi gọi món của chi nhánh." },
      headers: { "Access-Control-Allow-Origin": "*" },
    }),
  )
  await page.goto("/table/QR-B1-T1")
  await page.getByRole("button", { name: "Gửi yêu cầu mở bàn" }).click()
  await expect(page.getByRole("alert")).toContainText("ngoài phạm vi")
  expect(
    await page.evaluate(() => sessionStorage.getItem("restaurant-guest-credential-v1")),
  ).toBeNull()
})

test("a disabled geofence does not request device location", async ({ page }) => {
  await page.addInitScript(() => {
    navigator.geolocation.getCurrentPosition = () => {
      throw new Error("must not ask for location")
    }
  })
  await mockApi(page, { ...table, locationRequired: false })
  await page.goto("/table/QR-B1-T1")
  const admission = page.waitForRequest((r) => r.url().endsWith("/guest/access"))
  await page.getByRole("button", { name: "Gửi yêu cầu mở bàn" }).click()
  expect((await admission).postDataJSON().location).toBeUndefined()
  await expect(page).toHaveURL(/waiting-for-table/)
})

test("existing table needs only table confirmation and valid location", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["geolocation"])
  await context.setGeolocation({ latitude: 10, longitude: 106, accuracy: 10 })
  await mockApi(page, { ...table, joinRequired: true })
  await page.goto("/table/QR-B1-T1")
  await expect(page.getByRole("heading", { name: "Bạn đang ngồi tại Bàn test?" })).toBeVisible()
  await expect(page.getByLabel("Mã hỗ trợ", { exact: true })).toHaveCount(0)
  const admission = page.waitForRequest((r) => r.url().endsWith("/guest/access"))
  await page.getByRole("button", { name: "Đúng bàn, tiếp tục" }).click()
  const body = (await admission).postDataJSON()
  expect(body.joinCode).toBeUndefined()
  expect(body.location.latitude).toBe(10)
  await expect(page).toHaveURL(/waiting-for-table/)
})

test("existing table with geofence disabled joins without a code or location", async ({ page }) => {
  await page.addInitScript(() => {
    navigator.geolocation.getCurrentPosition = () => {
      throw new Error("must not request location")
    }
  })
  await mockApi(page, { ...table, joinRequired: true, locationRequired: false })
  await page.goto("/table/QR-B1-T1")
  await expect(page.getByLabel("Mã hỗ trợ", { exact: true })).toHaveCount(0)
  const admission = page.waitForRequest((r) => r.url().endsWith("/guest/access"))
  await page.getByRole("button", { name: "Đúng bàn, tiếp tục" }).click()
  const body = (await admission).postDataJSON()
  expect(body.joinCode).toBeUndefined()
  expect(body.location).toBeUndefined()
  await expect(page).toHaveURL(/waiting-for-table/)
})

test("a valid credential resumes the table without confirmation or location", async ({ page }) => {
  await page.addInitScript((token) => {
    sessionStorage.setItem(
      "restaurant-guest-credential-v1",
      JSON.stringify({ sessionId: 10, token }),
    )
    navigator.geolocation.getCurrentPosition = () => {
      throw new Error("must not request location on resume")
    }
  }, TOKEN)
  await mockApi(page, { ...table, joinRequired: true })
  let admissions = 0
  page.on("request", (r) => {
    if (r.url().endsWith("/guest/access")) admissions++
  })
  await page.goto("/table/QR-B1-T1")
  await expect(page).toHaveURL(/waiting-for-table/)
  expect(admissions).toBe(0)
})

test("a serving table shows the restaurant and branch name on its menu after reload", async ({
  page,
  context,
}) => {
  const qrCode = "QR-B5-T1"
  const guestTable = {
    ...table,
    branchId: 5,
    restaurantName: "Beo Korean",
    branchName: "VN Quận 1",
    joinRequired: true,
  }
  const menuBranches: string[] = []
  page.on("request", (request) => {
    const match = new URL(request.url()).pathname.match(/\/branches\/(\d+)\/menu$/)
    if (match) menuBranches.push(match[1])
  })
  await page.route("https://fonts.googleapis.com/**", (route) => route.abort())
  await context.grantPermissions(["geolocation"])
  await context.setGeolocation({ latitude: 10, longitude: 106, accuracy: 10 })
  await mockApi(page, guestTable, { ...session, branchId: 5, status: "SERVING" })
  await page.route(`**/tables/branch/5/qr/${qrCode}`, (route) =>
    route.fulfill({ json: { data: { id: guestTable.tableId } } }),
  )
  await page.goto(`/table/${qrCode}`)
  await page.getByRole("button", { name: "Đúng bàn, tiếp tục" }).click()
  await expect(page).toHaveURL(/menu/)
  await expect(page.getByRole("heading", { name: "Beo Korean · VN Quận 1" })).toBeVisible()

  guestTable.branchName = "VN Nguyễn Huệ"
  await page.reload()
  await expect(page.getByRole("heading", { name: "Beo Korean · VN Nguyễn Huệ" })).toBeVisible()
  expect(menuBranches).toEqual(["5", "5"])

  await page.setViewportSize({ width: 320, height: 800 })
  const search = page.getByRole("search", { name: "Tìm món trong thực đơn" })
  const input = search.getByRole("textbox", { name: "Từ khóa tìm món" })
  const clear = search.getByRole("button", { name: "Xóa từ khóa" })
  const submit = search.getByRole("button", { name: "Tìm", exact: true })
  await input.fill("cơm")
  const clearBounds = (await clear.boundingBox())!
  const submitBounds = (await submit.boundingBox())!
  expect(clearBounds.height).toBeGreaterThanOrEqual(44)
  expect(submitBounds.height).toBeGreaterThanOrEqual(44)
  expect(clearBounds.x + clearBounds.width).toBeLessThan(submitBounds.x)
  await submit.click()
  await expect(page.getByText('Kết quả tìm kiếm "cơm" (0)')).toBeVisible()

  await clear.click()
  await expect(input).toHaveValue("")
  await expect(input).toBeFocused()
  await expect(page.getByText('Kết quả tìm kiếm "cơm" (0)')).toHaveCount(0)
  await input.fill("phở")
  await input.press("Enter")
  await expect(page.getByText('Kết quả tìm kiếm "phở" (0)')).toBeVisible()
})

test("requires guest dish options from both add buttons and sends only selected options", async ({
  page,
}) => {
  const menu = "/table/QR-B1-T1/menu"
  const dish = { id: 7, name: "Phở bò tái", basePrice: 35000, categoryId: 1 }
  const groups = [
    {
      id: 1,
      dishId: dish.id,
      optionGroupId: 20,
      optionGroupName: "Tùy chọn phở",
      selectionType: "REQUIRED",
      minSelect: 2,
      maxSelect: 2,
    },
  ]
  await mockApi(page, table, { ...session, status: "SERVING" })
  await page.route("**/ws/**", (route) => route.abort())
  await page.route("**/api/v1/branches/1/menu", (route) =>
    route.fulfill({
      json: {
        data: [
          {
            dishId: dish.id,
            dishName: dish.name,
            categoryId: 1,
            categoryName: "Món chính",
            effectivePrice: 35000,
          },
        ],
      },
    }),
  )
  await page.route("**/api/v1/dishes/7", (route) => route.fulfill({ json: { data: dish } }))
  await page.route("**/api/v1/dish-option-groups/dish/7", (route) =>
    route.fulfill({ json: { data: groups } }),
  )
  await page.route("**/api/v1/option-items/group/20", (route) =>
    route.fulfill({
      json: {
        data: [
          { id: 51, name: "Thêm hành", extraPrice: 0 },
          { id: 52, name: "Thêm rau", extraPrice: 0 },
          { id: 53, name: "Thêm giá", extraPrice: 0 },
        ],
      },
    }),
  )
  const addDish = page.getByRole("button", { name: "Thêm Phở bò tái", exact: true })
  const addToCart = page.getByRole("button", { name: /Thêm vào giỏ/ })
  await page.goto(menu)
  await addDish.click()
  await expect(page).toHaveURL(/\/dish\/7$/)
  await addToCart.click()
  await expect(
    page.getByText("Bạn cần chọn ít nhất 2 tùy chọn trong Tùy chọn phở.", { exact: true }),
  ).toBeVisible()

  await page.goto(`${menu}/search`)
  await page.getByPlaceholder("Tìm món trong thực đơn...").fill("phở")
  await addDish.click()
  await expect(page).toHaveURL(/\/dish\/7$/)
  await page.getByRole("checkbox", { name: "Thêm hành" }).check()
  await addToCart.click()
  await expect(
    page.getByText("Bạn cần chọn ít nhất 2 tùy chọn trong Tùy chọn phở.", { exact: true }),
  ).toBeVisible()
  await page.getByRole("checkbox", { name: "Thêm rau" }).check()
  await expect(page.getByRole("checkbox", { name: "Thêm giá" })).toBeDisabled()
  await addToCart.click()
  await expect(page).toHaveURL(/\/menu\/search$/)

  await page.goto("/table/QR-B1-T1/cart")
  await expect(page.getByText("Thêm hành · Thêm rau", { exact: true })).toBeVisible()
  await page.route("**/api/v1/orders", (route) => route.fulfill({ json: { data: { id: 91 } } }))
  const submitted = page.waitForRequest(
    (request) => request.url().endsWith("/orders") && request.method() === "POST",
  )
  await page.getByRole("button", { name: "Gửi món", exact: true }).click()
  await page
    .getByRole("dialog", { name: "Gửi món xuống bếp?" })
    .getByRole("button", { name: "Gửi món", exact: true })
    .click()
  expect((await submitted).postDataJSON().items).toEqual([
    { dishId: 7, quantity: 1, optionItemIds: [51, 52] },
  ])
  await expect(page.getByRole("heading", { name: "Đã gửi món!" })).toBeVisible()
})

test("restores the unsent cart after reload until it expires or the table session changes", async ({
  page,
}) => {
  const start = Date.now()
  await page.clock.setFixedTime(start)
  let sessionId = session.id
  let rejectOrder = true
  const dish = {
    dishId: 7,
    dishName: "Chả giò",
    categoryId: 1,
    categoryName: "Khai vị",
    basePrice: 59000,
    effectivePrice: 59000,
    isHidden: false,
  }

  await page.route("**/api/v1/**", (route) => {
    const path = new URL(route.request().url()).pathname
    if (path.endsWith("/orders") && route.request().method() === "POST") {
      return rejectOrder
        ? route.fulfill({ status: 400, json: { message: "Không thể gửi món" } })
        : route.fulfill({ json: { data: { id: 91 } } })
    }
    let data: unknown = []
    if (path.endsWith("/tables/branch/1/qr/QR-B1-T1")) data = { id: 1 }
    if (/\/table-sessions\/(10|11|table\/1\/open)$/.test(path)) {
      data = { ...session, id: sessionId, status: "SERVING" }
    }
    if (path.endsWith("/branches/1/menu")) data = [dish]
    return route.fulfill({ json: { data } })
  })

  const menu = "/table/QR-B1-T1/menu"
  const addDish = page.getByRole("button", { name: "Thêm Chả giò" })
  const viewCart = page.getByRole("button", { name: /Xem giỏ hàng/ })
  const emptyCart = page.getByRole("heading", { name: "Giỏ hàng đang trống" })
  const doublePrice = page.getByText("118.000đ", { exact: true })
  const triplePrice = page.getByText("177.000đ", { exact: true })
  const confirmSend = page.getByRole("dialog", { name: "Gửi món xuống bếp?" })

  await page.goto(menu)
  await addDish.click()
  await addDish.click()
  await viewCart.click()
  await page.reload()
  await expect(page.getByText("Chả giò", { exact: true })).toBeVisible()
  await expect(doublePrice).toHaveCount(2)

  await page.clock.setFixedTime(start + 59 * 60 * 1000)
  await page.reload()
  await expect(doublePrice).toHaveCount(2)
  await page.getByRole("button", { name: "Tăng số lượng" }).click()

  await page.clock.setFixedTime(start + 60 * 60 * 1000)
  await page.reload()
  await expect(triplePrice).toHaveCount(2)

  await page.clock.setFixedTime(start + 119 * 60 * 1000)
  await page.reload()
  await expect(emptyCart).toBeVisible()

  await page.getByRole("button", { name: "Xem thực đơn" }).click()
  await addDish.click()
  await viewCart.click()
  sessionId++
  await page.reload()
  await expect(emptyCart).toBeVisible()

  await page.getByRole("button", { name: "Xem thực đơn" }).click()
  await addDish.click()
  await viewCart.click()
  await page.getByRole("button", { name: "Gửi món", exact: true }).click()
  await confirmSend.getByRole("button", { name: "Gửi món", exact: true }).click()
  await expect(page.getByText("Lỗi gửi order", { exact: true })).toBeVisible()
  await page.reload()
  await expect(page.getByText("Chả giò", { exact: true })).toBeVisible()

  rejectOrder = false
  await page.getByRole("button", { name: "Gửi món", exact: true }).click()
  await confirmSend.getByRole("button", { name: "Gửi món", exact: true }).click()
  await expect(page.getByRole("heading", { name: "Đã gửi món!" })).toBeVisible()
  await page.reload()
  await expect(emptyCart).toBeVisible()
})

test("opens the guest menu after a session update arrives over WebSocket", async ({ page }) => {
  await page.addInitScript(() => {
    const schedule = window.setInterval.bind(window)
    window.setInterval = (handler, delay, ...args) =>
      schedule(handler, delay === 1000 ? 60_000 : delay, ...args)
  })
  const activeSession = { ...session, restaurantId: 1 }
  await mockApi(page, { ...table, locationRequired: false }, activeSession)

  await page.route(/\/ws\/info(?:\?|$)/, (route) =>
    route.fulfill({
      headers: { "Access-Control-Allow-Origin": "*" },
      json: { websocket: true, cookie_needed: false, origins: ["*:*"], entropy: 123 },
    }),
  )
  let sentCredential: string | undefined
  let publish: (() => void) | undefined
  await page.routeWebSocket(/\/ws\/[^/]+\/[^/]+\/websocket$/, (socket) => {
    const send = (frame: string) => socket.send("a" + JSON.stringify([frame]))
    socket.onMessage((message) => {
      if (typeof message !== "string") return
      const [frame = ""] = JSON.parse(message) as string[]
      if (frame.startsWith("CONNECT")) {
        sentCredential = frame.match(/^X-Guest-Token:(.*)$/m)?.[1]
        send("CONNECTED\nversion:1.2\nheart-beat:0,0\n\n\u0000")
      }
      const destination = frame.match(/^destination:(.*)$/m)?.[1]
      const subscription = frame.match(/^id:(.*)$/m)?.[1]
      if (
        frame.startsWith("SUBSCRIBE") &&
        destination === "/topic/session/10/session-updated" &&
        subscription
      ) {
        publish = () =>
          send(
            "MESSAGE\ndestination:" +
              destination +
              "\nsubscription:" +
              subscription +
              '\nmessage-id:1\n\n{"changed":true}\u0000',
          )
      }
    })
    socket.send("o")
  })

  await page.goto("/table/QR-B1-T1")
  await page.getByRole("button", { name: "Gửi yêu cầu mở bàn" }).click()
  await expect(page).toHaveURL(/waiting-for-table/)
  await expect.poll(() => Boolean(publish)).toBe(true)
  expect(sentCredential).toBe(TOKEN)
  activeSession.status = "SERVING"
  publish!()
  await expect(page).toHaveURL(/menu/, { timeout: 1500 })
})
