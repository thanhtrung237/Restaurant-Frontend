import { useQuery } from "@tanstack/react-query"
import { apiGet, apiPost, http } from "@/lib/http"
import { qk } from "@/lib/query-keys"
import type {
  RevenueReportResponse,
  HourlyRevenueResponse,
  TopDishResponse,
  BranchRevenueCompareResponse,
  AnomalyReportResponse,
  AnomalyInvestigation,
  InvestigationWindow,
} from "@/types/models"

// ── FR-RPT-01: Revenue Report ───────────────────────────────────────

export function getRevenueReport(
  branchIds: number[],
  from: string,
  to: string,
  groupBy: "DAY" | "MONTH",
) {
  return apiGet<RevenueReportResponse>("/reports/revenue", {
    params: { branchIds: branchIds.join(","), from, to, groupBy },
  })
}

export function useRevenueReport(params?: {
  branchIds?: number[]
  from?: string
  to?: string
  groupBy?: "DAY" | "MONTH"
}) {
  const { branchIds, from, to, groupBy = "DAY" } = params ?? {}
  return useQuery({
    queryKey: qk.reports.revenue(branchIds ?? [], from ?? "", to ?? "", groupBy),
    queryFn: () => getRevenueReport(branchIds!, from!, to!, groupBy),
    enabled: !!branchIds && branchIds.length > 0 && !!from && !!to,
  })
}

// ── FR-RPT-02: Hourly Revenue ───────────────────────────────────────

export function getHourlyRevenue(branchIds: number[], from: string, to: string) {
  return apiGet<HourlyRevenueResponse>("/reports/hourly", {
    params: { branchIds: branchIds.join(","), from, to },
  })
}

export function useHourlyRevenue(params?: { branchIds?: number[]; from?: string; to?: string }) {
  const { branchIds, from, to } = params ?? {}
  return useQuery({
    queryKey: qk.reports.hourly(branchIds ?? [], from ?? "", to ?? ""),
    queryFn: () => getHourlyRevenue(branchIds!, from!, to!),
    enabled: !!branchIds && branchIds.length > 0 && !!from && !!to,
  })
}

// ── FR-RPT-03: Top Dishes ───────────────────────────────────────────

export function getTopDishes(branchIds: number[], from: string, to: string, topN: number) {
  return apiGet<TopDishResponse>("/reports/top-dishes", {
    params: { branchIds: branchIds.join(","), from, to, topN },
  })
}

export function useTopDishes(params?: {
  branchIds?: number[]
  from?: string
  to?: string
  topN?: number
}) {
  const { branchIds, from, to, topN = 10 } = params ?? {}
  return useQuery({
    queryKey: qk.reports.topDishes(branchIds ?? [], from ?? "", to ?? "", topN),
    queryFn: () => getTopDishes(branchIds!, from!, to!, topN),
    enabled: !!branchIds && branchIds.length > 0 && !!from && !!to,
  })
}

// ── FR-RPT-04: Branch Comparison ────────────────────────────────────

export function getBranchComparison(restaurantId: number, from: string, to: string) {
  return apiGet<BranchRevenueCompareResponse>("/reports/branch-comparison", {
    params: { restaurantId, from, to },
  })
}

export function useBranchComparison(params?: {
  restaurantId?: number
  from?: string
  to?: string
}) {
  const { restaurantId, from, to } = params ?? {}
  return useQuery({
    queryKey: qk.reports.branchComparison(restaurantId ?? 0, from ?? "", to ?? ""),
    queryFn: () => getBranchComparison(restaurantId!, from!, to!),
    enabled: !!restaurantId && !!from && !!to,
  })
}

// ── AI Anomaly Detection ──────────────────────────────────────────

export function getAnomalyReport(branchIds: number[], from: string, to: string) {
  return apiGet<AnomalyReportResponse>("/reports/anomalies", {
    params: { branchIds: branchIds.join(","), from, to },
  })
}

export function useAnomalyReport(params?: { branchIds?: number[]; from?: string; to?: string }) {
  const { branchIds, from, to } = params ?? {}
  return useQuery({
    queryKey: qk.reports.anomalies(branchIds ?? [], from ?? "", to ?? ""),
    queryFn: () => getAnomalyReport(branchIds!, from!, to!),
    enabled: !!branchIds && branchIds.length > 0 && !!from && !!to,
  })
}

export function startAnomalyInvestigation(window: InvestigationWindow, alertId: string) {
  return apiPost<{ investigationId: number }>("/reports/anomalies/investigate", {
    ...window,
    alertId,
  })
}

export function getAnomalyInvestigation(id: number) {
  return apiGet<AnomalyInvestigation>(`/reports/anomalies/investigations/${id}`)
}

export function getAnomalyInvestigations({ branchIds, from, to }: InvestigationWindow) {
  return apiGet<AnomalyInvestigation[]>("/reports/anomalies/investigations", {
    params: { branchIds: branchIds.join(","), from, to },
  })
}

// ── FR-RPT-05: Export Report (.xlsx / .csv) ─────────────────────────

export interface ExportReportParams {
  type: "REVENUE" | "HOURLY" | "BRANCH_COMPARISON"
  format: "xlsx" | "csv"
  branchIds?: number[]
  restaurantId?: number
  from: string
  to: string
  groupBy?: "DAY" | "MONTH"
}

export async function downloadReportFile(params: ExportReportParams): Promise<void> {
  const response = await http.get("/reports/export", {
    params: {
      type: params.type,
      format: params.format,
      branchIds:
        params.branchIds && params.branchIds.length > 0 ? params.branchIds.join(",") : undefined,
      restaurantId: params.restaurantId,
      from: params.from,
      to: params.to,
      groupBy: params.groupBy ?? "DAY",
    },
    responseType: "blob",
  })

  // Trích xuất tên file từ header Content-Disposition nếu có
  let filename = ""
  const disposition =
    response.headers?.["content-disposition"] ?? response.headers?.["Content-Disposition"]
  if (disposition && typeof disposition === "string") {
    const filenameMatch = disposition.match(/filename[^;=\n]*=((['"]).*?\2|[^;\n]*)/)
    if (filenameMatch && filenameMatch[1]) {
      filename = filenameMatch[1].replace(/['"]/g, "").trim()
    }
  }

  if (!filename) {
    const dateStr = params.from.split("T")[0] || new Date().toISOString().split("T")[0]
    const base =
      params.type === "HOURLY"
        ? `bao-cao-khung-gio-${dateStr}`
        : params.type === "BRANCH_COMPARISON"
          ? `bao-cao-so-sanh-chi-nhanh-${dateStr}`
          : `bao-cao-doanh-thu-${dateStr}`
    filename = `${base}.${params.format}`
  }

  const mimeType =
    params.format === "csv"
      ? "text/csv;charset=utf-8"
      : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"

  const blob = new Blob([response.data], { type: mimeType })
  const blobUrl = window.URL.createObjectURL(blob)
  const anchor = document.createElement("a")
  anchor.href = blobUrl
  anchor.download = filename
  document.body.appendChild(anchor)
  anchor.click()
  document.body.removeChild(anchor)
  window.URL.revokeObjectURL(blobUrl)
}
