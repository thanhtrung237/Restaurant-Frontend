import { expect, test } from "@playwright/test"
import { mockSessionRefresh } from "./staff-session"
import type { BranchStaffMember } from "../../src/api/branch-staff.api"

test("restaurant administrator can save a hire date and manage employee email on mobile", async ({
  page,
}) => {
  let employee: Record<string, unknown> | undefined
  await page.setViewportSize({ width: 375, height: 812 })
  await page.addInitScript(() => {
    localStorage.setItem(
      "pho-viet-auth",
      JSON.stringify({
        version: 1,
        state: {
          role: "RESTAURANT_ADMIN",
          branchId: null,
          assignmentId: 1,
          account: { id: 1, restaurantId: 1, fullName: "Quản trị kiểm thử" },
        },
      }),
    )
  })
  await page.route("**/ws/**", (route) => route.abort())
  await page.route("**/api/v1/**", (route) => {
    const request = route.request()
    const path = new URL(request.url()).pathname
    let data: unknown = []
    if (path.endsWith("/roles/restaurant/1"))
      data = [{ id: 2, name: "Quản lý", scope: "RESTAURANT" }]
    if (path.endsWith("/accounts") && request.method() === "POST") {
      employee = { id: 2, employeeCode: "NV002", status: "ACTIVE", ...request.postDataJSON() }
      data = employee
    }
    if (path.endsWith("/accounts/restaurant/1")) data = employee ? [employee] : []
    if (path.endsWith("/accounts/2") && request.method() === "PUT") {
      employee = { ...employee, ...request.postDataJSON() }
      data = employee
    }
    return route.fulfill({ json: { data } })
  })
  await mockSessionRefresh(page)
  await page.goto("/restaurant-admin/staff")
  await page.getByRole("button", { name: "Thêm nhân viên", exact: true }).click()

  const form = page.getByRole("dialog", { name: "Thêm nhân viên" })
  await form.getByLabel(/Họ và tên/).fill("Nhân viên kiểm thử")
  await form.getByLabel(/Tên đăng nhập/).fill("employee_test")
  await form.getByLabel(/Số điện thoại/).fill("0321234567")
  await form.getByLabel("Email", { exact: true }).fill("employee@example.com")
  await form.getByLabel(/Mật khẩu tạm thời/).fill("Start789!")
  await form.getByRole("button", { name: "Thêm phân công" }).click()
  await form.locator("#assignment-role-0").click()
  await page.getByRole("option", { name: "Quản lý", exact: true }).click()
  await form.getByRole("button", { name: "Lưu nhân viên" }).click()
  await expect(form.getByText("Vui lòng nhập ngày vào làm hợp lệ.")).toBeVisible()

  const trigger = form.getByRole("button", { name: /Ngày vào làm/ })
  await trigger.click()
  const calendar = page.getByRole("dialog", { name: "Ngày vào làm" })
  await expect(calendar).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(calendar).toBeHidden()
  await trigger.click()
  await calendar.getByLabel("Năm hiển thị").selectOption("2027")
  await calendar.getByLabel("Tháng hiển thị").selectOption("6")
  await calendar.getByRole("button", { name: "07/07/2027", exact: true }).click()
  await expect(trigger).toContainText("07/07/2027")

  const saved = page.waitForRequest(
    (request) => request.method() === "POST" && request.url().endsWith("/accounts"),
  )
  await form.getByRole("button", { name: "Lưu nhân viên" }).click()
  expect((await saved).postDataJSON()).toMatchObject({
    hireDate: "2027-07-07",
    email: "employee@example.com",
  })
  await expect(form).toBeHidden()

  await page.getByRole("button", { name: "Chỉnh sửa Nhân viên kiểm thử" }).click()
  const edit = page.getByRole("dialog", { name: "Sửa nhân viên" })
  const email = edit.getByLabel("Email", { exact: true })
  await expect(email).toHaveValue("employee@example.com")
  await email.clear()
  const updated = page.waitForRequest(
    (request) => request.method() === "PUT" && request.url().endsWith("/accounts/2"),
  )
  await edit.getByRole("button", { name: "Lưu thay đổi" }).click()
  expect((await updated).postDataJSON()).toMatchObject({ email: "" })
  await expect(edit).toBeHidden()
})

