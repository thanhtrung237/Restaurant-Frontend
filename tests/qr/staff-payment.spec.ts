import { expect, test } from "@playwright/test"
import { mockSessionRefresh } from "./staff-session"

import type { Page } from "@playwright/test"

const session = { id: 12, tableId: 5, branchId: 2, tableName: "Bàn 5", status: "WAITING_FOR_PAY" }
const invoice = {
  id: 45,
  tableSessionId: 12,
  branchId: 2,
  subTotalBeforeDiscount: 50000,
  grandTotal: 50000,
  status: "PENDING",
}
const roles = [
  { role: "BRANCH_MANAGER", prefix: "/branch-manager", branchId: 2, invoicePath: "invoices" },
  {
    role: "RESTAURANT_ADMIN",
    prefix: "/restaurant-admin",
    branchId: null,
    invoicePath: "invoices",
  },
  { role: "CASHIER", prefix: "/cashier", branchId: 2, invoicePath: "e-invoices" },
]

for (const { role, prefix, branchId } of roles) {
  test(role + " sees the appropriate action when every dish is excluded", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.addInitScript(
      ({ role, branchId }) => {
        localStorage.setItem(
          "pho-viet-auth",
          JSON.stringify({
            version: 1,
            state: {
              role,
              branchId,
              account: { id: 1, restaurantId: 1 },
            },
          }),
        )
      },
      { role, branchId },
    )
    await page.route("**/ws/**", (route) => route.abort())
    const cancellationBodies: unknown[] = []
    await page.route("**/api/v1/**", async (route) => {
      const request = route.request()
      const path = new URL(request.url()).pathname
      let data: unknown = []
      if (path.endsWith("/table-sessions/12")) data = session
      if (path.endsWith("/branches/2")) data = { id: 2, name: "Chi nhánh" }
      if (path.endsWith("/order-details/session/12")) {
        data = [
          { id: 10, dishName: "Cơm sườn", quantity: 4, status: "CANCELLED", isBillable: false },
        ]
      }
      if (path.endsWith("/invoices/session/12")) {
        data = { ...invoice, subTotalBeforeDiscount: 0, grandTotal: 0, totalPaid: 0 }
      }
      if (path.endsWith("/table-sessions/12/cancel")) {
        expect(request.method()).toBe("POST")
        cancellationBodies.push(request.postDataJSON())
        if (cancellationBodies.length === 1) {
          await route.fulfill({
            status: 409,
            json: { message: "Phiên đang được xử lý. Vui lòng thử lại." },
          })
          return
        }
        data = { ...session, status: "CANCELLED" }
      }
      await route.fulfill({ json: { data } })
    })

    await mockSessionRefresh(page)
    await page.goto(prefix + "/checkout/12")
    await expect(page.getByText("Phiên không có món nào tính tiền")).toBeVisible()
    const cancel = page.getByRole("button", { name: "Hủy phiên bàn" })
    if (role === "CASHIER") {
      await expect(cancel).toHaveCount(0)
      return
    }

    await cancel.click()
    const dialog = page.getByRole("dialog", { name: "Hủy phiên Bàn 5?" })
    const confirm = dialog.getByRole("button", { name: "Xác nhận hủy phiên" })
    await expect(confirm).toBeDisabled()
    await dialog.getByLabel(/Lý do hủy/).fill("  Đã bỏ hết món tính nhầm  ")
    await confirm.click()
    await expect(page.getByText("Không hủy được phiên", { exact: true })).toBeVisible()
    await expect(dialog).toBeVisible()
    await confirm.click()
    await expect(page).toHaveURL(prefix + "/table-map")
    expect(cancellationBodies).toEqual([
      { reason: "Đã bỏ hết món tính nhầm" },
      { reason: "Đã bỏ hết món tính nhầm" },
    ])
  })
}

