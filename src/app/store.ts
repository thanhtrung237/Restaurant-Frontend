import { bindActionCreators, configureStore } from "@reduxjs/toolkit"
import { useSelector } from "react-redux"
import { authSlice, persistAuthSelection } from "@/stores/auth.store"
import { notificationSlice } from "@/stores/notification.store"
import { checkoutSlice } from "@/features/cashier/store/checkout.store"
import { customerCartSlice, setupCartStorage } from "@/features/customer/store/cart.store"
import { customerOrdersSlice } from "@/features/customer/store/orders.store"
import { customerPaymentSlice } from "@/features/customer/store/payment.store"
import {
  customerSessionSlice,
  persistCustomerSession,
} from "@/features/customer/store/session.store"
import { kitchenDisplaySlice } from "@/features/shared/floor-ops/store/kitchen-display.store"
import { orderDetailSlice } from "@/features/shared/floor-ops/store/order-detail.store"
import { clearGuestCredential, getGuestCredential } from "@/lib/guest-credential"
import type { TableSession } from "@/types/models"

export const store = configureStore({
  reducer: {
    auth: authSlice.reducer,
    notification: notificationSlice.reducer,
    checkout: checkoutSlice.reducer,
    customerCart: customerCartSlice.reducer,
    customerOrders: customerOrdersSlice.reducer,
    customerPayment: customerPaymentSlice.reducer,
    customerSession: customerSessionSlice.reducer,
    kitchenDisplay: kitchenDisplaySlice.reducer,
    orderDetail: orderDetailSlice.reducer,
  },
  devTools: import.meta.env.DEV,
})

export type AppStore = typeof store
export type RootState = ReturnType<AppStore["getState"]>
export const useAppSelector = useSelector.withTypes<RootState>()

let previousState = store.getState()
store.subscribe(() => {
  const current = store.getState()
  if (current.auth !== previousState.auth) persistAuthSelection(current.auth)
  if (current.customerSession !== previousState.customerSession) {
    persistCustomerSession(current.customerSession)
  }
  previousState = current
})

export const cartActions = setupCartStorage(store)
export const authActions = bindActionCreators(authSlice.actions, store.dispatch)
export const customerOrderActions = bindActionCreators(customerOrdersSlice.actions, store.dispatch)

export const customerSessionActions = {
  ...bindActionCreators(customerSessionSlice.actions, store.dispatch),
  setSession({ qrCode, tableSession }: { qrCode: string; tableSession: TableSession }) {
    const credential = getGuestCredential()
    const sessionToken = credential?.sessionId === tableSession.id ? credential.token : null
    store.dispatch(customerSessionSlice.actions.setSession({ qrCode, tableSession, sessionToken }))
  },
  clearSession() {
    clearGuestCredential()
    store.dispatch(customerSessionSlice.actions.clearSession())
  },
}

export const customerPaymentActions = {
  ...bindActionCreators(customerPaymentSlice.actions, store.dispatch),
  startPayment({ amount }: { amount: number }) {
    const invoiceNumber = `#${1000 + Math.floor(Math.random() * 9000)}`
    store.dispatch(customerPaymentSlice.actions.startPayment({ invoiceNumber, amount }))
    return invoiceNumber
  },
}

let notificationTimeout: ReturnType<typeof setTimeout> | undefined
export const notificationActions = {
  setConnectedBranch: bindActionCreators(
    notificationSlice.actions.setConnectedBranch,
    store.dispatch,
  ),
  ring(branchId: number) {
    clearTimeout(notificationTimeout)
    store.dispatch(notificationSlice.actions.ring(branchId))
    notificationTimeout = setTimeout(() => store.dispatch(notificationSlice.actions.stop()), 60_000)
  },
  stop() {
    clearTimeout(notificationTimeout)
    store.dispatch(notificationSlice.actions.stop())
  },
}
