import type { Invoice } from "@/types/models"

export function isFullyPaidByVerifiedTransfer(invoice?: Invoice | null): invoice is Invoice {
  return (
    !!invoice &&
    (invoice.status === "PAID" || invoice.status === "ISSUED") &&
    invoice.totalPaid === invoice.grandTotal &&
    !!invoice.payments?.some(
      (payment) => payment.method === "BANK_TRANSFER" && payment.bankVerified === true,
    )
  )
}
