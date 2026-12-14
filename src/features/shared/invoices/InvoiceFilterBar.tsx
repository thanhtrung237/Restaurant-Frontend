import { useEffect, useEffectEvent, useState } from "react"
import { Search, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { DateRangePicker } from "@/components/ui/date-range-picker"
import { calendarRangeLabel } from "@/lib/calendar-range"
import { cn } from "@/lib/utils"
import { formatCurrency } from "@/lib/format"
import { InvoiceAdvancedFilters } from "./InvoiceAdvancedFilters"
import {
  ISSUANCE_FILTERS,
  PAYMENT_FILTERS,
  type InvoiceFiltersValue,
  type InvoiceLocation,
  type PaymentFilter,
} from "./invoice-filters"

interface InvoiceFilterBarProps {
  filters: InvoiceFiltersValue
  counts?: Record<PaymentFilter, number>
  today: string
  locations: InvoiceLocation[]
  branchFilter?: { label: string; remove: () => void }
  onChange: (next: InvoiceFiltersValue) => void
  onReset: () => void
}

export function InvoiceFilterBar({
  filters,
  counts,
  today,
  locations,
  branchFilter,
  onChange,
  onReset,
}: InvoiceFilterBarProps) {
  const { advanced, range, search, status } = filters
  const [draft, setDraft] = useState<{ applied: string; value: string }>()
  const searchInput = draft?.applied === search ? draft.value : search
  const nextSearch = searchInput.trim()
  const applySearch = useEffectEvent((value: string) => onChange({ ...filters, search: value }))

  useEffect(() => {
    if (nextSearch === search) return
    const timer = window.setTimeout(() => applySearch(nextSearch), 300)
    return () => window.clearTimeout(timer)
  }, [nextSearch, search])

  function clearSearch() {
    setDraft(undefined)
    onChange({ ...filters, search: "" })
  }

  const chips = [
    branchFilter && { id: "branch", ...branchFilter },
    range && {
      id: "date",
      label: `Thời gian: ${calendarRangeLabel(range)}`,
      remove: () => onChange({ ...filters, range: null }),
    },
    status !== "ALL" && {
      id: "status",
      label: PAYMENT_FILTERS.find(({ value }) => value === status)?.label,
      remove: () => onChange({ ...filters, status: "ALL" }),
    },
    search && { id: "search", label: `Tìm: ${search}`, remove: clearSearch },
    advanced.area && {
      id: "area",
      label: `Khu vực: ${locations.find((location) => location.value === advanced.area)?.label ?? "Đã chọn"}`,
      remove: () => onChange({ ...filters, advanced: { ...advanced, area: "", table: "" } }),
    },
    advanced.table && {
      id: "table",
      label: `Bàn: ${advanced.table}`,
      remove: () => onChange({ ...filters, advanced: { ...advanced, table: "" } }),
    },
    advanced.issuance !== "all" && {
      id: "issuance",
      label: `HĐĐT: ${ISSUANCE_FILTERS[advanced.issuance]}`,
      remove: () => onChange({ ...filters, advanced: { ...advanced, issuance: "all" } }),
    },
    advanced.min && {
      id: "min",
      label: `Từ ${formatCurrency(advanced.min)}`,
      remove: () => onChange({ ...filters, advanced: { ...advanced, min: "" } }),
    },
    advanced.max && {
      id: "max",
      label: `Đến ${formatCurrency(advanced.max)}`,
      remove: () => onChange({ ...filters, advanced: { ...advanced, max: "" } }),
    },
  ]

  return (
    <section aria-label="Bộ lọc hóa đơn" className="min-w-0 space-y-3 px-3 pt-2 pb-4 sm:px-5">
      <div
        role="group"
        aria-label="Trạng thái thanh toán"
        className="flex min-w-0 flex-wrap gap-x-1 border-b border-border-default"
      >
        {PAYMENT_FILTERS.map(({ value, label }) => (
          <button
            key={value}
            type="button"
            aria-pressed={status === value}
            onClick={() => onChange({ ...filters, status: value })}
            className={cn(
              "inline-flex min-h-11 items-center gap-1.5 whitespace-nowrap border-b-2 border-transparent px-3 text-sm font-semibold focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
              status === value
                ? "border-brand-primary text-brand-primary"
                : "text-text-secondary hover:text-text-primary",
            )}
          >
            {label}
            {counts && (
              <span className="rounded-pill bg-surface-muted px-1.5 py-0.5 text-xs text-text-secondary tabular-nums">
                {counts[value].toLocaleString("vi-VN")}
              </span>
            )}
          </button>
        ))}
      </div>

      <div className="grid min-w-0 grid-cols-2 items-center gap-2 sm:flex sm:flex-wrap">
        <div
          role="search"
          className="col-span-2 flex h-11 min-w-0 items-center rounded-xl border border-border-default bg-surface-card focus-within:ring-2 focus-within:ring-ring sm:flex-1 sm:basis-56"
        >
          <Search className="mx-3 size-4 shrink-0 text-text-secondary" aria-hidden="true" />
          <input
            type="text"
            aria-label="Tìm theo số hóa đơn, tên bàn hoặc nhân viên"
            placeholder="Tìm số hóa đơn, tên bàn, nhân viên"
            className="h-full w-full min-w-0 bg-transparent pr-2 text-sm text-text-primary outline-none placeholder:text-text-secondary"
            value={searchInput}
            onChange={(event) => setDraft({ applied: search, value: event.target.value })}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                onChange({ ...filters, search: event.currentTarget.value.trim() })
              }
            }}
          />
          {searchInput && (
            <button
              type="button"
              aria-label="Xóa từ khóa tìm kiếm"
              className="grid size-11 shrink-0 place-items-center rounded-xl text-text-secondary focus-visible:outline-2 focus-visible:outline-ring"
              onClick={clearSearch}
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          )}
        </div>
        <DateRangePicker
          label="Chọn khoảng ngày hóa đơn"
          dialogLabel="Khoảng ngày hóa đơn"
          today={today}
          range={range}
          triggerPrefix="Thời gian"
          className="col-span-2 h-11 sm:w-auto"
          onChange={(next) => onChange({ ...filters, range: next })}
        />
        <InvoiceAdvancedFilters
          value={advanced}
          locations={locations}
          onChange={(next) => onChange({ ...filters, advanced: next })}
        />
      </div>

      {chips.some(Boolean) && (
        <div
          aria-label="Bộ lọc đang áp dụng"
          role="group"
          className="flex min-w-0 flex-wrap items-center gap-x-2 text-sm"
        >
          <span className="text-text-secondary">Đang lọc:</span>
          {chips.map(
            (chip) =>
              chip && (
                <button
                  key={chip.id}
                  type="button"
                  aria-label={`Bỏ lọc ${chip.label}`}
                  onClick={chip.remove}
                  className="group flex min-h-11 max-w-full items-center rounded-xl focus-visible:outline-2 focus-visible:outline-ring"
                >
                  <span className="flex min-w-0 items-center gap-1.5 rounded-pill bg-brand-primary-subtle text-brand-primary-hover px-2.5 py-1 text-xs font-medium group-hover:underline">
                    <span className="truncate">{chip.label}</span>
                    <X className="size-3 shrink-0" aria-hidden="true" />
                  </span>
                </button>
              ),
          )}
          <Button type="button" variant="link" className="min-h-11 px-1" onClick={onReset}>
            Xóa bộ lọc
          </Button>
        </div>
      )}
    </section>
  )
}
