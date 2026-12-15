import { createSlice, type PayloadAction } from "@reduxjs/toolkit"
import type { OrderDetailStatus } from "@/types/enums"

export interface OrderLineItem {
  id: number
  name: string
  status: OrderDetailStatus
  quantity: number
  unitPrice: number
  note?: string
}

export interface OrderRound {
  id: number
  label: string
  time: string
  items: OrderLineItem[]
}

export interface DraftItem {
  id: number
  name: string
  unitPrice: number
  quantity: number
  note?: string
}

export interface QuickAddSuggestion {
  id: number
  name: string
  unitPrice: number
  note?: string
}

const INITIAL_ROUNDS: OrderRound[] = [
  {
    id: 1,
    label: "LƯỢT GỌI 1",
    time: "19:24",
    items: [
      {
        id: 101,
        name: "Gỏi cuốn tôm thịt",
        status: "SERVED",
        quantity: 2,
        unitPrice: 45000,
        note: "Thêm nước chấm",
      },
      {
        id: 102,
        name: "Phở bò tái nạm",
        status: "SERVED",
        quantity: 1,
        unitPrice: 65000,
        note: "Không rau",
      },
    ],
  },
  {
    id: 2,
    label: "LƯỢT GỌI 2",
    time: "19:41",
    items: [
      {
        id: 103,
        name: "Bún chả hà nội",
        status: "PREPARING",
        quantity: 1,
        unitPrice: 70000,
        note: "Ít cay",
      },
      {
        id: 104,
        name: "Trà",
        status: "PENDING",
        quantity: 2,
        unitPrice: 30000,
      },
    ],
  },
]

const QUICK_ADD_SUGGESTIONS: QuickAddSuggestion[] = [
  { id: 201, name: "Bún chả hà nội", unitPrice: 70000, note: "Món chính" },
  {
    id: 202,
    name: "Lẩu hải sản",
    unitPrice: 250000,
    note: "Lẩu nồi 2–3 người",
  },
  { id: 203, name: "Trà tắc", unitPrice: 30000, note: "Đồ uống" },
]

const INITIAL_DRAFT_ITEMS: DraftItem[] = [
  {
    id: 201,
    name: "Bún chả hà nội",
    unitPrice: 70000,
    quantity: 1,
    note: "Món chính",
  },
  {
    id: 202,
    name: "Lẩu hải sản",
    unitPrice: 250000,
    quantity: 1,
    note: "Lẩu nồi 2–3 người",
  },
  {
    id: 203,
    name: "Trà tắc",
    unitPrice: 30000,
    quantity: 2,
    note: "Đồ uống",
  },
]

/** Ưu đãi tự động áp dụng (khớp promo "Combo trưa tiết kiệm" ở trang Thanh toán) */
export const AUTO_PROMO_LABEL = "Combo trưa tiết kiệm"
export const AUTO_PROMO_AMOUNT = 40000

interface OrderDetailState {
  tableName: string
  guestCount: number
  sessionCode: string
  waiterName: string

  rounds: OrderRound[]
  quickAddSuggestions: QuickAddSuggestion[]
  draftItems: DraftItem[]
  searchQuery: string
}

const initialState: OrderDetailState = {
  tableName: "Bàn B01",
  guestCount: 4,
  sessionCode: "#1024",
  waiterName: "Trần Ngọc",

  rounds: INITIAL_ROUNDS,
  quickAddSuggestions: QUICK_ADD_SUGGESTIONS,
  draftItems: INITIAL_DRAFT_ITEMS,
  searchQuery: "",
}

export const orderDetailSlice = createSlice({
  name: "orderDetail",
  initialState,
  reducers: {
    setSearchQuery: (state, { payload }: PayloadAction<string>) => {
      state.searchQuery = payload
    },
    setDraftQuantity: (
      state,
      {
        payload: { suggestionId, quantity },
      }: PayloadAction<{ suggestionId: number; quantity: number }>,
    ) => {
      const suggestion = state.quickAddSuggestions.find((item) => item.id === suggestionId)
      if (!suggestion) return
      const existing = state.draftItems.find((item) => item.id === suggestionId)
      if (quantity <= 0) {
        state.draftItems = state.draftItems.filter((item) => item.id !== suggestionId)
      } else if (existing) {
        existing.quantity = quantity
      } else {
        state.draftItems.push({ ...suggestion, quantity })
      }
    },
    cancelItem: (state, { payload }: PayloadAction<{ roundId: number; itemId: number }>) => {
      const round = state.rounds.find((item) => item.id === payload.roundId)
      if (round) round.items = round.items.filter((item) => item.id !== payload.itemId)
    },
    sendDraftToKitchen: {
      prepare() {
        const now = new Date()
        const time = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`
        return { payload: time }
      },
      reducer(state, { payload: time }: PayloadAction<string>) {
        if (state.draftItems.length === 0) return
        const id = Math.max(...state.rounds.map((round) => round.id)) + 1
        let itemId =
          Math.max(...state.rounds.flatMap((round) => round.items.map((item) => item.id))) + 1
        state.rounds.push({
          id,
          label: `LƯỢT GỌI ${id}`,
          time,
          items: state.draftItems.map((item) => ({
            ...item,
            id: itemId++,
            status: "PENDING",
          })),
        })
        state.draftItems = []
      },
    },
  },
})