test("branch manager manages employee roles and account access", async ({ page }) => {
  const branch = { id: 10, restaurantId: 1, name: "Chi nhánh Quận 1", status: "ACTIVE" }
  const manager: BranchStaffMember = {
    id: 1,
    fullName: "Quản lý kiểm thử",
    username: "manager",
    employeeCode: "NV001",
    status: "ACTIVE",
    roles: ["BRANCH_MANAGER"],
    editable: false,
  }
  let staff: BranchStaffMember | undefined
  let staffEmail: string | null = null
  const writes: { path: string; body: unknown }[] = []
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.addInitScript(() => {
    localStorage.setItem(
      "pho-viet-auth",
      JSON.stringify({
        version: 1,
        state: {
          role: "BRANCH_MANAGER",
          branchId: 10,
          assignmentId: 7,
          account: { id: 1, restaurantId: 1, fullName: "Quản lý kiểm thử" },
        },
      }),
    )
  })
  await page.route("**/ws/**", (route) => route.abort())
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request()
    const path = new URL(request.url()).pathname.replace("/api/v1", "")
    const method = request.method()
    const headers = {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Headers": "*",
      "Access-Control-Allow-Methods": "GET,POST,PUT,DELETE,OPTIONS",
    }
    if (method === "OPTIONS") return route.fulfill({ status: 204, headers })
    let data: unknown = []
    if (path === "/branches/10") data = branch
    if (path === "/assignments/account/1")
      data = [{ id: 7, roleCode: "BRANCH_MANAGER", branchId: 10 }]
    if (path === "/branches/10/staff" && method === "GET")
      data = staff ? [manager, staff] : [manager]
    if (path === "/branches/10/staff" && method === "POST") {
      const { fullName, username, roles, phone, hireDate } = request.postDataJSON()
      writes.push({ path, body: { fullName, username, roles, phone, hireDate } })
      staff = {
        id: 2,
        fullName,
        username,
        roles,
        employeeCode: "NV002",
        status: "ACTIVE",
        editable: true,
        accountManageable: true,
        removable: true,
        viewable: true,
      }
      data = staff
    }
    if (path === "/branches/10/staff/2/roles" && method === "PUT" && staff) {
      const body = request.postDataJSON()
      writes.push({ path, body })
      staff = { ...staff, roles: body.roles }
      data = staff
    }
    if (path === "/branches/10/staff/2/password" && method === "PUT" && staff) {
      writes.push({ path, body: request.postDataJSON() })
      data = staff
    }
    if (path === "/branches/10/staff/2" && method === "GET" && staff) {
      data = { employee: staff, phone: "0321234567", email: staffEmail, hireDate: "2026-11-25" }
    }
    if (path === "/branches/10/staff/2/profile" && method === "PUT" && staff) {
      staffEmail = request.postDataJSON().email
      data = { employee: staff, phone: "0321234567", email: staffEmail, hireDate: "2026-11-25" }
    }
    if (path === "/branches/10/staff/2" && method === "DELETE") {
      staff = undefined
      return route.fulfill({ headers, status: 204 })
    }
    return route.fulfill({ headers, json: { data } })
  })

  await mockSessionRefresh(page)
  await page.goto("/branch-manager/staff")
  await expect(page.getByRole("link", { name: "Nhân viên", exact: true })).toBeVisible()
  await expect(page.getByRole("heading", { name: "Nhân viên chi nhánh" })).toBeVisible()
  const directory = page.getByRole("region", { name: "Danh sách nhân viên chi nhánh" })
  const table = directory.getByRole("table")
  await expect(table.getByRole("columnheader", { name: "Tên đăng nhập" })).toBeVisible()
  await expect(table.getByRole("columnheader", { name: "Chi nhánh" })).toBeVisible()
  await expect(table.getByRole("cell", { name: "Chi nhánh Quận 1" })).toBeVisible()
  await expect(page.getByRole("button", { name: "Chỉnh sửa Quản lý kiểm thử" })).toHaveCount(0)
  await page.getByRole("button", { name: "Thêm nhân viên" }).click()
  const create = page.getByRole("dialog", { name: "Thêm nhân viên" })
  await expect(
    create.getByText("Tài khoản mới sẽ được phân công tại Chi nhánh Quận 1."),
  ).toBeVisible()
  await expect(create.getByRole("button", { name: "Tạo tài khoản" })).toBeDisabled()
  await create.getByLabel("Họ và tên").fill("Nhân viên mới")
  await create.getByLabel("Tên đăng nhập").fill("new_staff")
  await expect(create.getByLabel(/email/i)).toHaveCount(0)
  await create.getByRole("button", { name: /Ngày vào làm/ }).click()
  const calendar = page.getByRole("dialog", { name: "Ngày vào làm" })
  await calendar.getByLabel("Năm hiển thị").selectOption("2026")
  await calendar.getByLabel("Tháng hiển thị").selectOption("10")
  await calendar.getByRole("button", { name: "25/11/2026", exact: true }).click()
  await expect(create.getByRole("button", { name: /Ngày vào làm.*25\/11\/2026/ })).toBeVisible()
  await create.getByLabel("Số điện thoại").fill("0401234567")
  await create.getByLabel("Mật khẩu ban đầu").fill("Start789!")
  await create.getByRole("checkbox", { name: "Phục vụ" }).click()
  await create.getByRole("button", { name: "Tạo tài khoản" }).click()
  await expect(create.getByText(/đầu số di động Việt Nam/)).toBeVisible()
  await create.getByLabel("Số điện thoại").fill("0321234567")
  await create.getByRole("button", { name: "Tạo tài khoản" }).click()
  const change = page.getByRole("button", { name: "Thao tác khác cho Nhân viên mới" })
  await expect(change).toBeVisible()

  await page.setViewportSize({ width: 390, height: 844 })
  await expect(table).toBeHidden()
  const pencil = page.getByRole("button", { name: "Chỉnh sửa Nhân viên mới" })
  await expect(pencil).toHaveText("")
  const detail = page.getByRole("dialog", { name: "Chi tiết nhân viên" })
  await pencil.click()
  const editProfile = page.getByRole("dialog", { name: "Sửa hồ sơ nhân viên" })
  await expect(editProfile.getByLabel("Họ và tên")).toHaveValue("Nhân viên mới")
  await expect(editProfile.getByLabel("Mã nhân viên")).toHaveValue("NV002")
  await expect(editProfile.getByLabel("Tên đăng nhập")).toHaveValue("new_staff")
  await expect(editProfile.getByLabel("Tên đăng nhập")).not.toBeEditable()
  await expect(editProfile.getByLabel("Số điện thoại")).toHaveValue("0321234567")
  await expect(
    editProfile.getByRole("button", { name: /Ngày vào làm.*25\/11\/2026/ }),
  ).toBeVisible()
  await expect(editProfile.getByText("Phục vụ", { exact: true })).toBeVisible()
  await expect(editProfile.getByText("Đang hoạt động", { exact: true })).toBeVisible()
  await editProfile.getByLabel("Email").fill("employee@example.com")
  await editProfile.getByRole("button", { name: "Lưu hồ sơ" }).click()
  await expect(detail.getByText("employee@example.com")).toBeVisible()
  await expect(detail.getByRole("button", { name: "Sửa hồ sơ" })).toBeFocused()
  await page.keyboard.press("Escape")
  await expect(detail).toBeHidden()
  await expect(pencil).toBeFocused()

  await change.click()
  await expect(page.getByRole("button", { name: "Xem chi tiết", exact: true })).toHaveCount(0)
  await expect(page.getByRole("button", { name: "Đặt lại mật khẩu" })).toHaveCount(0)
  await expect(page.getByRole("button", { name: /^(Tạm khóa|Mở khóa)$/ })).toHaveCount(0)
  await page.getByRole("button", { name: "Đổi vai trò" }).click()
  const edit = page.getByRole("dialog", { name: "Đổi vai trò" })
  const waiter = edit.getByRole("checkbox", { name: "Phục vụ" })
  await expect(waiter).toBeChecked()
  await waiter.click()
  await expect(edit.getByRole("button", { name: "Lưu vai trò" })).toBeDisabled()
  await edit.getByRole("checkbox", { name: "Thu ngân" }).click()
  await edit.getByRole("button", { name: "Lưu vai trò" }).click()
  await expect(edit).toBeHidden()
  await page.getByRole("textbox", { name: "Tìm nhân viên" }).fill("NV002")
  await expect(directory.getByRole("listitem").getByText("Thu ngân")).toBeVisible()
  expect(writes).toEqual([
    {
      path: "/branches/10/staff",
      body: {
        fullName: "Nhân viên mới",
        username: "new_staff",
        roles: ["WAITER"],
        phone: "0321234567",
        hireDate: "2026-11-25",
      },
    },
    { path: "/branches/10/staff/2/roles", body: { expected: ["WAITER"], roles: ["CASHIER"] } },
  ])

  await pencil.click()
  await editProfile.getByLabel("Email").fill("draft@example.com")
  await editProfile.getByRole("button", { name: "Đặt lại mật khẩu" }).click()
  const reset = page.getByRole("dialog", { name: "Đặt lại mật khẩu" })
  await reset.locator("#reset-new-password").fill("New789Password!")
  await reset.locator("#reset-confirm-password").fill("New789Password!")
  await reset.getByRole("button", { name: "Đặt lại mật khẩu" }).click()
  await expect(reset).toBeHidden()
  await expect(editProfile.getByText("Đã đặt lại mật khẩu.")).toBeVisible()
  await expect(editProfile.getByLabel("Email")).toHaveValue("draft@example.com")
  await editProfile.getByRole("button", { name: "Hủy" }).click()
  await detail.getByRole("button", { name: "Đóng" }).click()
  expect(writes.slice(2)).toEqual([
    { path: "/branches/10/staff/2/password", body: { password: "New789Password!" } },
  ])

  await change.click()
  await page.getByRole("button", { name: "Gỡ khỏi chi nhánh" }).click()
  const remove = page.getByRole("dialog", { name: "Gỡ khỏi chi nhánh" })
  await remove.getByRole("button", { name: "Gỡ khỏi chi nhánh" }).click()
  await expect(remove).toBeHidden()
  await expect(change).toBeHidden()
})

