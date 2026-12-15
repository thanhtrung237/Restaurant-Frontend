import { createSlice, type PayloadAction } from "@reduxjs/toolkit"
import type { AppStore } from "@/app/store"
import type { CustomerSessionState } from "./session.store"

/**
 * Giỏ hàng chưa gửi bếp được lưu tạm trên trình duyệt theo phiên bàn.
 *
 * 1 dòng (CartLine) = 1 cấu hình món cụ thể (đã chọn size/topping/ghi chú), có `cartItemId`
 * riêng — vì vậy cùng 1 món nhưng khác size/topping sẽ là 2 dòng khác nhau trong giỏ.
 */
export interface CartLine {
  /** id duy nhất của DÒNG giỏ hàng (khác dishId — 1 món có thể có nhiều dòng cấu hình khác nhau) */
  cartItemId: string
  dishId: string
  name: string
  imageUrl?: string
  /** Đơn giá base của món (chưa tính options) */
  unitPrice: number
  /** Tổng giá các topping/option đã chọn (tính cho 1 suất, nhân thêm với quantity khi tính tổng) */
  optionsTotalPrice?: number
  quantity: number
  /** Các option items đã chọn (groupId, itemId) - để submit lên BE */
  selectedOptions?: Array<{ groupId: number; itemId: number }>
  /** Tóm tắt lựa chọn hiển thị dưới tên món trong giỏ, vd: "Nhỏ · thêm nước chấm" */
  optionsSummary?: string
  note?: string
  /** Promotion info - applied at menu level */
  promotionId?: number
  promotionName?: string
  promotionDiscountAmount?: number
}

type CartScope = Pick<CustomerSessionState, "qrCode" | "tableSession">
type QuickAddItem = Pick<
  CartLine,
  | "dishId"
  | "name"
  | "imageUrl"
  | "unitPrice"
  | "promotionId"
  | "promotionName"
  | "promotionDiscountAmount"
>

