import { test, expect, type APIRequestContext, type Page, type Response } from "@playwright/test"

interface Session {
  id: number
  tableId: number
  status: string
}
interface Dish {
  dishId: number
  dishName: string
  effectivePrice: number
  stockStatus?: string
  soldByWeight?: boolean
}
interface Detail {
  id: number
  dishId: number
  quantity: number
  servedQuantity?: number
  status: string
  price: number
}
interface Invoice {
  id: number
  invoiceNumber: string
  grandTotal: number
  totalPaid: number
  remainingAmount: number
  status: string
}
interface Payment {
  id: number
  method: string
  amount: number
}

function required(name: string) {
  const value = process.env[name]?.trim()
  if (!value) throw new Error(`Thiếu biến môi trường ${name}. Xem hướng dẫn E2E.`)
  return value
}

async function readResponse<T>(response: Response): Promise<T> {
  expect(
    response.ok(),
    `${response.request().method()} ${new URL(response.url()).pathname}: HTTP ${response.status()}`,
  ).toBeTruthy()
  return (await response.json()).data as T
}

async function get<T>(api: APIRequestContext, path: string, token?: string): Promise<T> {
  const response = await api.get(path, {
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
  })
  expect(response.ok(), `GET ${path}: HTTP ${response.status()}`).toBeTruthy()
  const json = await response.json()
  return (Object.hasOwn(json, "data") ? json.data : json) as T
}

function responseFor(page: Page, path: string, method: string) {
  return page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === `/api/v1${path}` &&
      response.request().method() === method,
  )
}

