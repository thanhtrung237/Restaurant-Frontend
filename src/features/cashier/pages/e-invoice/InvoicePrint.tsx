import { useEffect } from "react"
import { createPortal } from "react-dom"
import type { Invoice } from "@/types/models"
import type { InvoiceLine } from "./invoice-lines"
import type { QrCodeResponse } from "@/api/invoices.api"
import { toast } from "@/hooks/use-toast"
import { printReceiptWithTitle, printToLocalEmulator } from "@/lib/receipt-paper"
import "./invoice-print.css"
import invoicePrintCss from "./invoice-print.css?inline"

const formatVnd = (amount: number) => `${Math.round(amount).toLocaleString("vi-VN")}đ`

export interface InvoiceAmountRow {
  label: string
  amount: number
}

export function formatInvoiceIssuer(invoice: Invoice) {
  return formatReceiptEmployee(invoice.eInvoiceIssuedByName, invoice.eInvoiceIssuedByEmployeeCode)
}

function formatReceiptEmployee(name?: string | null, code?: string | null) {
  return [name, code]
    .map((value) => value?.trim())
    .filter(Boolean)
    .join(" · ")
}

const requestedPrints = new Set<string>()

export function requestInvoicePrint(invoice: Invoice, print: () => void | Promise<void>) {
  const key = `invoice-auto-print:${invoice.id}:${invoice.invoiceNumber}`
  const request = async () => {
    if (requestedPrints.has(key) || localStorage.getItem(key)) return false
    await print()
    requestedPrints.add(key)
    localStorage.setItem(key, "requested")
    return true
  }
  return navigator.locks ? navigator.locks.request(key, request) : Promise.resolve().then(request)
}

// Leave space for the printable-area limits of the 80 × 297 mm receipt driver.
const PREBILL_PRINT_HEIGHT_PX = (235 * 96) / 25.4

export function printInvoiceReceipt() {
  const receipt = document.getElementById("invoice-print")
  if (!receipt) return
  if (printToLocalEmulator(() => `<style>${invoicePrintCss}</style>${receipt.outerHTML}`)) return
  if (receipt.classList.contains("invoice-print-prebill")) {
    receipt.style.removeProperty("--prebill-print-scale")
    receipt.setAttribute("data-measure-prebill", "")
    try {
      const height = receipt.getBoundingClientRect().height
      if (height > PREBILL_PRINT_HEIGHT_PX) {
        receipt.style.setProperty("--prebill-print-scale", String(PREBILL_PRINT_HEIGHT_PX / height))
      }
    } finally {
      receipt.removeAttribute("data-measure-prebill")
    }
  }
  printReceiptWithTitle(receipt.dataset.printTitle || "Hóa đơn")
}

export function printIssuedReceiptInFrame(frame: HTMLIFrameElement) {
  const target = frame.contentWindow
  const receipt = target?.document.getElementById("invoice-print")
  if (!target || !receipt) return false
  return new Promise<void>((resolve, reject) => {
    const complete = () => {
      target.clearTimeout(timeout)
      target.removeEventListener("afterprint", complete)
      resolve()
    }
    const timeout = target.setTimeout(complete, 30_000)
    target.addEventListener("afterprint", complete, { once: true })
    try {
      printReceiptWithTitle(receipt.dataset.printTitle || "Hóa đơn", target)
    } catch (error) {
      reject(error)
      complete()
    }
  })
}

export function InvoicePrint({
  invoice,
  paidAt,
  issuedAt,
  tableName,
  items,
  amounts,
  autoPrint,
  transfer,
  printedBy,
  printDocument = document,
}: {
  invoice: Invoice
  paidAt?: string
  issuedAt?: string
  tableName: string
  items: InvoiceLine[]
  amounts: InvoiceAmountRow[]
  autoPrint?: boolean
  transfer?: QrCodeResponse
  printedBy?: { fullName?: string } | null
  printDocument?: Document
}) {
  useEffect(() => {
    if (!autoPrint) return
    void requestInvoicePrint(invoice, printInvoiceReceipt).catch(() => {
      toast({ title: "Không gửi được lệnh in hóa đơn", variant: "danger" })
    })
  }, [autoPrint, invoice])

  const seller = transfer ? printedBy?.fullName?.trim() : invoice.eInvoiceIssuedByName?.trim()
  const printTitle = `${transfer ? "Phiếu tạm tính" : "Hóa đơn"} - ${invoice.invoiceNumber?.trim() || invoice.id}`

  return createPortal(
    <article
      id="invoice-print"
      className={transfer ? "invoice-print-prebill" : undefined}
      lang="vi"
      data-print-title={printTitle}
    >
      <header>
        <p>{invoice.branchName ?? "Nhà hàng"}</p>
        <h1>{transfer ? "Phiếu tạm tính" : "Hóa đơn thanh toán"}</h1>
        <p>Số hóa đơn {invoice.invoiceNumber}</p>
        <p>{transfer && issuedAt ? `${issuedAt} · ${tableName}` : tableName}</p>
        {!transfer && paidAt && <p>Thanh toán: {paidAt}</p>}
        {!transfer && issuedAt && <p>Phát hành: {issuedAt}</p>}
        {invoice.eInvoiceRef && <p>Mã tham chiếu {invoice.eInvoiceRef}</p>}
        <p>Nhân viên bán: {seller || "Chưa có thông tin"}</p>
      </header>

      <table aria-label="Các món tính tiền">
        <thead>
          <tr>
            <th scope="col">Đơn giá</th>
            <th scope="col">SL</th>
            <th scope="col">Thành tiền</th>
          </tr>
        </thead>
        {items.map((item) => (
          <tbody key={item.id}>
            <tr className="invoice-print-item-name">
              <td colSpan={3}>
                <strong>{item.name}</strong>
                {!!item.options?.length && (
                  <div>
                    {item.options
                      .map((option) =>
                        option.priceSnapshot > 0
                          ? `${option.optionItemName} (+${formatVnd(option.priceSnapshot)})`
                          : option.optionItemName,
                      )
                      .join(" · ")}
                  </div>
                )}
              </td>
            </tr>
            <tr className="invoice-print-item-prices">
              <td>
                {formatVnd(item.price)}
                {item.weightKg != null ? " / kg" : ""}
              </td>
              <td>
                {item.weightKg != null
                  ? `${item.weightKg.toLocaleString("vi-VN")} kg`
                  : item.quantity}
              </td>
              <td>{formatVnd(item.lineTotal)}</td>
            </tr>
          </tbody>
        ))}
      </table>

      <dl className="invoice-print-totals">
        {amounts.map(({ label, amount }) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{formatVnd(amount)}</dd>
          </div>
        ))}
        <div className="invoice-print-grand-total">
          <dt>Tổng cộng</dt>
          <dd>{formatVnd(invoice.grandTotal)}</dd>
        </div>
        {transfer && (
          <div>
            <dt>Còn phải chuyển</dt>
            <dd>{formatVnd(transfer.remainingAmount)}</dd>
          </div>
        )}
      </dl>
      {transfer && (
        <section className="invoice-print-transfer">
          <img src={transfer.qrImageUrl} alt="VietQR chuyển khoản cho phiếu tạm tính" />
          <p>
            {transfer.bankName} · {transfer.accountNo}
          </p>
          <p>{transfer.accountName}</p>
          <p>
            Nội dung chuyển khoản <strong>{transfer.transferContent}</strong>
          </p>
        </section>
      )}
    </article>,
    printDocument.body,
  )
}

export { invoicePrintCss }
