import { expect, test, type Locator } from "@playwright/test"
import { mockSessionRefresh } from "./staff-session"

async function expectAlignedTotals(receipt: Locator) {
  const rows = await receipt.locator(".invoice-print-totals > div").evaluateAll((elements) =>
    elements.map((row) => {
      const label = row.querySelector("dt")!.getBoundingClientRect()
      const amount = row.querySelector("dd")!.getBoundingClientRect()
      return { labelRight: label.right, amountRight: amount.right, offsetY: amount.y - label.y }
    }),
  )
  expect(rows.length).toBeGreaterThan(1)
  for (const row of rows) {
    expect(row.labelRight).toBeCloseTo(rows[0].labelRight)
    expect(row.amountRight).toBeCloseTo(rows[0].amountRight)
    expect(row.offsetY).toBeCloseTo(0)
  }
}

test("opens, issues and prints an invoice after bank verification", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      "pho-viet-auth",
      JSON.stringify({
        version: 1,
        state: {
          role: "CASHIER",
          branchId: 2,
          account: { id: 1, restaurantId: 1, fullName: "Thu ngân", employeeCode: "NV001" },
        },
      }),
    )
    window.print = () => {
      const count = Number(sessionStorage.getItem("print-count") ?? 0)
      sessionStorage.setItem("print-count", String(count + 1))
      sessionStorage.setItem("printed-receipt-title", document.title)
      sessionStorage.setItem(
        "printed-receipt-text",
        document.getElementById("invoice-print")?.textContent ?? "",
      )
    }
  })
  await page.route("**/ws/**", (route) => route.abort())
  let status = "PENDING"
  let bankVerified = false
  let paidAmount = 0
  let issued = 0
  let manualPayments = 0
  let amount = 45360
  const items = [1, 2].map((id) => ({
    id,
    dishId: 1,
    dishName: "Phở bò",
    quantity: 1,
    priceAtOrderTime: 20000,
    price: 20000,
    status: "PENDING",
  }))
  const invoice = () => ({
    id: 45,
    invoiceNumber: "HD-45",
    branchId: 2,
    branchName: "Chi nhánh",
    tableSessionId: 12,
    tableName: "Bàn 3",
    taxCodeUsed: "1234567890",
    grandTotal: amount,
    status,
    einvoiceIssuedAt: status === "ISSUED" ? "2026-11-21T17:05:00Z" : undefined,
    einvoiceIssuedByName: status === "ISSUED" ? "Nguyễn Minh Anh" : undefined,
    einvoiceIssuedByEmployeeCode: status === "ISSUED" ? "NV045" : undefined,
    totalPaid: paidAmount,
    payments:
      paidAmount === 0
        ? []
        : [
            {
              id: 5,
              amount: paidAmount,
              method: "BANK_TRANSFER",
              bankVerified,
              paidAt: "2026-11-21T23:59:00",
            },
          ],
  })
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request()
    const path = new URL(request.url()).pathname
    const headers = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*" }
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers })
    let data: unknown = []
    if (path.endsWith("/branches/2"))
      data = { id: 2, name: "Chi nhánh", bankName: "STB", bankAccountNo: "123456789" }
    if (path.endsWith("/table-sessions/12"))
      data = { id: 12, branchId: 2, tableId: 3, tableName: "Bàn 3", status: "WAITING_FOR_PAY" }
    if (path.endsWith("/order-details/session/12")) data = items
    if (path.endsWith("/order-details/session/12/remove/1")) {
      items.shift()
      amount = 22680
      data = { id: 1, status: "CANCELLED" }
    }
    if (path.endsWith("/invoices/45/qr-code"))
      data = {
        invoiceId: 45,
        remainingAmount: amount,
        grandTotal: amount,
        totalPaid: 0,
        bankName: "STB",
        accountNo: "123456789",
        accountName: "Chi nhánh",
        transferContent: "PV45X",
        automaticVerification: true,
        qrImageUrl:
          "data:image/svg+xml,%3Csvg%20xmlns='http://www.w3.org/2000/svg'%20width='1'%20height='1'/%3E",
      }
    if (path.endsWith("/invoices/45/issue")) {
      issued += 1
      status = "ISSUED"
      data = invoice()
    }
    if (
      path.endsWith("/invoices/session/12") ||
      path.endsWith("/invoices/45") ||
      path.endsWith("/invoices")
    )
      data = invoice()
    if (path.endsWith("/payments") && request.method() === "POST") manualPayments += 1
    return route.fulfill({ headers, json: { data } })
  })
  await mockSessionRefresh(page)
  await page.goto("/cashier/checkout/12")
  const checkoutHeader = page.getByRole("heading", { name: /Chốt bàn/ })
  const backButton = page.getByRole("button", { name: "Quay lại", exact: true })
  await expect(backButton).toHaveCSS("font-size", "16px")
  const cashHeader = await checkoutHeader.boundingBox()
  await page.getByRole("button", { name: "In tạm tính có QR" }).click()
  await expect(page).toHaveURL(/\/qr-transfer$/)
  await expect(backButton).toBeVisible()
  const qrHeader = await checkoutHeader.boundingBox()
  expect(qrHeader?.y).toBe(cashHeader?.y)
  await expect(page.getByRole("button", { name: "Chuyển khoản QR" })).toHaveAttribute(
    "aria-pressed",
    "true",
  )
  await expect(page.getByText("Đang chờ ngân hàng xác nhận chuyển khoản")).toBeVisible()
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem("print-count"))).toBe("1")
  expect(await page.evaluate(() => sessionStorage.getItem("printed-receipt-title"))).toBe(
    "Phiếu tạm tính - HD-45",
  )
  await expect(page).toHaveTitle("T&T POS")
  await expect(page.getByText("×2", { exact: true })).toBeVisible()
  await page.emulateMedia({ media: "print" })
  const prebill = page.locator("#invoice-print")
  await expect(prebill.getByRole("heading", { name: "Phiếu tạm tính" })).toBeVisible()
  expect((await prebill.boundingBox())?.width).toBeCloseTo((62 * 96) / 25.4, 0)
  await expect(prebill.getByRole("img")).toBeVisible()
  await expect(prebill.getByText("Nhân viên bán: Thu ngân", { exact: true })).toBeVisible()
  await expect(prebill).not.toContainText("NV001")
  await expect(prebill).toContainText("Còn phải chuyển")
  await expect(prebill).not.toContainText("Vui lòng dùng phiếu mới nhất")
  await expect(prebill).toContainText("45.360đ")
  await expect(prebill).not.toContainText("Mã số thuế")
  await expectAlignedTotals(prebill)
  const printFixture = await prebill
    .locator("tbody")
    .first()
    .evaluate((firstGroup) => {
      const table = firstGroup.parentElement!
      const groups = Array.from({ length: 8 }, (_, index) => {
        const group = firstGroup.cloneNode(true) as HTMLTableSectionElement
        const name = group.querySelector("strong")!
        name.textContent = index === 3 ? "Mì gà trộn sốt ớt" : `Món gọi thêm ${index + 1}`
        if (index === 3) {
          const options = document.createElement("div")
          options.textContent = "Không cay · Thêm thịt gà (+15.000đ) · Thêm trứng (+6.000đ)"
          name.after(options)
        }
        table.append(group)
        return group
      })
      return groups.length
    })
  try {
    await expect(prebill.locator(".invoice-print-item-prices")).toHaveCount(9)
    const prebillPdf = await page.pdf({ width: "80mm", height: "297mm", preferCSSPageSize: true })
    expect(prebillPdf.toString("latin1").match(/\/Type\s*\/Page\b/g)).toHaveLength(1)
  } finally {
    await prebill
      .locator("tbody")
      .evaluateAll(
        (groups, count) => groups.slice(-count).forEach((group) => group.remove()),
        printFixture,
      )
  }
  await page.emulateMedia({ media: "screen" })
  await page.getByRole("button", { name: "Bỏ món tính nhầm" }).click()
  const adjustment = page.getByRole("dialog", { name: "Bỏ món tính nhầm" })
  await adjustment.getByRole("radio").first().check()
  await adjustment.getByRole("button", { name: "Xác nhận bỏ món" }).click()
  await expect(adjustment).toBeHidden()
  await expect(page.getByText("×1", { exact: true })).toBeVisible()
  await page.emulateMedia({ media: "print" })
  await expect(prebill).toContainText("22.680đ")
  await expect(prebill).not.toContainText("45.360đ")
  await page.emulateMedia({ media: "screen" })
  async function expectNoAutomaticPrint() {
    await page.waitForResponse((response) => {
      return new URL(response.url()).pathname.endsWith("/invoices/session/12")
    })
    await expect(page).toHaveURL(/\/qr-transfer$/)
    expect(await page.evaluate(() => sessionStorage.getItem("print-count"))).toBe("1")
    expect(issued).toBe(0)
  }

  paidAmount = amount - 1000
  bankVerified = true
  await expectNoAutomaticPrint()

  status = "PAID"
  paidAmount = amount
  bankVerified = false
  await expectNoAutomaticPrint()

  bankVerified = true
  await expect(page).toHaveURL(/\/e-invoices\/45$/)
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem("print-count"))).toBe("2")
  expect(await page.evaluate(() => sessionStorage.getItem("printed-receipt-title"))).toBe(
    "Hóa đơn - HD-45",
  )
  await expect(page).toHaveTitle("T&T POS")
  const printedReceipt = await page.evaluate(() => sessionStorage.getItem("printed-receipt-text"))
  expect(printedReceipt).toContain("Nhân viên bán: Nguyễn Minh Anh")
  expect(printedReceipt).toContain("Thanh toán: 21/11/2026 23:59")
  expect(printedReceipt).toContain("Phát hành: 22/11/2026 00:05")
  await expect(
    page.getByText("Thanh toán: 21/11/2026 23:59", { exact: true }).first(),
  ).toBeVisible()
  await expect(page.getByText("Phát hành: 22/11/2026 00:05", { exact: true }).first()).toBeVisible()
  expect(printedReceipt).not.toMatch(/NV045|Chuyển khoản/)
  expect(issued).toBe(1)
  expect(manualPayments).toBe(0)
  await page.reload()
  await expect(page.getByRole("button", { name: "In hóa đơn" })).toBeEnabled()
  expect(await page.evaluate(() => sessionStorage.getItem("print-count"))).toBe("2")
})

