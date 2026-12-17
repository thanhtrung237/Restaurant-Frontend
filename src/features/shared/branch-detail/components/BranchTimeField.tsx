import { useState } from "react"
import { ChevronDown, Clock } from "lucide-react"
import { FormField } from "@/components/common/FormField"
import { Input } from "@/components/ui/input"
import { Popover, PopoverClose, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { cn } from "@/lib/utils"

interface BranchTimeFieldProps {
  id: string
  label: string
  value: string
  onChange: (time: string) => void
  quickTimes: readonly string[]
  disabled?: boolean
  error?: string
  helperText?: string
}

function formatTimeInput(text: string) {
  if (/^\d:\d{2}$/.test(text)) return `0${text}`
  const digits = text.replace(/\D/g, "").slice(0, 4)
  return digits.length > 2 ? `${digits.slice(0, 2)}:${digits.slice(2)}` : digits
}

export function BranchTimeField({
  id,
  label,
  value,
  onChange,
  quickTimes,
  disabled,
  error,
  helperText,
}: BranchTimeFieldProps) {
  const [blurred, setBlurred] = useState(false)
  const fieldError = blurred ? error : undefined
  const quickLabel = `Chọn nhanh ${label.toLowerCase()}`

  return (
    <FormField label={label} htmlFor={id} error={fieldError} helperText={helperText}>
      <div className="relative">
        <Input
          id={id}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          value={value}
          placeholder="HH:mm"
          disabled={disabled}
          error={Boolean(fieldError)}
          aria-invalid={Boolean(fieldError)}
          className="pr-14 tabular-nums"
          onChange={(event) => {
            setBlurred(false)
            onChange(formatTimeInput(event.target.value))
          }}
          onBlur={() => setBlurred(true)}
        />
        <Popover>
          <PopoverTrigger asChild>
            <button
              type="button"
              aria-label={quickLabel}
              disabled={disabled}
              className="absolute inset-y-0 right-0 flex w-12 items-center justify-center gap-0.5 rounded-r-md text-text-secondary hover:bg-surface-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-primary disabled:opacity-50"
            >
              <Clock aria-hidden="true" className="size-4" />
              <ChevronDown aria-hidden="true" className="size-3" />
            </button>
          </PopoverTrigger>
          <PopoverContent
            align="end"
            aria-label={quickLabel}
            className="pointer-events-auto z-[60] w-56 rounded-xl p-3"
          >
            <p className="mb-2 text-xs font-semibold text-text-secondary">Chọn giờ nhanh</p>
            <div className="grid grid-cols-3 gap-1.5">
              {quickTimes.map((time) => (
                <PopoverClose asChild key={time}>
                  <button
                    type="button"
                    aria-pressed={time === value}
                    className={cn(
                      "min-h-11 rounded-lg text-sm font-medium tabular-nums focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary",
                      time === value
                        ? "bg-brand-primary-subtle text-brand-primary"
                        : "bg-surface-muted text-text-primary hover:bg-brand-primary-subtle",
                    )}
                    onClick={() => onChange(time)}
                  >
                    {time}
                  </button>
                </PopoverClose>
              ))}
            </div>
          </PopoverContent>
        </Popover>
      </div>
    </FormField>
  )
}
