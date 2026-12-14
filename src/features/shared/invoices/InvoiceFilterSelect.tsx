import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { cn } from "@/lib/utils"

export function InvoiceFilterSelect({
  label,
  value,
  options,
  onChange,
  disabled,
  className,
}: {
  label: string
  value: string
  options: { value: string; label: string }[]
  onChange?: (value: string) => void
  disabled?: boolean
  className?: string
}) {
  return (
    <div className={cn("min-w-0", className)}>
      <Select value={value} onValueChange={onChange} disabled={disabled}>
        <SelectTrigger
          aria-label={label}
          className="w-full rounded-xl border-border-default bg-surface-card data-[size=default]:h-11 disabled:opacity-100"
        >
          <span className="flex min-w-0 items-center gap-2">
            <span className="shrink-0 text-text-secondary">{label}</span>
            <SelectValue />
          </span>
        </SelectTrigger>
        <SelectContent
          position="popper"
          side="bottom"
          align="start"
          className="w-max min-w-(--radix-select-trigger-width) max-w-[calc(100vw-1rem)] overscroll-contain"
        >
          {options.map((option) => (
            <SelectItem
              key={option.value}
              value={option.value}
              className="min-h-11 whitespace-normal break-words"
            >
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}