test("saves the automatic printing preference for the selected branch", async ({ page }) => {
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
    if (path.startsWith("/api/v1/print-management/2/")) {
      return route.fulfill({ json: [] })
    }
    const data = path.endsWith("/branches/2") ? { id: 2, name: "Chi nhánh Quận 1" } : []
    return route.fulfill({ json: { data } })
  })
  await mockSessionRefresh(page)
  await page.goto("/restaurant-admin/settings?pos-print-terminal=1&pos-print-printer=POS-80C")
  await page.getByRole("link", { name: "Máy in" }).click()
  const browserPrinting = page.getByText("In qua trình duyệt TT-POS", { exact: true })
  await browserPrinting.click()
  await expect(page.getByRole("heading", { name: "POS-80C" })).toBeVisible()
  const autoPrint = page.getByRole("switch", { name: "Tự in hóa đơn khi SePay xác nhận" })
  await expect(autoPrint).toBeChecked()
  await autoPrint.click()
  await expect(autoPrint).not.toBeChecked()
  await page.reload()
  await browserPrinting.click()
  await expect(autoPrint).not.toBeChecked()
})

test("the printer terminal processes a verified notification away from checkout", async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      "pho-viet-auth",
      JSON.stringify({
        version: 1,
        state: { role: "CASHIER", branchId: 2, account: { id: 1, restaurantId: 1 } },
      }),
    )
  })
  await page.route("**/ws/**", (route) => route.abort())
  let notices: Array<{
    id: number
    type: string
    branchId: number
    tableSessionId: number
    createdAt: string
  }> = []
  let issued = 0
  await page.route("**/api/v1/**", async (route) => {
    const path = new URL(route.request().url()).pathname
    let data: unknown = []
    if (path.endsWith("/staff-notifications/branch/2")) data = notices
    if (path.endsWith("/invoices/45/issue")) issued += 1
    if (path.endsWith("/invoices/session/12") || path.endsWith("/invoices/45/issue")) {
      data = {
        id: 45,
        invoiceNumber: "HD-45",
        branchId: 2,
        tableSessionId: 12,
        status: issued ? "ISSUED" : "PAID",
        grandTotal: 45_000,
        totalPaid: 45_000,
        payments: [{ method: "BANK_TRANSFER", bankVerified: true, amount: 45_000 }],
      }
    }
    if (path.endsWith("/order-details/session/12")) {
      data = [{ id: 1, dishName: "Phở bò", quantity: 1, price: 45_000, status: "SERVED" }]
    }
    return route.fulfill({ json: { data } })
  })
  await mockSessionRefresh(page)
  await page.goto("/cashier/e-invoices/999?pos-print-terminal=1")
  const frame = page.frameLocator('iframe[title="In hóa đơn đã xác nhận chuyển khoản"]')
  await expect(frame.locator("style[data-receipt]")).toHaveCount(1)
  await frame.locator("body").evaluate((body) => {
    const printWindow = body.ownerDocument.defaultView!
    printWindow.print = () => {
      const count = Number(sessionStorage.getItem("terminal-print-count") ?? 0)
      sessionStorage.setItem("terminal-print-count", String(count + 1))
      sessionStorage.setItem("terminal-receipt", body.textContent ?? "")
      printWindow.dispatchEvent(new Event("afterprint"))
    }
  })
  const notice = {
    id: 7,
    type: "BANK_PAYMENT_VERIFIED",
    branchId: 2,
    tableSessionId: 12,
    createdAt: new Date().toISOString(),
  }
  const receivedNotice = page.waitForResponse((response) =>
    response.url().includes("/invoices/session/12"),
  )
  notices = [notice]
  await receivedNotice
  await expect
    .poll(() => page.evaluate(() => sessionStorage.getItem("terminal-print-count")))
    .toBe("1")
  expect(await page.evaluate(() => sessionStorage.getItem("terminal-receipt"))).toContain("Phở bò")
  await expect(page).toHaveURL(/\/e-invoices\/999/)
  notices = [{ ...notice, id: 8 }, notice]
  await page.waitForResponse((response) => response.url().includes("/invoices/session/12"))
  await expect(frame.locator("#invoice-print")).toHaveCount(0)
  expect(await page.evaluate(() => sessionStorage.getItem("terminal-print-count"))).toBe("1")
  expect(issued).toBe(1)
})

