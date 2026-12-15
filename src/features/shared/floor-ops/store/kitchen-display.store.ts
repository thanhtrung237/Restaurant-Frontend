import { createSlice, type PayloadAction } from "@reduxjs/toolkit"
import type { KDSTicketStatus } from "@/components/common/KDSTicket"

/** Trạng thái luồng bếp: Chờ xác nhận -> Đang chế biến -> Sẵn sàng phục vụ -> (biến mất khỏi bảng) */
export type KDSColumn = "AWAITING_CONFIRM" | "COOKING" | "READY"

export interface KDSTicketItem {
  id: number
  tableName: string
  timeAgo: string
  dishName: string
  quantity?: number
  note?: string
  hint?: string
  /** Món bán theo cân — cần nhập số cân trước khi được xác nhận gửi bếp (BR bán theo cân) */
  requiresWeighing?: boolean
  column: KDSColumn
}

const INITIAL_TICKETS: KDSTicketItem[] = [
  {
    id: 1,
    tableName: "Bàn B05",
    timeAgo: "vừa gửi",
    dishName: "Tôm hùm hấp bia",
    quantity: 1,
    hint: "Bán theo cân · cần cân trước",
    requiresWeighing: true,
    column: "AWAITING_CONFIRM",
  },
  {
    id: 2,
    tableName: "Bàn B04",
    timeAgo: "7 phút",
    dishName: "Gỏi cuốn tôm thịt",
    quantity: 1,
    note: "Thêm nước chấm",
    column: "AWAITING_CONFIRM",
  },
  {
    id: 3,
    tableName: "Bàn B07",
    timeAgo: "vừa xong",
    dishName: "Trà tắc",
    quantity: 2,
    note: "Ít đá",
    column: "AWAITING_CONFIRM",
  },
  {
    id: 4,
    tableName: "Bàn B01",
    timeAgo: "4 phút",
    dishName: "Phở bò tái nạm",
    quantity: 2,
    column: "COOKING",
  },
  {
    id: 5,
    tableName: "Bàn B01",
    timeAgo: "4 phút",
    dishName: "Bún chả Hà Nội",
    quantity: 1,
    note: "Ít cay",
    column: "COOKING",
  },
  {
    id: 6,
    tableName: "Bàn B05",
    timeAgo: "7 phút",
    dishName: "Cơm tấm sườn",
    quantity: 3,
    column: "COOKING",
  },
  {
    id: 7,
    tableName: "Bàn B03",
    timeAgo: "5 phút",
    dishName: "Phở gà đặc biệt",
    quantity: 1,
    column: "COOKING",
  },
  {
    id: 8,
    tableName: "Bàn B06",
    timeAgo: "6 phút",
    dishName: "Chả giò tôm",
    quantity: 1,
    column: "COOKING",
  },
]

export type KDSFilter = "ALL" | "AWAITING_CONFIRM" | "COOKING"

interface KitchenDisplayState {
  tickets: KDSTicketItem[]
  filter: KDSFilter
}

const initialState: KitchenDisplayState = { tickets: INITIAL_TICKETS, filter: "ALL" }

export const kitchenDisplaySlice = createSlice({
  name: "kitchenDisplay",
  initialState,
  reducers: {
    setFilter: (state, { payload }: PayloadAction<KDSFilter>) => {
      state.filter = payload
    },
    submitWeight: (state, { payload }: PayloadAction<number>) => {
      const ticket = state.tickets.find((item) => item.id === payload)
      if (!ticket) return
      ticket.requiresWeighing = false
      ticket.hint = undefined
      ticket.column = "COOKING"
      ticket.timeAgo = "vừa xác nhận"
    },
    confirmTicket: (state, { payload }: PayloadAction<number>) => {
      const ticket = state.tickets.find((item) => item.id === payload)
      if (!ticket) return
      ticket.column = "COOKING"
      ticket.timeAgo = "vừa xác nhận"
    },
    markCooked: (state, { payload }: PayloadAction<number>) => {
      const ticket = state.tickets.find((item) => item.id === payload)
      if (!ticket) return
      ticket.column = "READY"
      ticket.timeAgo = "xong"
    },
    markServed: (state, { payload }: PayloadAction<number>) => {
      state.tickets = state.tickets.filter((ticket) => ticket.id !== payload)
    },
  },
})

export type { KDSTicketStatus }
