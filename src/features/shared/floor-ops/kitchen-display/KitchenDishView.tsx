import { Fragment, useState } from "react"
import { ChevronDown, Scale } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { formatDuration, kitchenWaitTone } from "@/lib/format-duration"
import { formatWeight } from "@/lib/weight"
import { countPortions, groupIdenticalDishes, type KDSTicketItem } from "./kitchen-items"
import { groupItems } from "./BatchReviewDialog"

interface KitchenDishViewProps {
  items: KDSTicketItem[]
  newestFirst: boolean
  onReview?: (items: KDSTicketItem[], trigger: HTMLButtonElement) => void
  onServe?: (items: KDSTicketItem[], trigger: HTMLButtonElement) => void
  onWeigh?: (item: KDSTicketItem) => void
}

export function KitchenDishView({
  items,
  newestFirst,
  onReview,
  onServe,
  onWeigh,
}: KitchenDishViewProps) {
  const [expanded, setExpanded] = useState<Set<number>>(new Set())
  const byDish = new Map<number, KDSTicketItem[]>()
  for (const item of items) {
    const group = byDish.get(item.dishId)
    if (group) group.push(item)
    else byDish.set(item.dishId, [item])
  }
  const dishes = [...byDish.values()]
    .map((lines) => ({
      lines,
      first: lines[0],
      pending: lines.filter((item) => item.status === "PENDING"),
      weighing: lines.filter((item) => item.requiresWeighing),
      cooking: lines.filter((item) => item.column === "COOKING"),
      oldest: Math.max(...lines.map((item) => item.minutesAgo)),
      tableCount: new Set(lines.map((item) => item.tableSessionId)).size,
    }))
    .sort((a, b) => (newestFirst ? a.oldest - b.oldest : b.oldest - a.oldest))

  function toggle(dishId: number) {
    setExpanded((previous) => {
      const next = new Set(previous)
      if (next.has(dishId)) next.delete(dishId)
      else next.add(dishId)
      return next
    })
  }

  return (
    <section
      aria-label="Tổng hợp món cần chế biến"
      className="overflow-hidden rounded-card border border-border-default bg-surface-card"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-default px-4 py-3">
        <h2 className="font-bold text-text-primary">Tổng hợp món cần chế biến</h2>
        <span className="text-sm text-text-secondary">
          {dishes.length} món · {countPortions(items)} phần
        </span>
      </div>
      <div className="divide-y divide-border-default">
        {dishes.map(({ first, lines, pending, weighing, cooking, oldest, tableCount }) => {
          const open = expanded.has(first.dishId)
          const variants = groupIdenticalDishes(lines)
          const pendingCount = countPortions(pending)
          return (
            <article key={first.dishId} aria-label={first.dishName}>
              <div className="grid gap-3 p-4 lg:grid-cols-[minmax(12rem,1.5fr)_minmax(8rem,1fr)_minmax(8rem,1fr)_minmax(11rem,auto)] lg:items-center">
                <button
                  type="button"
                  aria-expanded={open}
                  onClick={() => toggle(first.dishId)}
                  className="flex min-h-11 min-w-0 items-center gap-2 text-left"
                >
                  <ChevronDown
                    aria-hidden="true"
                    className={cn(
                      "size-4 shrink-0 text-text-secondary transition-transform",
                      open && "rotate-180",
                    )}
                  />
                  <span className="min-w-0">
                    <span className="block break-words text-base font-bold text-text-primary">
                      {first.dishName}
                    </span>
                    <span className="block text-xs text-text-secondary">
                      {tableCount} bàn/đơn mang về · {variants.length} nhóm chế biến
                    </span>
                    <span
                      className={cn(
                        "text-xs font-semibold",
                        {
                          normal: "text-emerald-800",
                          warning: "text-amber-800",
                          danger: "text-red-800",
                        }[kitchenWaitTone(oldest)],
                      )}
                    >
                      Chờ lâu nhất {formatDuration(oldest)}
                    </span>
                  </span>
                </button>
                <div className="grid grid-cols-2 gap-2 lg:contents">
                  <div className="rounded-lg bg-blue-50 px-3 py-2 text-blue-900">
                    <p className="text-xs font-medium">Chờ xác nhận</p>
                    <p className="text-xl font-bold tabular-nums">
                      {pendingCount} <span className="text-xs font-medium">phần</span>
                    </p>
                    {weighing.length > 0 && (
                      <p className="text-xs text-amber-900">
                        {countPortions(weighing)} phần cần cân
                      </p>
                    )}
                  </div>
                  <div className="rounded-lg bg-amber-50 px-3 py-2 text-amber-950">
                    <p className="text-xs font-medium">Đang chế biến</p>
                    <p className="text-xl font-bold tabular-nums">
                      {countPortions(cooking)} <span className="text-xs font-medium">phần</span>
                    </p>
                  </div>
                </div>
                {pendingCount > 0 && onReview ? (
                  <Button
                    type="button"
                    className="min-h-11 bg-blue-700 hover:bg-blue-800"
                    onClick={(event) => onReview(pending, event.currentTarget)}
                  >
                    Xác nhận {pendingCount} phần
                  </Button>
                ) : (
                  <Button type="button" variant="outline" onClick={() => toggle(first.dishId)}>
                    {open ? "Thu gọn" : "Xem chi tiết"}
                  </Button>
                )}
              </div>
              {open && (
                <div className="space-y-3 border-t border-border-default bg-surface-page p-3 sm:p-4">
                  {variants.map((variant) => {
                    const item = variant[0]
                    const label =
                      [
                        item.options?.map((option) => option.optionItemName).join(" · "),
                        item.note && `Ghi chú: ${item.note}`,
                        item.isTakeAway && "Mang về",
                        item.weightKg != null && formatWeight(item.weightKg),
                        item.requiresWeighing && "Cần nhập số cân",
                      ]
                        .filter(Boolean)
                        .join(" · ") || "Thông thường"
                    return (
                      <div
                        key={item.id}
                        className="rounded-lg border border-border-default bg-surface-card"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-default px-3 py-2 text-sm">
                          <strong className="min-w-0 break-words">{label}</strong>
                          <strong className="tabular-nums">{countPortions(variant)} phần</strong>
                        </div>
                        {(["AWAITING_CONFIRM", "COOKING"] as const).map((column) => (
                          <Fragment key={column}>
                            {groupItems(variant.filter((line) => line.column === column)).map(
                              (group) => (
                                <div
                                  key={group.key}
                                  className="flex flex-wrap items-center justify-between gap-2 border-b border-border-default px-3 py-2 text-sm last:border-b-0"
                                >
                                  <div className="min-w-0 flex-1">
                                    <p className="font-medium break-words">
                                      {group.item.tableName}
                                    </p>
                                    <p className="text-xs text-text-secondary">
                                      {group.rounds.length} lượt gọi ·{" "}
                                      {group.item.requiresWeighing
                                        ? "Cần cân"
                                        : column === "COOKING"
                                          ? "Đang chế biến"
                                          : "Chờ xác nhận"}
                                    </p>
                                  </div>
                                  <span className="font-semibold tabular-nums">
                                    ×{group.portions}
                                  </span>
                                  {group.item.requiresWeighing && onWeigh && (
                                    <Button
                                      variant="secondary"
                                      type="button"
                                      onClick={() => onWeigh(group.item)}
                                    >
                                      <Scale aria-hidden="true" /> Nhập số cân
                                    </Button>
                                  )}
                                  {column === "COOKING" && onServe && (
                                    <Button
                                      variant="secondary"
                                      type="button"
                                      className="bg-amber-100 text-amber-950 hover:bg-amber-200"
                                      onClick={(event) => onServe(group.items, event.currentTarget)}
                                    >
                                      {group.item.takeaway ? "Đóng gói xong" : "Đã phục vụ"}
                                    </Button>
                                  )}
                                </div>
                              ),
                            )}
                          </Fragment>
                        ))}
                      </div>
                    )
                  })}
                </div>
              )}
            </article>
          )
        })}
      </div>
    </section>
  )
}