// Observe genuine STOMP frames from the backend. SockJS may deliver several frames in one message.
function observeSocket(page: Page) {
  const subscriptions = new Set<string>()
  const events: { destination: string; payload: string; at: number }[] = []
  page.on("websocket", (socket) => {
    if (!new URL(socket.url()).pathname.includes("/ws/")) return
    socket.on("framesent", ({ payload }) => {
      const frame = payload.toString().replaceAll("\\n", "\n")
      if (frame.includes("SUBSCRIBE")) {
        for (const match of frame.matchAll(/destination:([^\r\n"\\]+)/g))
          subscriptions.add(match[1])
      }
    })
    socket.on("framereceived", ({ payload }) => {
      const raw = payload.toString()
      let frames = [raw]
      if (raw.startsWith("a[")) {
        try {
          frames = JSON.parse(raw.slice(1)) as string[]
        } catch {
          return
        }
      }
      for (const frame of frames) {
        if (!frame.startsWith("MESSAGE")) continue
        const destination = frame.match(/^destination:(.+)$/m)?.[1]?.trim()
        if (destination) events.push({ destination, payload: frame, at: Date.now() })
      }
    })
  })
  return { subscriptions, events }
}

test("Real E2E: QR admission, kitchen, WebSocket and cash invoice", async ({
  browser,
  playwright,
}, testInfo) => {
  const staffUrl = process.env.E2E_STAFF_URL || "http://localhost:5173"
  const guestUrl = process.env.E2E_GUEST_URL || staffUrl
  const apiUrl = process.env.E2E_API_URL || `${staffUrl.replace(/\/$/, "")}/api/v1/`
  expect(required("E2E_ALLOW_WRITES")).toBe("yes")
  const branchId = Number(required("E2E_BRANCH_ID"))
  const qr = required("E2E_TABLE_QR")
  const restaurantCode = required("E2E_RESTAURANT_CODE")
  const username = required("E2E_USERNAME")
  const password = required("E2E_PASSWORD")
  expect(Number(qr.match(/^(?:QR[-_\s]*)?B(\d+)(?=[-_\s]|$)/i)?.[1])).toBe(branchId)

  const api = await playwright.request.newContext({ baseURL: apiUrl.replace(/\/?$/, "/") })
  const staffContext = await browser.newContext({
    baseURL: staffUrl,
    viewport: { width: 1440, height: 900 },
  })
  const guestContext = await browser.newContext({
    baseURL: guestUrl,
    viewport: { width: 390, height: 844 },
  })
  const staff = await staffContext.newPage()
  const guest = await guestContext.newPage()
  const staffSocket = observeSocket(staff)
  const guestSocket = observeSocket(guest)
  const metrics: Record<string, unknown> = { environment: staffUrl, branchId, qr, steps: [] }
  const steps = metrics.steps as { name: string; durationMs: number }[]
  async function step(name: string, run: () => Promise<void>) {
    const start = Date.now()
    await test.step(name, run)
    steps.push({ name, durationMs: Date.now() - start })
  }
  let token = ""
  let table!: {
    tableId: number
    tableName: string
    locationRequired: boolean
    joinRequired: boolean
  }
  let dish!: Dish
  let sessionId = 0
  let orderId = 0
  let detailId = 0
  const guestPath = `/table/${encodeURIComponent(qr)}`

  // Suppress native browser print dialogs only. Network and WebSocket traffic stay genuine.
  await staffContext.addInitScript(() => {
    window.print = () => {}
  })
  try {
    await step("Login and preflight with real APIs", async () => {
      await staff.goto("/login")
      await staff.getByLabel("Mã nhà hàng").fill(restaurantCode)
      await staff.getByLabel("Tên đăng nhập").fill(username)
      await staff.getByLabel("Mật khẩu", { exact: true }).fill(password)
      const login = responseFor(staff, "/auth/login", "POST")
      await staff.getByRole("button", { name: "Đăng nhập", exact: true }).click()
      token = (await readResponse<{ accessToken: string }>(await login)).accessToken
      expect(token.length > 0).toBe(true)
      const choice = staff.getByRole("heading", { name: "Chọn vai trò đăng nhập" })
      await expect
        .poll(
          async () =>
            (await choice.isVisible()) || !new URL(staff.url()).pathname.endsWith("/login"),
        )
        .toBe(true)
      if (await choice.isVisible()) {
        const role = staff.getByRole("button", { name: /^Quản lý chi nhánh/ })
        const branchName = process.env.E2E_BRANCH_NAME
        await (branchName ? role.filter({ hasText: branchName }) : role).click()
      }
      await expect(staff).toHaveURL(/\/branch-manager(?:\/|$)/)
      const selection = await staff.evaluate(
        () => JSON.parse(localStorage.getItem("pho-viet-auth") || "{}").state?.branchId,
      )
      expect(selection).toBe(branchId)
      table = await get(api, `guest/table?branchId=${branchId}&qrCode=${encodeURIComponent(qr)}`)
      expect(table.joinRequired, "Bàn test phải trống").toBe(false)
      expect(table.locationRequired, "Chi nhánh test cần tắt kiểm tra GPS").toBe(false)
      const printers = await get<
        { config: { enabled: boolean; autoCash: boolean; autoKitchen: boolean } }[]
      >(api, `print-management/${branchId}/printers`, token)
      expect(
        printers.some(({ config }) => config.enabled && (config.autoCash || config.autoKitchen)),
        "Chi nhánh test không được bật máy in tự động",
      ).toBe(false)
      const menu = await get<Dish[]>(api, `branches/${branchId}/menu`, token)
      const candidates = menu.filter(
        (item) =>
          item.effectivePrice > 0 &&
          !item.soldByWeight &&
          item.stockStatus === "AVAILABLE" &&
          (!process.env.E2E_DISH_ID || item.dishId === Number(process.env.E2E_DISH_ID)),
      )
      for (const item of candidates) {
        const groups = await get<unknown[]>(api, `dish-option-groups/dish/${item.dishId}`, token)
        if (!groups.length) {
          dish = item
          break
        }
      }
      expect(
        Boolean(dish),
        "Cần một món đang bán, có giá dương, không bán theo cân và không có tùy chọn",
      ).toBe(true)
      metrics.dish = dish.dishName
    })

    await step("Guest scans QR and staff opens the same table", async () => {
      await staff.goto("/branch-manager/table-map")
      await guest.goto(guestPath)
      await guest.getByLabel("Số lượng khách").fill("2")
      const admission = responseFor(guest, "/guest/access", "POST")
      await guest.getByRole("button", { name: "Gửi yêu cầu mở bàn" }).click()
      const result = await readResponse<{ session: Session }>(await admission)
      sessionId = result.session.id
      metrics.sessionId = sessionId
      expect(result.session.status).toBe("WAITING_FOR_OPEN")
      expect(result.session.tableId).toBe(table.tableId)
      await staff
        .getByRole("button", { name: new RegExp(`${escapeRegex(table.tableName)}.*Chờ mở bàn`) })
        .click()
      await staff
        .getByRole("dialog", { name: /Xác nhận mở bàn/ })
        .locator('button[type="submit"]')
        .click()
      await expect(guest).toHaveURL(/\/menu$/)
      expect((await get<Session>(api, `table-sessions/${sessionId}`, token)).status).toBe("SERVING")
    })

    await step(
      "Order two portions and receive a real WebSocket notification in the kitchen",
      async () => {
        await staff.goto("/branch-manager/kitchen")
        await expect(staff.getByRole("textbox", { name: "Tìm bàn hoặc món" })).toBeVisible()
        const branchTopic = `/topic/branch/${branchId}/session-updated`
        await expect.poll(() => staffSocket.subscriptions.has(branchTopic)).toBe(true)
        await guest.goto(`${guestPath}/dish/${dish.dishId}`)
        await guest.getByRole("button", { name: "Tăng số lượng" }).click()
        await guest.getByRole("button", { name: /Thêm vào giỏ/ }).click()
        await guest.goto(`${guestPath}/cart`)
        await guest.getByRole("button", { name: "Gửi món", exact: true }).click()
        const orderResponse = responseFor(guest, "/orders", "POST")
        const eventOffset = staffSocket.events.length
        const started = Date.now()
        await guest
          .getByRole("dialog", { name: "Gửi món xuống bếp?" })
          .getByRole("button", { name: "Gửi món", exact: true })
          .click()
        const order = await readResponse<{ id: number; tableSessionId: number; items: Detail[] }>(
          await orderResponse,
        )
        orderId = order.id
        metrics.orderId = orderId
        expect(order.tableSessionId).toBe(sessionId)
        expect(order.items).toHaveLength(1)
        expect(order.items[0]).toMatchObject({
          dishId: dish.dishId,
          quantity: 2,
          status: "PENDING",
        })
        detailId = order.items[0].id
        const newOrderTopic = `/topic/branch/${branchId}/new-order`
        await expect
          .poll(() =>
            staffSocket.events
              .slice(eventOffset)
              .some(
                (event) =>
                  event.destination === newOrderTopic &&
                  new RegExp(`"orderId"\\s*:\\s*${orderId}(?=[,}])`).test(event.payload),
              ),
          )
          .toBe(true)
        await expect(
          staff
            .getByRole("article", { name: table.tableName, exact: true })
            .getByText(dish.dishName, { exact: true }),
        ).toBeVisible()
        metrics.orderToKitchenMs = Date.now() - started
        await guest.getByRole("button", { name: "Xem món đã gọi" }).click()
        await expect(guest.getByText("Chờ xác nhận", { exact: true })).toBeVisible()
        expect(await get<Detail[]>(api, `order-details/session/${sessionId}`, token)).toEqual([
          expect.objectContaining({ id: detailId, quantity: 2, status: "PENDING" }),
        ])
      },
    )

    await step("Kitchen confirms and guest receives the actual status event", async () => {
      const topic = `/topic/session/${sessionId}/item-status`
      await expect.poll(() => guestSocket.subscriptions.has(topic)).toBe(true)
      const ticket = staff.getByRole("article", { name: table.tableName, exact: true })
      await ticket.getByRole("button", { name: "Xác nhận món", exact: true }).click()
      const started = Date.now()
      const offset = guestSocket.events.length
      await staff
        .getByRole("dialog")
        .getByRole("button", { name: /Xác nhận & In/ })
        .click()
      await expect
        .poll(() =>
          guestSocket.events
            .slice(offset)
            .some(
              (event) =>
                event.destination === topic &&
                event.payload.includes('"PREPARING"') &&
                new RegExp(`"orderDetailId"\\s*:\\s*${detailId}(?=[,}])`).test(event.payload),
            ),
        )
        .toBe(true)
      await expect(guest.getByText("Đang chế biến", { exact: true }).first()).toBeVisible()
      metrics.confirmToGuestMs = Date.now() - started
      expect((await get<Detail>(api, `order-details/${detailId}`, token)).status).toBe("PREPARING")
    })

    await step("Serve both portions and verify the saved order detail", async () => {
      const ticket = staff.getByRole("article", { name: table.tableName, exact: true })
      await ticket.getByRole("button", { name: "Đã phục vụ", exact: true }).click()
      const dialog = staff.getByRole("dialog", { name: /Đã phục vụ/ })
      await dialog.getByRole("checkbox", { name: "Chọn tất cả" }).check()
      await dialog.getByRole("button", { name: "Xác nhận 2 phần" }).click()
      await expect(guest.getByText("Đã phục vụ", { exact: true }).first()).toBeVisible()
      const detail = await get<Detail>(api, `order-details/${detailId}`, token)
      expect(detail).toMatchObject({ quantity: 2, servedQuantity: 2, status: "SERVED" })
      metrics.servedPortions = detail.servedQuantity
      metrics.orderLineAmount = detail.price
    })

    await step("Guest requests the bill and cashier records full cash payment", async () => {
      await guest.getByRole("button", { name: "Yêu cầu tính tiền", exact: true }).click()
      await guest
        .getByRole("dialog", { name: "Xác nhận yêu cầu tính tiền" })
        .getByRole("button", { name: "Xác nhận", exact: true })
        .click()
      await expect
        .poll(async () => (await get<Session>(api, `table-sessions/${sessionId}`, token)).status)
        .toBe("WAITING_FOR_PAY")
      const bill = await get<{ grandTotal: number }>(
        api,
        `table-sessions/${sessionId}/bill-preview`,
        token,
      )
      expect(bill.grandTotal).toBeGreaterThan(0)
      await staff.goto(`/branch-manager/checkout/${sessionId}`)
      const payment = staff.getByRole("region", { name: "Thanh toán" })
      await payment.getByRole("button", { name: "Khách đưa đủ", exact: true }).click()
      await payment.getByRole("button", { name: "Thu tiền & phát hành hóa đơn" }).click()
      await expect(staff).toHaveURL(/\/invoices\/\d+$/)
      await expect
        .poll(
          async () => (await get<Invoice>(api, `invoices/session/${sessionId}`, token)).status,
          { timeout: 30_000 },
        )
        .toBe("ISSUED")
      const invoice = await get<Invoice>(api, `invoices/session/${sessionId}`, token)
      expect(invoice.grandTotal).toBe(bill.grandTotal)
      expect(invoice.totalPaid).toBe(invoice.grandTotal)
      expect(invoice.remainingAmount).toBe(0)
      const payments = await get<Payment[]>(api, `payments/invoice/${invoice.id}`, token)
      expect(payments).toHaveLength(1)
      expect(payments[0]).toMatchObject({ method: "CASH", amount: invoice.grandTotal })
      expect((await get<Session>(api, `table-sessions/${sessionId}`, token)).status).toBe("CLOSED")
      Object.assign(metrics, {
        invoiceId: invoice.id,
        invoiceNumber: invoice.invoiceNumber,
        grandTotal: invoice.grandTotal,
        totalPaid: invoice.totalPaid,
        remainingAmount: invoice.remainingAmount,
        paymentCount: payments.length,
      })
    })
    metrics.passed = true
  } finally {
    await testInfo.attach("real-e2e-metrics", {
      body: JSON.stringify(metrics, null, 2),
      contentType: "application/json",
    })
    console.log("E2E metrics:", JSON.stringify(metrics))
    await guestContext.close()
    await staffContext.close()
    await api.dispose()
  }
})

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}
