import { AlertCircle } from "lucide-react"
import { RevenueBarChart } from "./RevenueBarChart"
import { BranchComparisonTable } from "./BranchComparisonTable"
import { useBranchComparison } from "@/api/reports.api"
import type { BranchComparisonItem } from "../types"
import { BRANCH_COMPARE_METRICS, type BranchCompareMetric } from "../branch-metrics"

interface BranchCompareTabProps {
  restaurantId: number
  from: string
  to: string
  metric: BranchCompareMetric
}

export function BranchCompareTab({ restaurantId, from, to, metric }: BranchCompareTabProps) {
  const { data, isLoading, error } = useBranchComparison({
    restaurantId,
    from,
    to,
  })

  // Show loading skeleton
  if (isLoading) {
    return (
      <div className="space-y-6">
        <div className="h-20 animate-pulse rounded-xl bg-surface-muted" />
        <div className="h-96 animate-pulse rounded-card bg-surface-muted" />
        <div className="h-64 animate-pulse rounded-card bg-surface-muted" />
      </div>
    )
  }

  // Show error message
  if (error) {
    return (
      <div className="flex min-h-[400px] items-center justify-center rounded-card border border-border-default/80 bg-surface-card p-6 shadow-2xs">
        <div className="text-center">
          <p className="text-sm font-semibold text-status-danger">Không thể tải dữ liệu báo cáo</p>
          <p className="mt-2 text-xs text-text-tertiary">Vui lòng kiểm tra kết nối và thử lại</p>
        </div>
      </div>
    )
  }

  if (!data) {
    return null
  }

  const avgRevenue = parseFloat(data.avgRevenue)
  const metricDetails = BRANCH_COMPARE_METRICS[metric]
  const rankedBranches = data.branches
    .map((branch) => {
      const revenue = Number(branch.totalRevenue)
      const values = { revenue, orders: branch.totalInvoices, cancelRate: branch.totalCancelRate }
      return { branch, revenue, value: values[metric] }
    })
    .sort((a, b) => b.value - a.value || a.branch.rank - b.branch.rank)

  const branchComparisonData: BranchComparisonItem[] = rankedBranches.map(
    ({ branch, revenue }, index) => {
      const branchAvgInvoiceValue = parseFloat(branch.avgInvoiceValue)

      // Compute vsAverage client-side
      const vsAveragePercent = avgRevenue > 0 ? ((revenue - avgRevenue) / avgRevenue) * 100 : 0

      return {
        branchId: branch.branchId,
        rank: index + 1,
        branchName: branch.branchName,
        revenue,
        orderCount: branch.totalInvoices,
        averagePerOrder: branchAvgInvoiceValue,
        cancelRate: `${branch.totalCancelRate.toFixed(1)}%`,
        cancelByRestaurantCount: branch.cancelByRestaurantCount,
        cancelByCustomerCount: branch.cancelByCustomerCount,
        isCancelRateHigh: branch.totalCancelRate > data.avgCancelRate * 1.5,
        vsAverage: {
          value: `${Math.abs(vsAveragePercent).toFixed(1)}%`,
          direction: vsAveragePercent >= 0 ? "up" : "down",
        },
      }
    },
  )

  // Find first branch with anomaly for warning box
  const anomalyBranch = data.branches.find((branch) => branch.hasAnomaly)

  return (
    <div className="space-y-6">
      {/* Warning Box: Cảnh báo chi nhánh bất thường */}
      {anomalyBranch && (
        <div className="flex items-center gap-3 rounded-xl border border-amber-200/60 bg-[#FFF7ED] px-4 py-3.5 shadow-2xs">
          <AlertCircle className="size-4 shrink-0 text-[#D97706]" />
          <p className="text-xs sm:text-sm font-normal text-[#92400E]">
            {anomalyBranch.anomalyNote}
          </p>
        </div>
      )}

      <RevenueBarChart
        data={rankedBranches.map(({ branch, value }) => ({
          day: branch.branchName.replace("Chi nhánh ", "").trim(),
          fullDay: branch.branchName,
          revenue: value,
        }))}
        title={metricDetails.title}
        valueLabel={metricDetails.valueLabel}
        formatValue={(value) => `${value.toLocaleString("vi-VN")}${metricDetails.suffix}`}
        emptyMessage={
          rankedBranches.length ? metricDetails.emptyMessage : "Chưa có dữ liệu chi nhánh"
        }
        maxBarSize={84}
        allowLine={false}
      />

      {/* Comparison Table: Bảng so sánh chi tiết các chi nhánh */}
      <BranchComparisonTable data={branchComparisonData} />
    </div>
  )
}