async function checkPaymentButtons(page: Page, selected: "Tiền mặt" | "Chuyển khoản QR") {
  await page.mouse.move(0, 0)
  const group = page.getByRole("group", { name: "Phương thức thanh toán" })
  const active = group.getByRole("button", { name: selected, pressed: true })
  const inactive = group.getByRole("button", { pressed: false })
  await expect(active).toBeVisible()
  await expect(inactive).toBeVisible()
  const qrLabel = group.getByText("Chuyển khoản QR", { exact: true })
  await expect(qrLabel).toHaveCSS("white-space", "nowrap")
  expect(
    await qrLabel.evaluate((label) => {
      const bounds = label.getBoundingClientRect()
      const button = label.closest("button")!.getBoundingClientRect()
      return bounds.left >= button.left && bounds.right <= button.right
    }),
  ).toBe(true)
  const [activeBounds, inactiveBounds] = await Promise.all([
    active.boundingBox(),
    inactive.boundingBox(),
  ])
  expect(Math.abs(activeBounds!.width - inactiveBounds!.width)).toBeLessThanOrEqual(1)
  expect(activeBounds!.height).toBe(inactiveBounds!.height)
  expect(activeBounds!.height).toBeGreaterThanOrEqual(48)
  expect(activeBounds!.y).toBe(inactiveBounds!.y)
  return Promise.all(
    [active, inactive].map((button) =>
      button.evaluate((element) => getComputedStyle(element).backgroundColor),
    ),
  )
}

