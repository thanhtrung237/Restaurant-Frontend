import { ChevronLeft } from "lucide-react"
import { StatusBadge } from "@/components/common/StatusBadge"
import { Button } from "@/components/ui/button"
import type { TableSession } from "@/types/models"

export function CheckoutHeader({
  session,
  tableName,
  cashierName,
  onBack,
}: {
  session: TableSession
  tableName: string
  cashierName: string
  onBack: () => void
}) {
  return (
    <header className="hidden items-center justify-between gap-5 border-b border-border-default bg-surface-card px-6 py-6 sm:px-8 md:flex">
      <div className="min-w-0">
        <Button
          type="button"
          variant="outline"
          className="mb-3 min-h-11 gap-2 px-3 text-base font-semibold text-text-primary"
          onClick={onBack}
        >
          <ChevronLeft aria-hidden="true" className="size-5" />
          Quay lại
        </Button>
        <h1 className="text-2xl font-bold tracking-tight text-text-primary wrap-anywhere">
          {tableName} · {session.takeaway ? "Thanh toán" : "Chốt bàn"}
        </h1>
        <p className="mt-2 text-sm text-text-secondary">
          {session.guestCount || 0} khách · Phiên #{session.id} · Thu ngân: {cashierName}
        </p>
      </div>
      <StatusBadge type="tableSession" status={session.status} />
    </header>
  )
}
