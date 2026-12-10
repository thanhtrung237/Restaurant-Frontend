import { useEffect, useRef, useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { Tag } from "lucide-react"
import { Button } from "@/components/ui/button"
import { getErrorMessage } from "@/lib/http"
import { formatCurrency } from "@/lib/format"
import { qk } from "@/lib/query-keys"
import { useAssistantAction, type PendingAction } from "./api"

export function PendingActionCard({
  action,
  onResolved,
}: {
  action: PendingAction
  onResolved: (message: string) => void
}) {
  const [now, setNow] = useState(Date.now)
  const [localResult, setResult] = useState("")
  const [error, setError] = useState("")
  const submitting = useRef(false)
  const request = useAssistantAction()
  const client = useQueryClient()
  const seconds = Math.max(0, Math.ceil((Date.parse(action.expiresAt) - now) / 1000))
  const statusText = {
    PENDING: "",
    CONFIRMED: "Đã cập nhật",
    EXPIRED: "Yêu cầu đã hết hạn.",
    CANCELLED: "Đã hủy yêu cầu.",
    FAILED: "Yêu cầu không còn áp dụng được.",
  }
  const result = localResult || action.resultMessage || statusText[action.status ?? "PENDING"]

  useEffect(() => {
    if (result || seconds === 0) return
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [result, seconds])

  async function resolve(operation: "confirm" | "cancel") {
    if (submitting.current || result || Date.now() >= Date.parse(action.expiresAt)) return
    submitting.current = true
    setError("")
    try {
      const response = await request.mutateAsync({ id: action.id, operation })
      setResult(response.message)
      onResolved(response.message)
      if (response.status === "CONFIRMED") {
        const keys =
          action.type === "BRANCH_DISH_PRICE"
            ? [qk.dishes.all, qk.branchMenu.all, qk.dishOverrides.all]
            : [qk.promotions.all, qk.promotionBranches.all]
        for (const queryKey of keys) void client.invalidateQueries({ queryKey })
      }
    } catch (failure) {
      setError(getErrorMessage(failure))
    } finally {
      submitting.current = false
    }
  }

  return (
    <section className="mt-3 max-w-[35rem] overflow-hidden rounded-xl border border-border-default bg-card text-sm shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 bg-brand-primary-subtle px-3 py-2.5 text-brand-primary sm:px-4">
        <h3 className="flex items-center gap-2 font-semibold">
          <Tag aria-hidden="true" className="size-4 shrink-0" />
          {action.title}
        </h3>
        {!result && seconds > 0 && <span className="text-xs">Chờ xác nhận</span>}
      </div>
      <div className="space-y-2.5 px-3 py-3 sm:px-4">
        {action.type === "BRANCH_DISH_PRICE" ? (
          <PricePreview preview={action.preview} />
        ) : (
          <PromotionPreview preview={action.preview} />
        )}
      </div>
      {result ? (
        <p role="status" className="border-t border-border-default px-3 py-2.5 sm:px-4">
          {result}
        </p>
      ) : seconds === 0 ? (
        <p role="status" className="border-t border-border-default px-3 py-2.5 sm:px-4">
          Yêu cầu đã hết hạn.
        </p>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border-default px-3 py-2 sm:px-4">
          <p className="text-xs text-muted-foreground tabular-nums">
            Còn {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")} để xác nhận
          </p>
          <div className="ml-auto flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={request.isPending}
              onClick={() => void resolve("cancel")}
            >
              Hủy
            </Button>
            <Button
              type="button"
              size="sm"
              className="bg-brand-primary text-text-on-brand hover:bg-brand-primary-hover"
              disabled={request.isPending}
              onClick={() => void resolve("confirm")}
            >
              Xác nhận
            </Button>
          </div>
        </div>
      )}
      {error && (
        <p role="alert" className="px-3 pb-3 text-status-danger sm:px-4">
          {error}
        </p>
      )}
    </section>
  )
}

function PricePreview({
  preview,
}: {
  preview: Extract<PendingAction, { type: "BRANCH_DISH_PRICE" }>["preview"]
}) {
  const unit = preview.soldByWeight ? "/kg" : ""
  return (
    <>
      <div>
        <p className="break-words font-medium">{preview.name}</p>
        <p className="text-text-secondary">{preview.branchName}</p>
      </div>
      <dl className="grid grid-cols-2 gap-3 rounded-lg bg-secondary p-3">
        <div>
          <dt className="text-xs text-text-secondary">Giá bán hiện tại</dt>
          <dd className="font-semibold">
            {formatCurrency(preview.oldPrice)}
            {unit}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-text-secondary">Giá bán mới</dt>
          <dd className="font-semibold text-brand-primary">
            {formatCurrency(preview.newPrice)}
            {unit}
          </dd>
        </div>
      </dl>
    </>
  )
}

function PromotionPreview({
  preview,
}: {
  preview: Exclude<PendingAction, { type: "BRANCH_DISH_PRICE" }>["preview"]
}) {
  const usagePercent = preview.oldLimit > 0 ? (preview.usageCount / preview.oldLimit) * 100 : null
  const number = (value: number) => value.toLocaleString("vi-VN")
  return (
    <>
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-[13px]">
        <dt className="text-muted-foreground">Khuyến mãi</dt>
        <dd className="break-words font-medium">
          {preview.name}
          {preview.code ? ` (${preview.code})` : ""}
        </dd>
        <dt className="text-muted-foreground">Giới hạn</dt>
        <dd className="tabular-nums">
          {number(preview.oldLimit)} →{" "}
          <strong className="text-brand-primary">{number(preview.newLimit)} lượt</strong>
        </dd>
        <dt className="text-muted-foreground">Đã dùng</dt>
        <dd className="space-y-1 tabular-nums">
          <p>
            {number(preview.usageCount)} lượt
            {usagePercent != null && ` (${number(Math.round(usagePercent))}%)`}
          </p>
          {usagePercent != null && (
            <div aria-hidden="true" className="h-1 rounded-full bg-secondary">
              <div
                className="h-full rounded-full bg-brand-primary"
                style={{ width: `${Math.max(0, Math.min(100, usagePercent))}%` }}
              />
            </div>
          )}
        </dd>
        <dt className="text-muted-foreground">Áp dụng tại</dt>
        <dd className="break-words">
          {preview.allBranches
            ? "Tất cả chi nhánh"
            : preview.branches.join(", ") || "Chưa gán chi nhánh"}
        </dd>
        <dt className="text-muted-foreground">Hết hạn</dt>
        <dd>{preview.endDate.split("-").reverse().join("/")}</dd>
      </dl>
      {(preview.allBranches || preview.branches.length > 1) && (
        <p className="rounded-lg bg-status-warning-subtle px-2.5 py-1.5 text-xs text-status-warning">
          Thay đổi ảnh hưởng đến nhiều chi nhánh.
        </p>
      )}
    </>
  )
}
