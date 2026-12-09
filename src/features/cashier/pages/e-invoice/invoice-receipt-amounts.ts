import { isBillableDetail } from "@/lib/order-detail-billing"
import type { Invoice, OrderDetail } from "@/types/models"
import type { InvoiceAmountRow } from "./InvoicePrint"

export function getInvoiceReceiptAmounts(invoice: Invoice, orderDetails: OrderDetail[]) {
  const itemDiscount =
    invoice.itemPromotionDiscount ??
    orderDetails
      .filter(isBillableDetail)
      .reduce((sum, item) => sum + (item.promotionDiscountAmount || 0), 0)
  const orderDiscount =
    invoice.orderPromotionDiscount ??
    Math.max(0, (invoice.totalPromotionDiscount ?? 0) - itemDiscount)
  const promotionName = invoice.orderPromotionName ?? invoice.promotionName
  const manualDiscount = invoice.totalManualDiscount ?? 0
  const rows: InvoiceAmountRow[] = [
    { label: "Tiền hàng", amount: (invoice.subTotalBeforeDiscount ?? 0) - itemDiscount },
  ]
  if (orderDiscount > 0) {
    rows.push({
      label: promotionName ? `Khuyến mãi đơn (${promotionName})` : "Khuyến mãi đơn",
      amount: -orderDiscount,
    })
  }
  if (manualDiscount > 0) rows.push({ label: "Chiết khấu thủ công", amount: -manualDiscount })
  rows.push(
    { label: "Phí dịch vụ", amount: invoice.serviceFee ?? 0 },
    { label: "VAT", amount: invoice.vatAmount ?? 0 },
  )
  return rows
}
