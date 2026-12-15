import { createSlice, type PayloadAction } from "@reduxjs/toolkit"
import type { PaymentMethod } from "@/types/enums"

export type CustomerPaymentStatus = "PENDING" | "PAID" | "FAILED"

interface CustomerPaymentState {
  /** Số hoá đơn hiển thị cho khách (vd "#1042") — sinh 1 lần khi vào Thanh toán QR, giữ
   * nguyên xuyên suốt Thanh toán QR -> Thành công/Thất bại để 2 màn sau hiển thị đúng cùng 1 số. */
  invoiceNumber: string | null
  status: CustomerPaymentStatus | null
  /** Số tiền phải thu tại thời điểm bắt đầu thanh toán — chốt lại 1 lần, không tính lại theo
   * orders.store nữa (tránh trường hợp orders.store đổi giữa chừng làm lệch số đã hiển thị QR). */
  amount: number | null
  method: PaymentMethod | null
}

const initialState: CustomerPaymentState = {
  invoiceNumber: null,
  status: null,
  amount: null,
  method: null,
}

export const customerPaymentSlice = createSlice({
  name: "customerPayment",
  initialState,
  reducers: {
    startPayment: (
      _state,
      { payload }: PayloadAction<{ invoiceNumber: string; amount: number }>,
    ): CustomerPaymentState => ({ ...payload, status: "PENDING", method: null }),
    markPaid: (state, { payload }: PayloadAction<PaymentMethod>) => {
      state.status = "PAID"
      state.method = payload
    },
    markFailed: (state) => {
      state.status = "FAILED"
    },
    reset: () => initialState,
  },
})
