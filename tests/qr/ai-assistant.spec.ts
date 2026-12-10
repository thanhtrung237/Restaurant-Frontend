import { expect, test } from "@playwright/test"
import { mockSessionRefresh } from "./staff-session"

function conversationResponse(reply: object, text: string) {
  const lastMessageAt = new Date().toISOString()
  const userMessage = {
    id: "u",
    seq: 1,
    role: "user",
    kind: "NORMAL",
    content: text,
    createdAt: lastMessageAt,
  }
  const assistantMessage = {
    id: "a",
    seq: 2,
    role: "assistant",
    kind: "NORMAL",
    content: (reply as { answer: string }).answer,
    createdAt: lastMessageAt,
    reply,
  }
  const conversation = { id: "chat-1", title: text, lastMessageAt, messageCount: 2 }
  return {
    sent: { conversationId: conversation.id, title: text, userMessage, assistantMessage },
    timeline: { conversation, items: [userMessage, assistantMessage], messageLimit: 200 },
    history: { items: [conversation], retentionDays: 90, messageLimit: 200 },
  }
}

test("shows the matching dish and image from the selected branch on mobile", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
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
  let saved: ReturnType<typeof conversationResponse> | undefined
  const attempts: string[] = []
  await page.route("**/api/v1/**", async (route) => {
    const path = new URL(route.request().url()).pathname
    let data: unknown = []
    if (path.endsWith("/ai-assistant/chat")) {
      data = {
        answer:
          "**Bánh canh cua** là một món trong thực đơn.\n\n<script>window.chatScript = true</script>\n<img src=x onerror=alert(1)>\n\n[Liên kết lỗi](javascript:alert%281%29)",
        dataUsed: [
          { tool: "get_dish_details", scope: "Nhà hàng", fetchedAt: new Date().toISOString() },
        ],
        followUps: [],
        pendingActions: [],
      }
    }
    if (path.endsWith("/branches/2/menu/overview")) {
      data = [
        { dishId: 1, dishName: "Bánh canh", effectivePrice: 30_000 },
        {
          dishId: 2,
          dishName: "bánh canh cua",
          categoryName: "Món nước",
          effectivePrice: 45_000,
          imageUrl: "/test-dish.png",
          aiImage: true,
        },
      ]
    }
    const pathname = new URL(route.request().url()).pathname
    if (pathname.endsWith("/ai-assistant/chat")) {
      const request = route.request().postDataJSON()
      attempts.push(request.clientMessageId)
      if (attempts.length === 1) {
        saved = conversationResponse(data as object, request.message)
        await route.abort("failed")
        return
      }
      data = saved?.sent
    }
    if (pathname.endsWith("/ai-assistant/conversations"))
      data = saved?.history ?? { items: [], retentionDays: 90, messageLimit: 200 }
    if (pathname.endsWith("/conversations/chat-1/messages")) data = saved?.timeline
    await route.fulfill({ json: { data } })
  })
  await page.route("**/test-dish.png", (route) =>
    route.fulfill({
      contentType: "image/png",
      body: Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRncAAAAASUVORK5CYII=",
        "base64",
      ),
    }),
  )
  await mockSessionRefresh(page)
  await page.goto("/restaurant-admin/ai-assistant")
  await page.getByRole("textbox").fill("Thông tin bánh canh cua")
  await page.getByRole("button", { name: "Gửi" }).click()
  await page.getByRole("button", { name: "Thử lại" }).click()
  await expect(page).toHaveURL(/chat-1$/)
  expect(attempts).toHaveLength(2)
  expect(attempts[1]).toBe(attempts[0])
  await page.reload()
  await expect(page.locator("strong").getByText("Bánh canh cua")).toBeVisible()
  await expect(page.getByRole("link", { name: "Liên kết lỗi" })).toHaveCount(0)
  await expect(page.locator("[onerror]")).toHaveCount(0)
  expect(await page.evaluate(() => "chatScript" in window)).toBe(false)
  const dishes = page.getByRole("region", { name: "Món trong câu trả lời" })
  await expect(dishes.getByRole("listitem")).toHaveCount(1)
  await expect(dishes.getByRole("img", { name: "bánh canh cua" })).toHaveJSProperty(
    "naturalWidth",
    1,
  )
  await expect(dishes.getByText("Ảnh minh họa AI")).toBeVisible()
  const viewportWidth = await page.evaluate(() => document.documentElement.clientWidth)
  expect((await dishes.boundingBox())!.width).toBeLessThanOrEqual(viewportWidth)
})

