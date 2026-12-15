import { useAppSelector } from "@/app/store"
import { useEffect, useState } from "react"
import { useMutation, useQuery } from "@tanstack/react-query"
import { FileText, Sparkles } from "lucide-react"
import { generatePath, Link } from "react-router-dom"
import {
  getAnomalyInvestigation,
  getAnomalyInvestigations,
  startAnomalyInvestigation,
} from "@/api/reports.api"
import { BRANCH_MANAGER_PATHS } from "@/app/router/paths/branch-manager.paths"
import { CASHIER_PATHS } from "@/app/router/paths/cashier.paths"
import { RESTAURANT_ADMIN_PATHS } from "@/app/router/paths/restaurant-admin.paths"
import { Button, buttonVariants } from "@/components/ui/button"
import { hasPermission } from "@/config/permissions"
import { APP_ROLE } from "@/config/roles"
import { getErrorMessage } from "@/lib/http"
import { qk } from "@/lib/query-keys"
import { cn } from "@/lib/utils"
import type { AnomalyInvestigation, InvestigationWindow } from "@/types/models"

const verdicts = {
  LIKELY_FRAUD: { label: "Dấu hiệu nghiêm trọng", style: "bg-rose-100 text-rose-800" },
  SUSPICIOUS: { label: "Cần kiểm tra", style: "bg-amber-100 text-amber-800" },
  LIKELY_BENIGN: { label: "Có thể do vận hành", style: "bg-emerald-100 text-emerald-800" },
  INSUFFICIENT_DATA: { label: "Chưa đủ dữ liệu", style: "bg-surface-muted text-text-secondary" },
}

const toolLabels: Record<string, string> = {
  get_invoice_details: "Hóa đơn và chiết khấu",
  get_session_timeline: "Diễn biến phiên bàn",
  get_staff_discount_history: "Lịch sử chiết khấu",
  get_staff_cancellation_history: "Lịch sử hủy món",
  query_audit_log: "Nhật ký hoạt động",
  get_branch_baseline: "Thống kê đối chiếu chi nhánh",
  compare_with_peers: "Đối chiếu đồng nghiệp ẩn danh",
}

function timestamp(value: string) {
  return new Date(value).getTime()
}

export function AnomalyInvestigationPanel({
  alertId,
  invoiceId,
  window,
}: {
  alertId: string
  invoiceId?: unknown
  window: InvestigationWindow
}) {
  const [id, setId] = useState<number>()
  const [timedOut, setTimedOut] = useState(false)
  const history = useQuery({
    queryKey: qk.reports.investigations(window.branchIds, window.from, window.to),
    queryFn: () => getAnomalyInvestigations(window),
    retry: false,
  })
  const existing = history.data?.find(
    (entry) =>
      entry.alertId === alertId &&
      timestamp(entry.windowFrom) === timestamp(window.from) &&
      timestamp(entry.windowTo) === timestamp(window.to),
  )
  const targetId = id ?? existing?.id
  const investigation = useQuery({
    queryKey: qk.reports.investigation(targetId),
    queryFn: () => getAnomalyInvestigation(targetId!),
    enabled: targetId !== undefined,
    retry: false,
    refetchInterval: (query) =>
      !timedOut && query.state.data?.status === "RUNNING" ? 2000 : false,
  })
  const current = investigation.data ?? existing
  const running = current?.status === "RUNNING"
  useEffect(() => {
    if (!targetId || !running || timedOut) return
    const timer = globalThis.setTimeout(() => setTimedOut(true), 90_000)
    return () => globalThis.clearTimeout(timer)
  }, [targetId, running, timedOut])
  const start = useMutation({
    mutationFn: () => startAnomalyInvestigation(window, alertId),
    onSuccess: ({ investigationId }) => {
      setTimedOut(false)
      if (targetId === investigationId) void investigation.refetch()
      setId(investigationId)
    },
  })

  return (
    <section
      className="mt-4 space-y-3 border-t border-border-default pt-4"
      aria-label="Điều tra cảnh báo"
    >
      {!running && !current?.result && (
        <Button type="button" disabled={start.isPending} onClick={() => start.mutate()}>
          <Sparkles aria-hidden="true" />
          {start.isPending
            ? "Đang gửi yêu cầu…"
            : current?.status === "FAILED"
              ? "Thử điều tra lại"
              : "Điều tra bằng AI"}
        </Button>
      )}
      {start.isError && (
        <p role="alert" className="text-sm text-text-secondary">
          {getErrorMessage(start.error)}
        </p>
      )}
      {investigation.isError && (
        <div role="alert" className="flex flex-wrap items-center gap-2 text-sm text-text-secondary">
          Chưa tải được kết quả.
          <Button variant="outline" type="button" onClick={() => void investigation.refetch()}>
            Tải lại
          </Button>
        </div>
      )}
      {running && !timedOut && !investigation.isError && (
        <p role="status" className="text-sm text-text-secondary">
          Đang thu thập và đối chiếu bằng chứng…
        </p>
      )}
      {running && timedOut && (
        <div
          role="status"
          className="flex flex-wrap items-center gap-2 text-sm text-text-secondary"
        >
          Đã hết thời gian chờ trên màn hình. Bạn có thể tải lại để xem tiến độ.
          <Button
            variant="outline"
            type="button"
            onClick={() => {
              setTimedOut(false)
              void investigation.refetch()
            }}
          >
            Kiểm tra lại
          </Button>
        </div>
      )}
      {current?.status === "FAILED" && (
        <p role="alert" className="text-sm text-text-secondary">
          {current.errorMessage ?? "Chưa hoàn tất điều tra."}
        </p>
      )}
      {current?.result && <InvestigationResult result={current.result} invoiceId={invoiceId} />}
    </section>
  )
}

