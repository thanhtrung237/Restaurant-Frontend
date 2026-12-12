import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import type { ReactNode } from "react"

export const splitLayoutClass =
  "min-h-0 flex-1 lg:grid lg:grid-cols-[minmax(0,1fr)_clamp(22.5rem,30%,27.5rem)] lg:grid-rows-[minmax(0,1fr)]"
export function displayTableName(name: string) {
  return name.charAt(0).toLocaleUpperCase("vi-VN") + name.slice(1)
}

export function FilterPill({
  active,
  count,
  onClick,
  children,
}: {
  active: boolean
  count: number
  onClick: () => void
  children: ReactNode
}) {
  return (
    <Button
      type="button"
      variant="outline"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "min-h-11 rounded-full border-border-default bg-surface-card px-3",
        active && "border-text-primary text-text-primary",
      )}
    >
      {children} <span className="tabular-nums">{count}</span>
    </Button>
  )
}