test("confirms a promotion change once and shows its result", async ({ page }) => {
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
  let confirmations = 0
  let saved: ReturnType<typeof conversationResponse> | undefined
  await page.route("**/api/v1/**", async (route) => {
    const path = new URL(route.request().url()).pathname
    let data: unknown = []
    if (path.endsWith("/ai-assistant/chat")) {
      data = {
        answer: "Đã chuẩn bị thẻ xác nhận.",
        dataUsed: [],
        followUps: [],
        pendingActions: [
          {
            id: "change-1",
            title: "Đổi giới hạn lượt sử dụng",
            expiresAt: new Date(Date.now() + 60_000).toISOString(),
            preview: {
              name: "Happy Hour",
              code: "HAPPY",
              oldLimit: 200,
              newLimit: 250,
              usageCount: 187,
              endDate: "2026-12-15",
              allBranches: true,
              branches: [],
            },
          },
        ],
      }
    }
    if (path.endsWith("/actions/change-1/confirm")) {
      confirmations++
      const card = saved?.timeline.items[1].reply as
        { pendingActions: { status?: string; resultMessage?: string }[] } | undefined
      if (card)
        Object.assign(card.pendingActions[0], {
          status: "CONFIRMED",
          resultMessage: "Đã cập nhật giới hạn lượt sử dụng.",
        })
      data = { status: "CONFIRMED", message: "Đã cập nhật giới hạn lượt sử dụng." }
    }
    const pathname = new URL(route.request().url()).pathname
    if (pathname.endsWith("/ai-assistant/chat")) {
      saved = conversationResponse(data as object, route.request().postDataJSON().message)
      data = saved.sent
    }
    if (pathname.endsWith("/ai-assistant/conversations"))
      data = saved?.history ?? { items: [], retentionDays: 90, messageLimit: 200 }
    if (pathname.endsWith("/conversations/chat-1/messages")) data = saved?.timeline
    await route.fulfill({ json: { data } })
  })
  await mockSessionRefresh(page)
  await page.goto("/restaurant-admin/ai-assistant")
  await expect(page.getByRole("heading", { name: "Trợ lý AI" })).toBeVisible()
  await page.getByRole("textbox").fill("Đặt giới hạn mã HAPPY lên 250")
  await page.getByRole("button", { name: "Gửi" }).click()
  await expect(page.getByText("200 → 250 lượt", { exact: true })).toBeVisible()
  await expect(page.getByText("Chờ xác nhận", { exact: true })).toBeVisible()
  expect(confirmations).toBe(0)
  await page.getByRole("button", { name: "Xác nhận" }).evaluate((button: HTMLButtonElement) => {
    button.click()
    button.click()
  })
  await expect(page.getByRole("button", { name: "Xác nhận" })).toHaveCount(0)
  await expect(page.getByRole("status")).toHaveText("Đã cập nhật giới hạn lượt sử dụng.")
  expect(confirmations).toBe(1)
  await page.reload()
  await expect(page.getByRole("button", { name: "Xác nhận" })).toHaveCount(0)
  await expect(page.getByRole("status")).toHaveText("Đã cập nhật giới hạn lượt sử dụng.")
  await page.getByRole("button", { name: "Chat mới", exact: true }).first().click()
  await expect(page).toHaveURL(/ai-assistant$/)
  await expect(page.getByRole("heading", { name: "Hôm nay", exact: true })).toBeVisible()
  await expect(page.getByRole("link", { name: "Đặt giới hạn mã HAPPY lên 250" })).toBeVisible()
})