for (const { role, prefix, branchId, invoicePath } of roles) {
  test(role + " can switch between QR and cash and open the paid invoice", async ({ page }) => {
    const isMobileCheckout = role === "CASHIER"
    const confirmedTotal = isMobileCheckout ? 57200 : invoice.grandTotal
    let invoiceRequests = 0
    let invoiceExists = false
    let cashPayments = 0
    let verifyHigherTotal = false
    if (isMobileCheckout) await page.setViewportSize({ width: 390, height: 844 })

    await page.addInitScript(
      ({ role, branchId }) => {
        localStorage.setItem(
          "pho-viet-auth",
          JSON.stringify({
            version: 1,
            state: {
              role,
              branchId,
              account: { id: 1, restaurantId: 1, fullName: "Nhân viên test" },
            },
          }),
        )
      },
      { role, branchId },
    )

    await page.route("**/api/v1/**", async (route) => {
      const request = route.request()
      const path = new URL(request.url()).pathname
      const headers = {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Headers": "*",
        "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
      }
      if (request.method() === "OPTIONS") {
        await route.fulfill({ status: 204, headers })
        return
      }
      let data: unknown = []
      if (path.endsWith("/branches/2"))
        data = { id: 2, bankName: "VCB", bankAccountNo: "123456789" }
      if (path.endsWith("/table-sessions/12")) data = session
      if (path.endsWith("/table-sessions/12/bill-preview")) {
        data = {
          grossSubTotal: 50000,
          itemPromotionDiscount: 0,
          orderPromotionDiscount: 0,
          manualDiscount: 0,
          serviceFeeRate: 0,
          serviceFee: 0,
          vatRate: 0,
          vatOnServiceFee: true,
          vatBase: 50000,
          vatAmount: 0,
          grandTotal: 50000,
        }
      }
      if (path.endsWith("/invoices/session/12")) {
        if (!invoiceExists) {
          await route.fulfill({
            status: 404,
            headers,
            json: { message: "Chưa có hóa đơn cho phiên" },
          })
          return
        }
        data = invoice
      }
      if (path.endsWith("/invoices/45/qr-code")) {
        await route.fulfill({
          status: 409,
          headers,
          json: { message: "Chi nhánh chưa cấu hình tài khoản ngân hàng" },
        })
        return
      }
      if (path.endsWith("/invoices/45"))
        data = {
          ...invoice,
          grandTotal: verifyHigherTotal ? confirmedTotal : invoice.grandTotal,
          status: cashPayments ? "ISSUED" : "PENDING",
          invoiceNumber: "HD-45",
        }
      if (path.endsWith("/invoices") && request.method() === "POST") {
        expect(request.postDataJSON()).toMatchObject({ branchId: 2, tableSessionId: 12 })
        invoiceRequests += 1
        invoiceExists = true
        data = { ...invoice, grandTotal: verifyHigherTotal ? confirmedTotal : invoice.grandTotal }
      }
      if (path.endsWith("/payments") && request.method() === "POST") {
        expect(request.postDataJSON()).toMatchObject({
          method: "CASH",
          amount: confirmedTotal,
          amountTendered: confirmedTotal,
          invoiceId: 45,
        })
        cashPayments += 1
        data = { id: 1 }
      }
      await route.fulfill({ headers, json: { data } })
    })

    const checkout = prefix + "/checkout/12"
    await mockSessionRefresh(page)
    await page.goto(checkout)
    await expect(page.getByRole("region", { name: "Thanh toán" })).toBeVisible()
    expect(invoiceRequests).toBe(0)
    if (isMobileCheckout) {
      await page.setViewportSize({ width: 320, height: 844 })
      await checkPaymentButtons(page, "Tiền mặt")
      await page.setViewportSize({ width: 390, height: 844 })
    }
    const cashColors = await checkPaymentButtons(page, "Tiền mặt")
    await page.getByRole("button", { name: "Chuyển khoản QR" }).click()
    await expect(page).toHaveURL(checkout + "/qr-transfer")
    await expect(page.getByText("QR chưa khả dụng", { exact: true })).toBeVisible()
    const qrColors = await checkPaymentButtons(page, "Chuyển khoản QR")
    expect(cashColors[0]).not.toBe(cashColors[1])
    expect(qrColors).toEqual(cashColors)
    await expect(page.getByText("Đang chờ khách chuyển khoản")).toHaveCount(0)
    await expect(page.getByRole("button", { name: "Đối chiếu giao dịch" })).toHaveCount(0)
    await expect(page.getByRole("button", { name: "Mở cấu hình chi nhánh" })).toHaveCount(
      isMobileCheckout ? 0 : 1,
    )
    await page.getByRole("button", { name: "Chuyển sang tiền mặt" }).click()
    await expect(page).toHaveURL(checkout)

    const payment = page.getByRole("region", { name: "Thanh toán" })
    const methods = payment.getByRole("group", { name: "Phương thức thanh toán" })
    const tender = payment.getByRole("textbox", { name: "Tiền khách đưa" })
    const issue = payment.getByRole("button", { name: "Thu tiền & phát hành hóa đơn" })
    const exactCash = payment.getByRole("button", { name: "Khách đưa đủ", exact: true })
    await expect(issue).toBeDisabled()
    if (isMobileCheckout) {
      await expect(methods).toBeInViewport()
      await expect(tender).toBeInViewport()
      const tenderBounds = await tender.boundingBox()
      const issueBounds = await issue.boundingBox()
      expect(issueBounds!.y).toBeGreaterThan(tenderBounds!.y + tenderBounds!.height)
      expect(
        await issue.evaluate((element) => getComputedStyle(element.parentElement!).position),
      ).toBe("static")
    }

    const initialInvoiceRequests = invoiceRequests
    await tender.fill("42800")
    await expect(payment.getByRole("status")).toHaveText("Còn thiếu 7.200đ")
    await expect(issue).toBeDisabled()
    await tender.press("Enter")
    expect(invoiceRequests).toBe(initialInvoiceRequests)
    expect(cashPayments).toBe(0)

    await tender.fill("60000")
    await expect(payment.getByRole("status")).toHaveText("Tiền thối lại 10.000đ")
    await exactCash.click()
    await expect(tender).toHaveValue("50.000")
    await expect(issue).toBeEnabled()
    verifyHigherTotal = isMobileCheckout
    await issue.click()
    if (isMobileCheckout) {
      await expect(payment.getByRole("status")).toHaveText("Còn thiếu 7.200đ")
      await expect(issue).toBeDisabled()
      expect(cashPayments).toBe(0)
      await exactCash.click()
      await expect(tender).toHaveValue("57.200")
      await issue.click()
    }
    await expect(page).toHaveURL(prefix + "/" + invoicePath + "/45")
    expect(cashPayments).toBe(1)
    await expect(page.getByText("HD-45", { exact: true }).first()).toBeVisible()
  })
}

