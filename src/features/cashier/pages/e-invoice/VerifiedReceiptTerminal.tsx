import { useEffect, useRef, useState, useSyncExternalStore } from "react"
import { useQuery } from "@tanstack/react-query"
import { getInvoiceBySession, issueEInvoice } from "@/api/invoices.api"
import { getOrderDetailsBySession } from "@/api/order-details.api"
import { http, isApiStatus } from "@/lib/http"
import { useStaffInbox } from "@/api/staff-notifications.api"
import {
  receiptAutoPrintEnabled,
  receiptTerminalStartedAt,
  subscribeToReceiptSettings,
} from "@/features/cashier/lib/receipt-terminal"
import {
  formatInvoiceDateTime,
  formatInvoicePaidAt,
} from "@/features/shared/invoices/invoice-filters"
import { toast } from "@/hooks/use-toast"
import {
  InvoicePrint,
  invoicePrintCss,
  printIssuedReceiptInFrame,
  requestInvoicePrint,
} from "./InvoicePrint"
import { groupInvoiceLines } from "./invoice-lines"
import { getInvoiceReceiptAmounts } from "./invoice-receipt-amounts"
import { isFullyPaidByVerifiedTransfer } from "./verified-transfer"

export default function VerifiedReceiptTerminal() {
  const { branchId, inbox } = useStaffInbox({ watchForPrint: true })
  const autoPrint = useSyncExternalStore(
    subscribeToReceiptSettings,
    () => branchId != null && receiptAutoPrintEnabled(branchId),
  )
  const routing = useQuery({
    queryKey: ["bank-print-routing", branchId],
    enabled: branchId != null,
    retry: false,
    refetchInterval: 10_000,
    queryFn: async () => {
      try {
        const response = await http.get<{ bankManaged: boolean }>(
          `/print-management/${branchId}/routing`,
        )
        return response.data?.bankManaged === true
      } catch (failure) {
        if (isApiStatus(failure, 404)) return false
        throw failure
      }
    },
  })
  const [finished, setFinished] = useState<Set<number>>(() => new Set())
  const notice =
    autoPrint && routing.data !== undefined
      ? inbox.data?.findLast(
          (entry) =>
            entry.branchId === branchId &&
            entry.type === "BANK_PAYMENT_VERIFIED" &&
            Date.parse(entry.createdAt) >= receiptTerminalStartedAt &&
            !finished.has(entry.id),
        )
      : undefined
  const job = useQuery({
    queryKey: ["verified-receipt", branchId, notice?.id],
    enabled: notice != null,
    queryFn: async () => {
      if (!notice) return null
      const invoice = await getInvoiceBySession(notice.tableSessionId)
      if (!isFullyPaidByVerifiedTransfer(invoice) || invoice.branchId !== branchId) return null
      const orderDetails = await getOrderDetailsBySession(invoice.tableSessionId)
      const items = groupInvoiceLines(orderDetails)
      if (!items.length) throw new Error("Hóa đơn chưa có dữ liệu món.")
      const issued = invoice.status === "ISSUED" ? invoice : await issueEInvoice(invoice.id)
      if (issued.status !== "ISSUED" || !isFullyPaidByVerifiedTransfer(issued)) {
        throw new Error("Hóa đơn chưa được phát hành.")
      }
      return { invoice: issued, items, amounts: getInvoiceReceiptAmounts(issued, orderDetails) }
    },
    retry: 2,
    staleTime: Infinity,
  })
  const frameRef = useRef<HTMLIFrameElement>(null)
  const [printDocument, setPrintDocument] = useState<Document>()
  const noticeId = notice?.id
  useEffect(() => {
    if (noticeId == null || (!job.isSuccess && !job.isError)) return
    const finish = () => setFinished((previous) => new Set(previous).add(noticeId))
    if (job.isError) {
      toast({ title: "Không chuẩn bị được hóa đơn tự in", variant: "danger" })
      finish()
      return
    }
    if (!job.data) {
      finish()
      return
    }
    if (routing.data) {
      finish()
      return
    }
    const frame = frameRef.current
    if (!printDocument || !frame) return
    const { invoice } = job.data
    let active = true
    void requestInvoicePrint(invoice, () => {
      if (!active) throw new Error("Cửa sổ in đã đóng.")
      const printing = printIssuedReceiptInFrame(frame)
      if (!printing) throw new Error("Hóa đơn chưa sẵn sàng để in.")
      return printing
    }).then(
      () => {
        if (active) finish()
      },
      () => {
        if (!active) return
        toast({ title: "Không gửi được lệnh in hóa đơn", variant: "danger" })
        finish()
      },
    )
    return () => {
      active = false
    }
  }, [noticeId, job.data, job.isError, job.isSuccess, printDocument, routing.data])

  const receipt = job.data
  const paidAt = receipt && formatInvoicePaidAt(receipt.invoice)
  const issuedAt = receipt && formatInvoiceDateTime(receipt.invoice.eInvoiceIssuedAt)
  return (
    <>
      <iframe
        ref={frameRef}
        aria-hidden="true"
        tabIndex={-1}
        title="In hóa đơn đã xác nhận chuyển khoản"
        srcDoc="<!doctype html><html lang='vi'><head></head><body></body></html>"
        className="fixed bottom-0 right-0 h-0 w-0 border-0"
        onLoad={({ currentTarget }) => {
          const doc = currentTarget.contentDocument
          if (!doc) return
          const style = doc.createElement("style")
          style.dataset.receipt = ""
          style.textContent = invoicePrintCss
          doc.head.append(style)
          setPrintDocument(doc)
        }}
      />
      {receipt && printDocument && (
        <InvoicePrint
          {...receipt}
          paidAt={paidAt && paidAt !== "—" ? paidAt : undefined}
          issuedAt={issuedAt && issuedAt !== "—" ? issuedAt : undefined}
          tableName={receipt.invoice.tableName ?? `Bàn #${receipt.invoice.tableSessionId}`}
          printDocument={printDocument}
        />
      )}
    </>
  )
}
