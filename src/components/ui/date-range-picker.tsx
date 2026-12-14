import { useState } from "react"
import { CalendarDays, ChevronDown } from "lucide-react"
import type { DateRange } from "react-day-picker"
import { Button } from "@/components/ui/button"
import { PickerCalendar } from "@/components/ui/calendar"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { cn } from "@/lib/utils"
import {
  calendarDate,
  calendarDateKey,
  calendarRangeLabel,
  DATE_RANGE_PRESETS,
  getPresetRange,
  type CalendarDateRange,
} from "@/lib/calendar-range"

type DateRangePickerProps = {
  range: CalendarDateRange | null
  today: string
  triggerPrefix?: string
  label: string
  dialogLabel: string
  align?: "start" | "end"
  className?: string
  showYearPresets?: boolean
} & (
  | { onApply: (range: CalendarDateRange) => void; onChange?: never }
  | { onApply?: never; onChange: (range: CalendarDateRange | null) => void }
)

export function DateRangePicker({
  range,
  today,
  onApply,
  onChange,
  triggerPrefix,
  label,
  dialogLabel,
  align = "start",
  className,
  showYearPresets = false,
}: DateRangePickerProps) {
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState<DateRange>()
  const [month, setMonth] = useState(() => calendarDate(today))
  const currentDay = calendarDate(today)
  const rangeLabel = calendarRangeLabel(range)
  const presets = DATE_RANGE_PRESETS.filter(
    (preset) => showYearPresets || !("yearPreset" in preset),
  )

  function handleOpenChange(next: boolean) {
    if (next) {
      setDraft(range ? { from: calendarDate(range.from), to: calendarDate(range.to) } : undefined)
      setMonth(calendarDate(range?.to ?? today))
    }
    setOpen(next)
  }

  function applyRange() {
    if (!draft?.from) return
    onApply?.({ from: calendarDateKey(draft.from), to: calendarDateKey(draft.to ?? draft.from) })
    setOpen(false)
  }

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          aria-label={`${label} · ${rangeLabel}`}
          className={cn(
            "h-10 max-w-full justify-start gap-2 rounded-xl border-border-default px-3 text-text-primary",
            className,
          )}
        >
          {triggerPrefix ? (
            <span className="shrink-0 font-normal text-text-secondary">{triggerPrefix}</span>
          ) : (
            <CalendarDays className="text-brand-primary" aria-hidden="true" />
          )}
          <span className="min-w-0 truncate">{rangeLabel}</span>
          <ChevronDown className="ml-auto text-text-secondary" aria-hidden="true" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align={align}
        side="bottom"
        sideOffset={6}
        collisionPadding={8}
        aria-label={dialogLabel}
        className="w-[390px] max-w-[calc(100vw-1rem)] rounded-card border-border-default bg-surface-card p-3 text-text-primary sm:p-4"
      >
        <p className="mb-2 text-xs font-semibold text-text-secondary">Chọn nhanh khoảng ngày</p>
        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
          {onChange && (
            <button
              type="button"
              className="min-h-11 rounded-lg bg-surface-muted px-2 text-xs font-semibold text-text-secondary focus-visible:outline-2 focus-visible:outline-ring"
              onClick={() => {
                onChange(null)
                setOpen(false)
              }}
            >
              Tất cả ngày
            </button>
          )}
          {presets.map((preset) => {
            const { from, to } = getPresetRange(preset, today)
            const selected =
              draft?.from &&
              draft.to &&
              calendarDateKey(draft.from) === from &&
              calendarDateKey(draft.to) === to
            return (
              <button
                type="button"
                key={preset.key}
                aria-pressed={!!selected}
                className={cn(
                  "min-h-8 rounded-lg px-2 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-brand-primary",
                  onChange && "min-h-11",
                  selected
                    ? "bg-brand-primary text-text-on-brand"
                    : "bg-surface-muted text-text-secondary",
                )}
                onClick={() => {
                  if (onChange) {
                    onChange({ from, to })
                    setOpen(false)
                    return
                  }
                  setDraft({ from: calendarDate(from), to: calendarDate(to) })
                  setMonth(calendarDate(to))
                }}
              >
                {preset.label}
              </button>
            )
          })}
          <button
            type="button"
            className={cn(
              "min-h-8 rounded-lg bg-surface-muted px-2 text-xs font-semibold text-text-secondary focus-visible:outline-2 focus-visible:outline-brand-primary",
              onChange && "min-h-11",
            )}
            onClick={() => setDraft(undefined)}
          >
            Tùy chỉnh
          </button>
        </div>
        <PickerCalendar
          mode="range"
          min={onChange ? 0 : 1}
          resetOnSelect
          today={currentDay}
          selected={draft}
          onSelect={(next) => {
            setDraft(next)
            if (onChange && next?.from && next.to) {
              onChange({ from: calendarDateKey(next.from), to: calendarDateKey(next.to) })
              setOpen(false)
            }
          }}
          month={month}
          onMonthChange={setMonth}
          disabled={{ after: currentDay }}
          startMonth={calendarDate(`${currentDay.getFullYear() - 99}-01-01`)}
          endMonth={currentDay}
          className={cn(
            "mt-3 w-full border-t border-border-default px-0 pb-2",
            onChange && "[&_button]:min-h-11 [&_select]:min-h-11 sm:[&_button]:min-w-11",
          )}
        />
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border-default pt-3">
          <p aria-live="polite" className="text-xs text-text-secondary">
            {onChange && draft?.from && !draft.to
              ? "Chọn ngày kết thúc"
              : draft?.from
                ? calendarRangeLabel({
                    from: calendarDateKey(draft.from),
                    to: calendarDateKey(draft.to ?? draft.from),
                  })
                : "Chọn ngày bắt đầu và kết thúc"}
          </p>
          {!onChange && (
            <div className="ml-auto flex gap-2">
              <Button type="button" size="sm" variant="outline" onClick={() => setOpen(false)}>
                Hủy
              </Button>
              <Button type="button" size="sm" disabled={!draft?.from} onClick={applyRange}>
                Áp dụng
              </Button>
            </div>
          )}
        </div>
      </PopoverContent>
    </Popover>
  )
}