test("cash and QR show the same persisted discount after replacing and removing it", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const reviewing = sessionStorage.getItem("review-discount") === "true"
    localStorage.setItem(
      "pho-viet-auth",
      JSON.stringify({
        version: 1,
        state: {
          role: reviewing ? "BRANCH_MANAGER" : "CASHIER",
          branchId: 2,
          account: { id: reviewing ? 2 : 1, restaurantId: 1, fullName: "Nhân viên test" },
        },
      }),
    )
  })

  let discount = 15000
  let shared = false
  let approvalPending = false
  const savedAmounts: number[] = []
  let reviewing = false
  let proposedDiscount = 0
  let invoiceWrites = 0
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request()
    const path = new URL(request.url()).pathname
    const headers = {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Headers": "*",
      "Access-Control-Allow-Methods": "GET,POST,PUT,DELETE,OPTIONS",
    }
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers })

    if (path.endsWith("/invoices/45/share-quote")) {
      shared = true
      return route.fulfill({ status: 204, headers })
    }
    if (path.endsWith("/manual-discounts/invoice/45")) {
      proposedDiscount = request.method() === "DELETE" ? 0 : request.postDataJSON().value
      approvalPending = !reviewing
      if (reviewing) {
        discount = proposedDiscount
        savedAmounts.push(discount)
      }
    }
    if (path.endsWith("/approval/true")) {
      expect(request.postDataJSON()).toEqual({ requestId: "approval-45" })
      approvalPending = false
      discount = proposedDiscount
      savedAmounts.push(discount)
    }
    if (path.endsWith("/approval/cancel")) {
      expect(request.postDataJSON()).toEqual({ requestId: "approval-45" })
      approvalPending = false
    }
    if (request.method() === "POST" && path.endsWith("/invoices")) invoiceWrites += 1

    const total = invoice.grandTotal - discount
    let data: unknown = []
    if (path.endsWith("/table-sessions/12")) data = session
    if (path.endsWith("/branches/2")) data = { id: 2, bankName: "VCB", bankAccountNo: "123456789" }
    if (path.endsWith("/approval"))
      data = {
        requestId: "approval-45",
        requestedBy: 1,
        type: proposedDiscount ? "FIXED_AMOUNT" : undefined,
        value: proposedDiscount || undefined,
        reason: "Điều chỉnh chiết khấu",
      }
    if (
      path.endsWith("/invoices/session/12") ||
      path.endsWith("/invoice/45") ||
      /\/approval\/(true|cancel)$/.test(path)
    ) {
      data = {
        ...invoice,
        quoteShared: shared,
        discountApprovalPending: approvalPending,
        totalManualDiscount: discount,
        grandTotal: total,
        remainingAmount: total,
      }
    }
    if (path.endsWith("/invoices/45/qr-code"))
      data = {
        invoiceId: 45,
        grandTotal: total,
        remainingAmount: total,
        bankName: "VCB",
        accountNo: "123456789",
        accountName: "Chi nhánh thử",
        transferContent: "PV45X",
        qrImageUrl:
          "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7",
      }
    return route.fulfill({ headers, json: { data } })
  })

  await mockSessionRefresh(page)
  await page.goto("/cashier/checkout/12")
  const cash = page.getByRole("region", { name: "Thanh toán" })
  const discountButton = cash.getByRole("button", { name: "Thay chiết khấu tay" })
  await expect(cash.getByRole("button", { name: /áp khuyến mãi|bỏ khuyến mãi/i })).toHaveCount(0)
  await expect(discountButton).toHaveText("−15.000đ")
  await discountButton.click()
  const dialog = page.getByRole("dialog")
  const input = dialog.getByRole("textbox", { name: "Số tiền giảm (đ)" })
  await expect(input).toHaveValue("")
  await expect(dialog.getByRole("button", { name: "Gửi duyệt" })).toBeDisabled()
  await input.fill("10.000")
  await dialog.getByRole("textbox", { name: "Lý do (bắt buộc)" }).fill("Điều chỉnh số tiền giảm")
  await expect(dialog.getByText("−10.000đ")).toBeVisible()
  await dialog.getByRole("button", { name: "Gửi duyệt" }).click()
  await expect(cash.getByText("Chiết khấu đang chờ quản lý duyệt")).toBeVisible()
  await expect(discountButton).toHaveText("−15.000đ")
  await expect(cash.getByRole("button", { name: "Chuyển khoản QR" })).toBeDisabled()
  await expect(cash.getByRole("button", { name: "In tạm tính có QR" })).toBeDisabled()
  await expect(cash.getByRole("button", { name: "Thu tiền & phát hành hóa đơn" })).toBeDisabled()
  await cash.getByRole("button", { name: "Hủy yêu cầu", exact: true }).click()
  await expect(cash.getByRole("button", { name: "Chuyển khoản QR" })).toBeEnabled()
  await expect(discountButton).toHaveText("−15.000đ")

  await discountButton.click()
  await input.fill("10.000")
  await dialog.getByRole("textbox", { name: "Lý do (bắt buộc)" }).fill("Điều chỉnh số tiền giảm")
  await dialog.getByRole("button", { name: "Gửi duyệt" }).click()
  await expect(cash.getByText("Chiết khấu đang chờ quản lý duyệt")).toBeVisible()
  reviewing = true
  await page.evaluate(() => sessionStorage.setItem("review-discount", "true"))
  await page.route("**/api/v1/auth/refresh-token", (route) =>
    route.fulfill({ json: { data: { accountId: 2, accessToken: "manager-test-token" } } }),
  )
  await page.goto("/branch-manager/checkout/12")
  await cash.getByRole("button", { name: "Duyệt", exact: true }).click()
  await expect(discountButton).toHaveText("−10.000đ")
  await expect(cash.getByText("40.000đ", { exact: true })).toBeVisible()

  await cash.getByRole("button", { name: "Chuyển khoản QR" }).click()
  await expect(page.getByRole("img", { name: "Mã VietQR chuyển khoản" })).toBeVisible()
  await expect(page.getByText("−10.000đ", { exact: true }).first()).toBeVisible()
  await page.goBack()
  await expect(discountButton).toHaveText("−10.000đ")
  await discountButton.click()
  await input.fill("5.000")
  await dialog.getByRole("textbox", { name: "Lý do (bắt buộc)" }).fill("Quản lý điều chỉnh")
  await dialog.getByRole("button", { name: "Áp dụng chiết khấu" }).click()
  await expect(discountButton).toHaveText("−5.000đ")
  await expect(cash.getByText("Chiết khấu đang chờ quản lý duyệt")).toHaveCount(0)
  await cash.getByRole("button", { name: "Bỏ chiết khấu tay", exact: true }).click()
  await expect(cash.getByRole("button", { name: "+ Nhập chiết khấu" })).toBeVisible()
  await expect(cash.getByText("50.000đ", { exact: true }).first()).toBeVisible()
  await cash.getByRole("button", { name: "Chuyển khoản QR" }).click()
  await expect(page.getByRole("img", { name: "Mã VietQR chuyển khoản" })).toBeVisible()
  await expect(page.getByText("−10.000đ", { exact: true })).toHaveCount(0)
  expect(savedAmounts).toEqual([10000, 5000, 0])
  expect(invoiceWrites).toBe(0)
})
