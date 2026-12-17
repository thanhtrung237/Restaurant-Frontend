import * as React from "react"
import { CalendarCheck, Minus, Plus, AlertTriangle } from "lucide-react"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { FormField } from "@/components/common/FormField"
import { DatePicker } from "@/components/ui/date-picker"
import { Input } from "@/components/ui/input"
import { useToast } from "@/hooks/use-toast"
import { vietnamTimestamp } from "@/lib/calendar-range"
import { getErrorMessage } from "@/lib/http"
import { useReserveTableSession } from "@/features/shared/floor-ops/api"
import { BranchTimeField } from "@/features/shared/branch-detail/components/BranchTimeField"
import type { DiningTable } from "@/types/models"

interface ReservationModalProps {
  isOpen: boolean
  /** Danh sách bàn CÓ THỂ đặt (đã lọc bàn trống ở nơi gọi). */
  availableTables: DiningTable[]
  /** Bàn chọn sẵn khi mở modal từ một thẻ bàn cụ thể. */
  defaultTableId?: number
  onClose: () => void
  /**
   * Số phút giữ chỗ sau giờ hẹn, lấy từ cấu hình chi nhánh (BR-29, mặc định 15).
   * Dùng để hiển thị cảnh báo thông tin cho nhân viên.
   */
  holdMinutes?: number
}

function toLocalInputValue(date: Date): string {
  const { day, time } = vietnamTimestamp(date)
  return `${day}T${time}`
}

/**
 * Giới hạn giờ hẹn tối đa trong ngày hôm nay lúc 23:59.
 * Phù hợp với hướng 1 (BR-29): đặt bàn là công cụ giữ chỗ GẦN GIỜ,
 * không phải lịch đặt theo ngày. Bàn bị khoá ngay khi đặt nên không
 * nên cho đặt quá ngày.
 */
function getTodayEndOfDay(): string {
  return `${vietnamTimestamp(new Date()).day}T23:59`
}

/**
 * Cảnh báo khi giờ hẹn quá xa so với hiện tại (> 2 tiếng).
 * Bàn bị khoá ngay từ lúc đặt nên nhân viên cần biết điều này.
 */
const FAR_AHEAD_THRESHOLD_MINUTES = 120
const reservationPhonePattern = /^(?:0[0-9]{9,10}|\+[1-9][0-9]{7,14})$/
const reservationPhoneError =
  "Nhập số điện thoại bắt đầu bằng 0 (10–11 chữ số) hoặc có mã quốc tế (dấu +)."

/**
 * Modal "Đặt bàn trước" (FR-TBL-03).
 *
 * Phù hợp hướng 1 (BR-29): công cụ giữ chỗ GẦN GIỜ cho nhà hàng.
 * - Chỉ cho đặt trong ngày hôm nay (max 23:59) vì bàn bị khoá ngay khi đặt.
 * - Cảnh báo nếu giờ hẹn > 2 tiếng tới để nhân viên cân nhắc.
 * - Hiển thị rõ thời gian giữ chỗ sau giờ hẹn để nhân viên thông báo cho khách.
 */
export function ReservationModal({
  isOpen,
  availableTables,
  defaultTableId,
  onClose,
  holdMinutes = 15,
}: ReservationModalProps) {
  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        showCloseButton={false}
        className="w-full max-w-md rounded-2xl border border-border-default/60 bg-surface-card p-6 shadow-xl sm:max-w-md gap-0"
      >
        <ReservationForm
          availableTables={availableTables}
          defaultTableId={defaultTableId}
          onClose={onClose}
          holdMinutes={holdMinutes}
        />
      </DialogContent>
    </Dialog>
  )
}

