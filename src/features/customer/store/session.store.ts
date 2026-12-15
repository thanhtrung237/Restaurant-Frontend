import { createSlice, type PayloadAction } from "@reduxjs/toolkit"
import type { TableSession } from "@/types/models"
import type { AppliedPromo } from "@/features/customer/lib/pricing"
import { readPersistedState, writePersistedState } from "@/stores/persisted-state"

export interface CustomerSessionState {
  qrCode: string | null
  sessionToken: string | null // token phiên cấp cho thiết bị khách sau khi Phục vụ mở bàn
  tableSession: TableSession | null
  /**
   * Khoá TẠM ngay sau khi `POST /table-sessions/{id}/request-payment` thành công, để UI
   * không phải chờ vòng polling kế tiếp. Gắn theo đúng `sessionId` và **KHÔNG persist**.
   *
   * Nguồn sự thật của "phiên đã khoá" là `tableSession.status === "WAITING_FOR_PAY"` lấy
   * từ backend — xem `useBillLocked`. Cờ này chỉ lấp khoảng trống vài giây.
   */
  pendingBillSessionId: number | null
  /**
   * Mã khuyến mãi đang áp dụng cho CẢ PHIÊN bàn — nâng lên đây (thay vì state cục bộ ở
   * Giỏ hàng) vì Hoá đơn / Yêu cầu tính tiền / Thanh toán QR đều cần hiển thị lại đúng
   * khuyến mãi đã áp, kể cả khi khách rời trang Giỏ hàng.
   */
  appliedPromo: AppliedPromo | null
}

const STORAGE_KEY = "pho-viet-customer-session"
const VERSION = 2

const emptySession: CustomerSessionState = {
  qrCode: null,
  sessionToken: null,
  tableSession: null,
  pendingBillSessionId: null,
  appliedPromo: null,
}

type StoredSession = Pick<CustomerSessionState, "qrCode" | "tableSession" | "appliedPromo">

export const customerSessionSlice = createSlice({
  name: "customerSession",
  initialState: (): CustomerSessionState => {
    const saved = readPersistedState<StoredSession>(STORAGE_KEY)
    if (!saved || (typeof saved.version === "number" && saved.version < VERSION))
      return emptySession
    return {
      ...emptySession,
      qrCode: saved.state.qrCode ?? null,
      tableSession: saved.state.tableSession ?? null,
      appliedPromo: saved.state.appliedPromo ?? null,
    }
  },
  reducers: {
    setSession: (
      state,
      {
        payload,
      }: PayloadAction<{ qrCode: string; tableSession: TableSession; sessionToken: string | null }>,
    ) => {
      if (state.tableSession?.id !== payload.tableSession.id) {
        state.appliedPromo = null
        state.pendingBillSessionId = null
      }
      state.qrCode = payload.qrCode
      state.tableSession = payload.tableSession
      state.sessionToken = payload.sessionToken
    },
    clearSession: () => emptySession,
    markBillRequested: (state, { payload }: PayloadAction<number>) => {
      state.pendingBillSessionId = payload
    },
    applyPromo: (state, { payload }: PayloadAction<AppliedPromo>) => {
      state.appliedPromo = payload
    },
    clearPromo: (state) => {
      state.appliedPromo = null
    },
  },
})

export function persistCustomerSession({
  qrCode,
  tableSession,
  appliedPromo,
}: CustomerSessionState) {
  writePersistedState(STORAGE_KEY, VERSION, { qrCode, tableSession, appliedPromo })
}