function genCartItemId() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `cart-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

const CART_STORAGE_PREFIX = "pho-viet-customer-cart:v1:"
const CART_TTL_MS = 60 * 60 * 1000

interface SavedCart {
  items: CartLine[]
  expiresAt: number
}

function getCartStorageKey({ qrCode, tableSession }: CartScope) {
  return qrCode && tableSession ? `${CART_STORAGE_PREFIX}${tableSession.id}:${qrCode}` : null
}

function removeSavedCart(key: string) {
  try {
    localStorage.removeItem(key)
  } catch {
    // The cart can still be used in memory when browser storage is unavailable.
  }
}

function readSavedCart(key: string | null): SavedCart | null {
  if (key === null) return null

  try {
    const raw = localStorage.getItem(key)
    if (raw === null) return null

    const saved = JSON.parse(raw) as SavedCart | null
    if (
      saved &&
      Number.isFinite(saved.expiresAt) &&
      saved.expiresAt > Date.now() &&
      Array.isArray(saved.items) &&
      saved.items.every(
        (line) =>
          line &&
          typeof line.cartItemId === "string" &&
          typeof line.dishId === "string" &&
          typeof line.name === "string" &&
          Number.isFinite(line.unitPrice) &&
          Number.isSafeInteger(line.quantity) &&
          line.quantity > 0 &&
          (line.selectedOptions === undefined ||
            (Array.isArray(line.selectedOptions) &&
              line.selectedOptions.every(
                (option) =>
                  option &&
                  Number.isSafeInteger(option.groupId) &&
                  Number.isSafeInteger(option.itemId),
              ))),
      )
    ) {
      return saved
    }
  } catch {
    // A missing or malformed snapshot should not interrupt ordering.
  }

  removeSavedCart(key)
  return null
}

const initialState: { items: CartLine[] } = { items: [] }

export const customerCartSlice = createSlice({
  name: "customerCart",
  initialState,
  reducers: {
    replaceItems: (_state, { payload }: PayloadAction<CartLine[]>) => ({ items: payload }),
    addLine: (state, { payload }: PayloadAction<CartLine>) => {
      state.items.push(payload)
    },
    quickAdd: (state, { payload }: PayloadAction<CartLine>) => {
      const existing = state.items.find(
        (line) => line.dishId === payload.dishId && !line.optionsSummary && !line.note,
      )
      if (existing) existing.quantity += 1
      else state.items.push(payload)
    },
    updateQuantity: (
      state,
      {
        payload: { cartItemId, quantity },
      }: PayloadAction<{ cartItemId: string; quantity: number }>,
    ) => {
      if (quantity <= 0) {
        state.items = state.items.filter((line) => line.cartItemId !== cartItemId)
      } else {
        const line = state.items.find((item) => item.cartItemId === cartItemId)
        if (line) line.quantity = quantity
      }
    },
    removeLine: (state, { payload }: PayloadAction<string>) => {
      state.items = state.items.filter((line) => line.cartItemId !== payload)
    },
  },
})

/** Coordinates persistence outside the reducers and keeps snapshots scoped to the active table. */
export function setupCartStorage(store: AppStore) {
  const actions = customerCartSlice.actions
  let session = store.getState().customerSession
  let storageKey = getCartStorageKey(session)
  let expiresAt: number | null = null
  let expiryTimer: ReturnType<typeof setTimeout> | undefined

  function scheduleExpiry(next: number | null) {
    clearTimeout(expiryTimer)
    expiresAt = next
    if (next !== null) expiryTimer = setTimeout(restore, Math.max(0, next - Date.now()))
  }

  function restore() {
    const snapshot = readSavedCart(storageKey)
    scheduleExpiry(snapshot?.expiresAt ?? null)
    store.dispatch(actions.replaceItems(snapshot?.items ?? []))
  }

  function save() {
    if (storageKey === null) return
    const { items } = store.getState().customerCart
    if (items.length === 0) {
      removeSavedCart(storageKey)
      scheduleExpiry(null)
      return
    }
    const nextExpiry = Date.now() + CART_TTL_MS
    try {
      localStorage.setItem(storageKey, JSON.stringify({ items, expiresAt: nextExpiry }))
      scheduleExpiry(nextExpiry)
    } catch {
      removeSavedCart(storageKey)
      scheduleExpiry(null)
    }
  }

  function update(action: ReturnType<(typeof actions)[keyof typeof actions]>) {
    if (expiresAt !== null && expiresAt <= Date.now()) restore()
    store.dispatch(action)
    save()
  }

  restore()
  store.subscribe(() => {
    const previous = session
    session = store.getState().customerSession
    if (previous === session) return

    const nextKey = getCartStorageKey(session)
    if (nextKey === storageKey) return
    if (storageKey !== null && (nextKey === null || session.qrCode === previous.qrCode)) {
      removeSavedCart(storageKey)
    }
    storageKey = nextKey
    restore()
  })

  if (typeof window !== "undefined") {
    window.addEventListener("storage", (event) => {
      if (storageKey !== null && (event.key === storageKey || event.key === null)) restore()
    })
  }

  return {
    addLine: (item: Omit<CartLine, "cartItemId">) =>
      update(actions.addLine({ ...item, cartItemId: genCartItemId() })),
    quickAdd: (item: QuickAddItem) =>
      update(actions.quickAdd({ ...item, cartItemId: genCartItemId(), quantity: 1 })),
    updateQuantity: (cartItemId: string, quantity: number) =>
      update(actions.updateQuantity({ cartItemId, quantity })),
    removeLine: (cartItemId: string) => update(actions.removeLine(cartItemId)),
    clear: (scope?: CartScope) => {
      const key = scope ? getCartStorageKey(scope) : storageKey
      if (key === storageKey) update(actions.replaceItems([]))
      else if (key !== null) removeSavedCart(key)
    },
  }
}

/** Số dòng khác nhau trong giỏ (KHÔNG phải tổng số lượng) — dùng cho badge "Xem giỏ hàng" */
export function selectCartLineCount(items: CartLine[]): number {
  return items.length
}

/** Tổng số lượng tất cả món trong giỏ */
export function selectCartTotalQuantity(items: CartLine[]): number {
  return items.reduce((sum, i) => sum + i.quantity, 0)
}

/** Tổng tiền hàng (chưa gồm khuyến mãi/phí DV/VAT) — bao gồm cả giá topping/option */
export function selectCartSubtotal(items: CartLine[]): number {
  return items.reduce((sum, i) => sum + (i.unitPrice + (i.optionsTotalPrice ?? 0)) * i.quantity, 0)
}

/** Tổng giảm giá từ khuyến mãi món ăn */
export function selectCartItemPromotionDiscount(items: CartLine[]): number {
  return items.reduce((sum, i) => sum + (i.promotionDiscountAmount || 0) * i.quantity, 0)
}

/** Subtotal sau khi trừ khuyến mãi món */
export function selectCartSubtotalAfterPromotion(items: CartLine[]): number {
  return selectCartSubtotal(items) - selectCartItemPromotionDiscount(items)
}