function ReservationForm({
  availableTables,
  defaultTableId,
  onClose,
  holdMinutes = 15,
}: Omit<ReservationModalProps, "isOpen">) {
  const { toast } = useToast()
  const reserveMutation = useReserveTableSession()

  const [maxTime] = React.useState(() => getTodayEndOfDay())

  const [tableId, setTableId] = React.useState<number | undefined>(
    () => defaultTableId ?? availableTables[0]?.id,
  )
  const [customerName, setCustomerName] = React.useState("")
  const [customerPhone, setCustomerPhone] = React.useState("")
  const [reservationTime, setReservationTime] = React.useState(() => {
    const inOneHour = toLocalInputValue(new Date(Date.now() + 60 * 60 * 1000))
    return inOneHour > maxTime ? maxTime : inOneHour
  })
  const [guestCount, setGuestCount] = React.useState(() =>
    availableTables.find((table) => table.id === tableId)?.capacity === 1 ? 1 : 2,
  )
  const [note, setNote] = React.useState("")
  const [error, setError] = React.useState<string | null>(null)

  const selectedTable = availableTables.find((t) => t.id === tableId)
  const [reservationDay, reservationHour = ""] = reservationTime.split("T")
  const today = vietnamTimestamp(new Date()).day
  const quarterHour = 15 * 60_000
  const currentQuarter = Math.floor(Date.now() / quarterHour) * quarterHour
  const quickTimes = Array.from({ length: 9 }, (_, index) =>
    toLocalInputValue(new Date(currentQuarter + (index + 1) * quarterHour)),
  )
    .filter((time) => time.startsWith(`${today}T`))
    .map((time) => time.slice(11))
  const capacity = selectedTable?.capacity
  const atCapacity = capacity != null && capacity > 0 && guestCount >= capacity

  // Tính số phút từ bây giờ đến giờ hẹn để hiện cảnh báo
  const minutesUntilReservation = React.useMemo(() => {
    if (!reservationTime) return 0
    return Math.round((Date.parse(`${reservationTime}+07:00`) - Date.now()) / 60_000)
  }, [reservationTime])

  const showFarAheadWarning = minutesUntilReservation > FAR_AHEAD_THRESHOLD_MINUTES

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (reserveMutation.isPending) return
    setError(null)

    if (!selectedTable) {
      setError("Vui lòng chọn một bàn trống để đặt.")
      return
    }
    if (!customerName.trim()) {
      setError("Vui lòng nhập tên khách đặt bàn.")
      return
    }
    if (!customerPhone.trim()) {
      setError("Vui lòng nhập số điện thoại khách.")
      return
    }
    if (!reservationPhonePattern.test(customerPhone.trim())) {
      setError(reservationPhoneError)
      return
    }
    if (
      !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(reservationHour) ||
      !Number.isFinite(Date.parse(`${reservationTime}+07:00`))
    ) {
      setError("Vui lòng chọn giờ hẹn hợp lệ.")
      return
    }
    if (reservationTime.slice(0, 10) !== vietnamTimestamp(new Date()).day) {
      setError("Chỉ có thể đặt bàn trong ngày hôm nay.")
      return
    }
    if (Date.parse(`${reservationTime}+07:00`) <= Date.now()) {
      setError("Giờ hẹn phải ở tương lai.")
      return
    }
    if (capacity != null && capacity > 0 && guestCount > capacity) {
      setError(`Số khách vượt quá sức chứa của bàn (${capacity} chỗ).`)
      return
    }

    try {
      await reserveMutation.mutateAsync({
        tableId: selectedTable.id,
        reservationName: customerName.trim(),
        reservationPhone: customerPhone.trim(),
        reservationTime,
        guestCount,
        reservationNote: note.trim() || undefined,
      })
      toast({
        title: "Đã đặt bàn",
        description: `${selectedTable.name} · ${customerName.trim()} · ${reservationTime.slice(11, 16)}`,
        variant: "success",
      })
      onClose()
    } catch (err) {
      setError(getErrorMessage(err))
    }
  }

  return (
    <form noValidate onSubmit={handleSubmit} className="space-y-6">
      <DialogHeader className="gap-1 text-left">
        <DialogTitle className="flex items-center gap-2 text-xl font-bold text-text-primary">
          <CalendarCheck className="size-5 text-brand-primary" />
          Đặt bàn trước
        </DialogTitle>
        <DialogDescription className="text-sm font-normal text-text-secondary">
          Giữ chỗ cho khách trong ngày hôm nay. Bàn bị khoá ngay từ lúc đặt và tự giải phóng sau{" "}
          {holdMinutes} phút kể từ giờ hẹn nếu khách chưa đến.
        </DialogDescription>
      </DialogHeader>

      <div className="space-y-4">
        {/* Chọn bàn */}
        <div className="space-y-2">
          <label
            htmlFor="reservation-table"
            className="block text-sm font-semibold text-text-primary"
          >
            Bàn <span className="text-status-danger">*</span>
          </label>
          {availableTables.length === 0 ? (
            <p className="rounded-lg bg-surface-muted px-3 py-2.5 text-sm text-text-tertiary">
              Không còn bàn trống để đặt trước.
            </p>
          ) : (
            <select
              id="reservation-table"
              value={tableId ?? ""}
              onChange={(e) => {
                setTableId(Number(e.target.value))
                setError(null)
              }}
              className="h-11 w-full rounded-lg border border-border-strong/80 bg-surface-card px-3 text-sm text-text-primary outline-none focus-visible:ring-2 focus-visible:ring-brand-primary/30"
            >
              {availableTables.map((table) => (
                <option key={table.id} value={table.id}>
                  {table.name}
                  {table.capacity ? ` · ${table.capacity} chỗ` : ""}
                </option>
              ))}
            </select>
          )}
        </div>

        {/* Tên + SĐT khách */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <label
              htmlFor="reservation-name"
              className="block text-sm font-semibold text-text-primary"
            >
              Tên khách <span className="text-status-danger">*</span>
            </label>
            <Input
              id="reservation-name"
              value={customerName}
              onChange={(e) => {
                setCustomerName(e.target.value)
                setError(null)
              }}
              maxLength={200}
              placeholder="VD: Anh Minh"
              className="h-11 rounded-lg border-border-strong/80 text-sm"
            />
          </div>
          <div className="space-y-2">
            <label
              htmlFor="reservation-phone"
              className="block text-sm font-semibold text-text-primary"
            >
              Số điện thoại <span className="text-status-danger">*</span>
            </label>
            <Input
              id="reservation-phone"
              type="tel"
              inputMode="tel"
              value={customerPhone}
              onChange={(e) => {
                setCustomerPhone(e.target.value)
                setError(null)
              }}
              maxLength={20}
              placeholder="09xxxxxxxx"
              className="h-11 rounded-lg border-border-strong/80 text-sm"
            />
          </div>
        </div>

        {/* Ngày và giờ hẹn */}
        <div className="space-y-2">
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Ngày hẹn" htmlFor="reservation-day" required>
              <DatePicker
                id="reservation-day"
                label="Ngày hẹn"
                value={reservationDay}
                minDate={today}
                maxDate={today}
                disabled={reserveMutation.isPending}
                onChange={(day) => {
                  setReservationTime(`${day}T${reservationHour}`)
                  setError(null)
                }}
                required
              />
            </FormField>
            <BranchTimeField
              id="reservation-time"
              label="Giờ hẹn"
              value={reservationHour}
              quickTimes={quickTimes}
              disabled={reserveMutation.isPending}
              onChange={(time) => {
                setReservationTime(`${reservationDay}T${time}`)
                setError(null)
              }}
            />
          </div>
          {/* Cảnh báo khi giờ hẹn quá xa — bàn bị khoá ngay từ lúc đặt */}
          {showFarAheadWarning ? (
            <div className="flex items-start gap-2 rounded-lg border border-status-warning/30 bg-status-warning-subtle px-3 py-2.5">
              <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-status-warning" />
              <p className="text-xs text-status-warning">
                Bàn sẽ bị khoá ngay bây giờ trong khoảng{" "}
                <span className="font-semibold">
                  {Math.round(minutesUntilReservation / 60)} tiếng
                </span>
                . Cân nhắc đặt gần giờ khách đến hơn để không lãng phí công suất bàn.
              </p>
            </div>
          ) : null}
        </div>

        {/* Số khách dự kiến */}
        <div className="space-y-2">
          <span className="block text-sm font-semibold text-text-primary">Số khách dự kiến</span>
          <div className="inline-flex items-center gap-3">
            <button
              type="button"
              onClick={() => {
                setGuestCount((n) => Math.max(1, n - 1))
                setError(null)
              }}
              disabled={guestCount <= 1}
              aria-label="Giảm số khách"
              className="flex size-7 items-center justify-center rounded-md border border-border-strong bg-surface-card text-text-secondary transition-colors hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Minus className="size-3.5" strokeWidth={2.5} />
            </button>
            <span className="min-w-6 text-center text-base font-bold text-text-primary">
              {guestCount}
            </span>
            <button
              type="button"
              onClick={() => {
                setGuestCount((n) => n + 1)
                setError(null)
              }}
              disabled={atCapacity}
              aria-label="Tăng số khách"
              className="flex size-7 items-center justify-center rounded-md border border-brand-primary/40 bg-brand-primary-subtle font-bold text-brand-primary transition-colors hover:border-brand-primary hover:bg-brand-primary-subtle/80 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Plus className="size-3.5" strokeWidth={3} />
            </button>
          </div>
        </div>

        {/* Ghi chú */}
        <div className="space-y-2">
          <label
            htmlFor="reservation-note"
            className="block text-sm font-semibold text-text-primary"
          >
            Ghi chú (tuỳ chọn)
          </label>
          <Input
            id="reservation-note"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={500}
            placeholder="VD: Sinh nhật, cần ghế trẻ em"
            className="h-11 rounded-lg border-border-strong/80 text-sm"
          />
        </div>

        {error ? (
          <p
            role="alert"
            className="rounded-lg border border-status-danger/20 bg-status-danger-subtle px-3 py-2.5 text-sm font-medium text-status-danger"
          >
            {error}
          </p>
        ) : null}

        <div className="flex items-center justify-between border-t border-border-default/60 pt-4">
          <span className="text-sm text-text-secondary">Bàn sẽ chuyển sang trạng thái</span>
          <span className="inline-flex items-center gap-1.5 rounded-pill border border-[#7F56D9]/40 bg-[#FAF8FF] px-2.5 py-1 text-xs font-semibold text-[#6941C6]">
            <span className="size-1.5 rounded-full bg-[#7F56D9]" />
            Đặt trước
          </span>
        </div>
      </div>

      <div className="flex items-center justify-end gap-3 pt-2">
        <Button type="button" variant="outline" onClick={onClose}>
          Huỷ
        </Button>
        <Button type="submit" disabled={reserveMutation.isPending || availableTables.length === 0}>
          {reserveMutation.isPending ? "Đang lưu..." : "Xác nhận đặt bàn"}
        </Button>
      </div>
    </form>
  )
}