function InvestigationResult({
  result,
  invoiceId,
}: {
  result: NonNullable<AnomalyInvestigation["result"]>
  invoiceId?: unknown
}) {
  const role = useAppSelector(({ auth: s }) => s.role)
  const detailPath =
    role === APP_ROLE.RESTAURANT_ADMIN
      ? RESTAURANT_ADMIN_PATHS.INVOICE_DETAILS
      : role === APP_ROLE.CASHIER
        ? CASHIER_PATHS.E_INVOICE
        : BRANCH_MANAGER_PATHS.E_INVOICE
  const invoiceUrl =
    typeof invoiceId === "number" &&
    Number.isSafeInteger(invoiceId) &&
    invoiceId > 0 &&
    hasPermission(role, "INVOICES")
      ? generatePath(detailPath, { invoiceId: String(invoiceId) })
      : undefined
  const verdict = verdicts[result.verdict]
  const confidence = Math.round(result.confidence * 100)
  return (
    <div className="space-y-3 rounded-card border border-border-default bg-surface-card p-4 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className={cn("rounded-full px-3 py-1 font-semibold", verdict.style)}>
          {verdict.label}
        </span>
        <span className="text-text-secondary">
          {result.mode === "FALLBACK" ? "Phân tích theo quy tắc" : "Điều tra bằng Gemini"}
        </span>
        {invoiceUrl && (
          <Link to={invoiceUrl} className={cn(buttonVariants({ variant: "outline" }), "ml-auto")}>
            <FileText aria-hidden="true" />
            Xem hóa đơn
          </Link>
        )}
      </div>
      <label className="block text-text-secondary">
        Độ tin cậy của nhận định · {confidence}%
        <progress
          value={confidence}
          max={100}
          className="mt-1 block h-2 w-full accent-brand-primary"
        />
      </label>
      <p>{result.summary}</p>
      <h5 className="font-semibold">Bằng chứng đã đối chiếu</h5>
      {result.evidence.length ? (
        <ul className="space-y-2">
          {result.evidence.map((item) => (
            <li key={item.tool + item.fact} className="break-words">
              <span className="font-medium">{toolLabels[item.tool] ?? item.tool}</span>
              <p className="text-text-secondary">{item.fact}</p>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-text-secondary">Chưa có bằng chứng kiểm chứng được.</p>
      )}
      <ResultList title="Giải thích có thể xảy ra" values={result.benignExplanations} />
      <ResultList title="Việc cần kiểm tra" values={result.recommendedActions} />
      <ResultList title="Giới hạn dữ liệu" values={result.limitations} />
      <details>
        <summary className="cursor-pointer font-semibold">Các bước agent đã thực hiện</summary>
        <ol className="mt-2 list-decimal space-y-1 pl-5 text-text-secondary">
          {result.toolTrace.map((item, index) => (
            <li key={index} className="break-words">
              {toolLabels[item.tool] ?? item.tool} · {item.summary} · {item.durationMs} ms
              <div className="text-xs">
                {Object.entries(item.arguments)
                  .map(([key, value]) => `${key}=${value}`)
                  .join(" · ")}
              </div>
            </li>
          ))}
        </ol>
      </details>
    </div>
  )
}

function ResultList({ title, values }: { title: string; values: string[] }) {
  if (!values.length) return null

  return (
    <section>
      <h5 className="font-semibold">{title}</h5>
      <ul className="list-disc pl-5 text-text-secondary">
        {values.map((value, index) => (
          <li key={index}>{value}</li>
        ))}
      </ul>
    </section>
  )
}