for (const role of ["RESTAURANT_ADMIN", "BRANCH_MANAGER"] as const) {
  test("paginates employees and resets on search for " + role, async ({ page }) => {
    const isAdmin = role === "RESTAURANT_ADMIN"
    const employees = Array.from({ length: 12 }, (_, index) => ({
      id: index + 2,
      fullName: "Nhân viên số " + (index + 1),
      username: "staff" + (index + 1),
      employeeCode: "NV" + (index + 1),
      status: "ACTIVE",
      roles: [],
    }))
    await page.setViewportSize({ width: isAdmin ? 375 : 1280, height: 812 })
    await page.addInitScript(
      ({ accountRole, branchId }) => {
        localStorage.setItem(
          "pho-viet-auth",
          JSON.stringify({
            version: 1,
            state: {
              role: accountRole,
              branchId,
              assignmentId: 7,
              account: { id: 1, restaurantId: 1 },
            },
          }),
        )
      },
      { accountRole: role, branchId: isAdmin ? null : 10 },
    )
    await page.route("**/ws/**", (route) => route.abort())
    await page.route("**/api/v1/**", (route) => {
      const path = new URL(route.request().url()).pathname
      const data =
        path.endsWith("/accounts/restaurant/1") || path.endsWith("/branches/10/staff")
          ? employees
          : path.endsWith("/branches/10")
            ? { id: 10, restaurantId: 1, name: "Chi nhánh", status: "ACTIVE" }
            : []
      return route.fulfill({ json: { data } })
    })
    await mockSessionRefresh(page)
    await page.goto(isAdmin ? "/restaurant-admin/staff" : "/branch-manager/staff")

    const pagination = page.getByRole("navigation", { name: "Phân trang nhân viên" })
    await expect(pagination).toContainText("Trang 1 / 2")
    await expect(page.getByText("Nhân viên số 12", { exact: true })).toHaveCount(0)
    await pagination.getByRole("button", { name: "Trang sau" }).click()
    await expect(pagination).toContainText("Trang 2 / 2")
    await expect(
      page.getByText("Nhân viên số 12", { exact: true }).filter({ visible: true }),
    ).toBeVisible()
    await expect(page.getByText("Nhân viên số 1", { exact: true })).toHaveCount(0)
    await page.getByRole("textbox", { name: /Tìm nhân viên/ }).fill("Nhân viên số 2")
    await expect(
      page.getByText("Nhân viên số 2", { exact: true }).filter({ visible: true }),
    ).toBeVisible()
    await expect(pagination).toHaveCount(0)
  })
}