test("groups repeated dishes into a single-page invoice without changing the total", async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      "pho-viet-auth",
      JSON.stringify({
        version: 1,
        state: {
          role: "BRANCH_MANAGER",
          branchId: 2,
          account: { id: 1, restaurantId: 1, fullName: "Nhân viên test" },
        },
      }),
    )
    window.print = () => {
      document.body.dataset.printTitle = document.title
    }
  })
  await page.route("**/ws/**", (route) => route.abort())
  let writes = 0
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request()
    const path = new URL(request.url()).pathname
    const headers = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*" }
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers })
    if (request.method() !== "GET") writes += 1
    let data: unknown = []
    if (path.endsWith("/assignments/account/1"))
      data = [{ id: 7, roleCode: "BRANCH_MANAGER", branchId: 2 }]
    if (path.endsWith("/branches/2")) data = { id: 2, name: "Chi Nhánh Quận 1", status: "ACTIVE" }
    if (path.endsWith("/invoices/45"))
      data = {
        id: 45,
        invoiceNumber: "HD-45",
        branchId: 2,
        branchName: "Chi Nhánh Quận 1",
        tableSessionId: 12,
        tableName: "Mang về #12",
        taxCodeUsed: "1234567890",
        takeaway: true,
        status: "ISSUED",
        subTotalBeforeDiscount: 4289500,
        totalPromotionDiscount: 10000,
        promotionName: "Ưu đãi",
        serviceFee: 5000,
        vatAmount: 4400,
        grandTotal: 4288900,
        eInvoiceRef: "REF-45",
        eInvoiceIssuedByName: "Nguyễn Minh Anh",
        eInvoiceIssuedByEmployeeCode: "NV045",
        eInvoiceIssuedAt: "2026-11-21T13:42:00",
        payments: [
          { id: 1, method: "CASH", amount: 4288900, amountTendered: 4289500, changeAmount: 600 },
        ],
      }
    if (path.endsWith("/order-details/session/12")) {
      const egg = { optionItemId: 8, optionItemName: "Trứng", priceSnapshot: 5000 }
      const noodle = { optionItemId: 9, optionItemName: "Mì thêm", priceSnapshot: 5000 }
      const pho = {
        dishId: 1,
        dishName: "Phở bò",
        quantity: 1,
        priceAtOrderTime: 55000,
        status: "SERVED",
      }
      const soup = {
        dishId: 2,
        dishName: "Bánh canh",
        quantity: 1,
        priceAtOrderTime: 100000,
        status: "SERVED",
        options: [{ ...noodle, id: 201 }],
      }
      data = [
        ...Array.from({ length: 60 }, (_, index) => {
          const toppings = index % 2 === 0 ? [egg, noodle] : [noodle, egg]
          return {
            ...pho,
            id: index + 1,
            orderId: index + 1,
            price: 65000,
            options: toppings.map((option, offset) => ({ ...option, id: index * 2 + offset + 1 })),
          }
        }),
        { ...pho, id: 101, price: 60000, options: [{ ...egg, id: 202 }] },
        {
          ...pho,
          id: 102,
          priceAtOrderTime: 57000,
          price: 67000,
          options: [
            { ...egg, id: 203 },
            { ...noodle, id: 204 },
          ],
        },
        { ...soup, id: 103, weightKg: 1.5, price: 157500 },
        { ...soup, id: 104, weightKg: 1, price: 105000 },
        { id: 105, dishName: "Món đã hủy", quantity: 1, status: "CANCELLED", isBillable: false },
      ]
    }
    return route.fulfill({ headers, json: { data } })
  })

  await mockSessionRefresh(page)
  await page.goto("/branch-manager/invoices/45")
  const print = page.getByRole("button", { name: "In hóa đơn" })
  const receipt = page.locator("#invoice-print")
  await expect(receipt).toBeHidden()
  await expect(page.getByText("Nguyễn Minh Anh · NV045", { exact: true })).toBeVisible()
  await expect(page.getByRole("table").locator("tbody tr")).toHaveCount(4)
  await print.click()
  await expect(page.locator("body")).toHaveAttribute("data-print-title", "Hóa đơn - HD-45")
  await expect(page).toHaveTitle("T&T POS")
  expect(writes).toBe(0)

  await page.emulateMedia({ media: "print" })
  await expect(print).toBeHidden()
  await expect(page.getByRole("link", { name: "Sơ đồ bàn" })).toBeHidden()
  await expect(receipt).toBeVisible()
  await expect(receipt).toContainText("Mang về #12")
  await expect(receipt).toContainText("HD-45")
  await expect(receipt).toContainText("REF-45")
  await expect(receipt).toContainText("Phát hành: 21/11/2026 13:42")
  await expect(receipt).not.toContainText("Thanh toán:")
  await expect(receipt).not.toContainText("Mã số thuế")
  await expectAlignedTotals(receipt)
  await expect(receipt.getByText("Nhân viên bán: Nguyễn Minh Anh", { exact: true })).toBeVisible()
  await expect(receipt).not.toContainText("NV045")
  await expect(receipt).toContainText("Trứng")
  await expect(receipt).toContainText("Ưu đãi")
  await expect(receipt).toContainText("4.288.900đ")
  await expect(receipt).not.toContainText(/Tiền mặt|Khách đưa|Tiền thối/)
  await expect(receipt).not.toContainText("Món đã hủy")
  const receiptBounds = (await receipt.boundingBox())!
  expect(receiptBounds.width).toBeCloseTo((62 * 96) / 25.4, 0)
  const total = receipt.locator(".invoice-print-grand-total")
  await expect(total).toHaveText("Tổng cộng4.288.900đ")
  const totalBounds = (await total.boundingBox())!
  expect(totalBounds.width).toBeLessThanOrEqual(receiptBounds.width)
  expect(totalBounds.x + totalBounds.width).toBeCloseTo(receiptBounds.x + receiptBounds.width)
  const lines = receipt.locator(".invoice-print-item-prices")
  await expect(lines).toHaveCount(4)
  await expect(lines.nth(0).getByRole("cell").nth(1)).toHaveText("60")
  await expect(lines.nth(0).getByRole("cell").nth(2)).toHaveText("3.900.000đ")
  await expect(lines.nth(2).getByRole("cell").nth(0)).toHaveText("57.000đ")
  await expect(lines.nth(3).getByRole("cell").nth(1)).toHaveText("2,5 kg")
  await expect(lines.nth(3).getByRole("cell").nth(2)).toHaveText("262.500đ")
  await expect(lines.nth(0).getByRole("cell").nth(0)).toHaveCSS("white-space", "nowrap")
  const pdf = await page.pdf({ width: "80mm", height: "297mm", preferCSSPageSize: true })
  expect(pdf.subarray(0, 5).toString()).toBe("%PDF-")
  const output = pdf.toString("latin1")
  expect(output.match(/\/Type\s*\/Page\b/g)).toHaveLength(1)
  const [, width, height] = /\/MediaBox\s*\[0 0 ([\d.]+) ([\d.]+)\]/.exec(output) ?? []
  expect(Math.abs((Number(width) * 25.4) / 72 - 80)).toBeLessThan(1)
  expect(Math.abs((Number(height) * 25.4) / 72 - 297)).toBeLessThan(1)
})
