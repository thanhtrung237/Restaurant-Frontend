import { expect, test } from "@playwright/test"
import { mockSessionRefresh } from "./staff-session"

test("adds a LAN printer through the four setup steps and confirms the test slip", async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      "pho-viet-auth",
      JSON.stringify({
        version: 1,
        state: { role: "RESTAURANT_ADMIN", branchId: null, account: { id: 1, restaurantId: 1 } },
      }),
    )
  })
  await page.route("**/ws/**", (route) => route.abort())
  let saved: object | undefined
  let tested = false
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request()
    const path = new URL(request.url()).pathname
    if (!path.includes("/print-management/")) {
      if (path.endsWith("/branches/restaurant/1")) {
        return route.fulfill({ json: { data: [{ id: 2, name: "Quận 1" }] } })
      }
      return route.fulfill({
        json: { data: path.endsWith("/branches/2") ? { id: 2, name: "Quận 1" } : [] },
      })
    }
    if (path.endsWith("/devices"))
      return route.fulfill({
        json: [
          {
            id: "be932018-b056-40c8-b336-2b0f254b5a18",
            name: "Quầy 1",
            version: "1.0.0",
            online: true,
            inventory: {},
          },
        ],
      })
    if (path.endsWith("/test")) {
      tested = true
      return route.fulfill({ json: { id: "test-1" } })
    }
    if (path.endsWith("/jobs"))
      return route.fulfill({
        json: tested
          ? [
              {
                id: "test-1",
                printerName: "In quầy",
                kind: "TEST",
                status: "SUBMITTED",
                createdAt: new Date().toISOString(),
              },
            ]
          : [],
      })
    if (request.method() === "POST") {
      saved = request.postDataJSON()
      return route.fulfill({ json: { id: "printer-1" } })
    }
    return route.fulfill({ json: saved ? [{ id: "printer-1", config: saved }] : [] })
  })
  await mockSessionRefresh(page)
  await page.goto("/restaurant-admin/settings/printers")
  await expect(page.getByText("In qua trình duyệt TT-POS")).toHaveCount(0)
  await page.getByLabel("Chi nhánh quản lý máy in").click()
  await page.getByRole("option", { name: "Quận 1" }).click()
  await page.getByRole("button", { name: "Thêm máy in" }).click()
  const wizard = page.getByRole("dialog", { name: "Thêm máy in" })
  await wizard.getByRole("radio", { name: /Wi-Fi/ }).check()
  const next = wizard.getByRole("button", { name: "Tiếp tục" })
  await next.click()
  await wizard.getByLabel("IPv4 của máy in").fill("192.168.0.400")
  await next.click()
  await expect(wizard.getByRole("alert")).toContainText("IPv4 nội bộ")
  await wizard.getByLabel("IPv4 của máy in").fill("192.168.0.23")
  await next.click()
  await expect(wizard.getByText("Không yêu cầu driver Windows")).toBeVisible()
  await next.click()
  await wizard.getByLabel("Tên máy in").fill("In quầy")
  await wizard.getByRole("button", { name: "Lưu máy in" }).click()
  await expect(wizard.getByRole("alert")).toContainText("xác nhận đã nhận phiếu")
  await wizard.getByRole("button", { name: "In thử" }).click()
  await wizard.getByRole("checkbox", { name: "Tôi đã nhận và kiểm tra giấy in thử" }).check()
  await wizard.getByRole("button", { name: "Lưu máy in" }).click()
  await expect(wizard).toHaveCount(0)
  await expect(page.getByRole("heading", { name: "In quầy" })).toBeVisible()
  expect(saved).toMatchObject({ port: 9100, target: "192.168.0.23", transport: "LAN" })
})
