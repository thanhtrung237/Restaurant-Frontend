import { useId, useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { InvoiceFilterSelect } from "./InvoiceFilterSelect"
import {
  ISSUANCE_FILTERS,
  TAKEAWAY_AREA,
  type AdvancedInvoiceFilters,
  type InvoiceLocation,
} from "./invoice-filters"

const ALL = ""

export function InvoiceAdvancedFilters({
  value,
  locations,
  onChange,
}: {
  value: AdvancedInvoiceFilters
  locations: InvoiceLocation[]
  onChange: (value: AdvancedInvoiceFilters) => void
}) {
  const tables = locations.find((location) => location.value === value.area)?.tables ?? []
  const ids = useId()
  const [amountDraft, setAmountDraft] = useState<{ base: string; min: string; max: string }>()
  const amountKey = JSON.stringify([value.min, value.max])
  const amount = amountDraft?.base === amountKey ? amountDraft : value
  const invalid = !!amount.min && !!amount.max && Number(amount.min) > Number(amount.max)

  function changeAmount(field: "min" | "max", raw: string) {
    const next = { min: amount.min, max: amount.max, [field]: raw.replace(/\D/g, "") }
    if (next[field] && !Number.isSafeInteger(Number(next[field]))) return
    setAmountDraft({ base: amountKey, ...next })
    if (next.min && next.max && Number(next.min) > Number(next.max)) return
    onChange({ ...value, ...next })
  }

  return (
    <>
      <InvoiceFilterSelect
        label="Khu vực"
        value={value.area || "*"}
        options={[
          { value: "*", label: "Tất cả" },
          ...locations.map(({ value, label }) => ({ value, label })),
          ...(value.area && !locations.some((area) => area.value === value.area)
            ? [{ value: value.area, label: "Đã chọn" }]
            : []),
        ]}
        onChange={(area) => onChange({ ...value, area: area === "*" ? ALL : area, table: "" })}
      />
      <InvoiceFilterSelect
        label="Bàn"
        value={value.table || "*"}
        disabled={!value.area || value.area === TAKEAWAY_AREA}
        options={[
          { value: "*", label: "Tất cả" },
          ...Array.from(new Set([...tables, ...(value.table ? [value.table] : [])]), (table) => ({
            value: table,
            label: table,
          })),
        ]}
        onChange={(table) => onChange({ ...value, table: table === "*" ? ALL : table })}
      />
      <InvoiceFilterSelect
        label="HĐĐT"
        value={value.issuance}
        options={Object.entries(ISSUANCE_FILTERS).map(([value, label]) => ({ value, label }))}
        onChange={(issuance) =>
          onChange({ ...value, issuance: issuance as AdvancedInvoiceFilters["issuance"] })
        }
      />
      <Popover
        onOpenChange={(open) => {
          if (!open) setAmountDraft(undefined)
        }}
      >
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            className="h-11 w-full rounded-xl border-border-default sm:w-auto"
          >
            Khoảng tiền
          </Button>
        </PopoverTrigger>
        <PopoverContent
          align="end"
          collisionPadding={8}
          aria-label="Khoảng tiền hóa đơn"
          className="max-w-[calc(100vw-1rem)] space-y-3"
        >
          {(["min", "max"] as const).map((field) => (
            <div key={field} className="space-y-1">
              <label htmlFor={ids + field} className="text-sm font-medium">
                {field === "min" ? "Từ số tiền" : "Đến số tiền"}
              </label>
              <Input
                id={ids + field}
                inputMode="numeric"
                className="h-11"
                value={amount[field]}
                aria-invalid={invalid || undefined}
                aria-describedby={invalid ? ids + "error" : undefined}
                onChange={(event) => changeAmount(field, event.target.value)}
              />
            </div>
          ))}
          {invalid && (
            <p id={ids + "error"} role="alert" className="text-sm text-status-danger">
              Số tiền tối đa phải lớn hơn hoặc bằng số tiền tối thiểu.
            </p>
          )}
        </PopoverContent>
      </Popover>
    </>
  )
}
