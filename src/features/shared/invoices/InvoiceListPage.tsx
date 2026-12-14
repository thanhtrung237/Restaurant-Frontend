import { useMemo, useState } from "react"
import { useQueries } from "@tanstack/react-query"
import { Link, generatePath, useNavigate, useSearchParams } from "react-router-dom"
import { ChevronRight } from "lucide-react"
import { useBranch, useBranchesByRestaurant } from "@/api/branches.api"
import { getInvoicesByBranch } from "@/api/invoices.api"
import { PageHeader } from "@/components/layout/PageHeader"
import { Badge } from "@/components/ui/badge"
import { Button, buttonVariants } from "@/components/ui/button"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { ListPagination } from "@/components/common/ListPagination"
import { useListPagination } from "@/hooks/use-list-pagination"
import { CASHIER_PATHS } from "@/app/router/paths/cashier.paths"
import { BRANCH_MANAGER_PATHS } from "@/app/router/paths/branch-manager.paths"
import { RESTAURANT_ADMIN_PATHS } from "@/app/router/paths/restaurant-admin.paths"
import { APP_ROLE } from "@/config/roles"
import { vietnamTodayKey } from "@/lib/calendar-range"
import { qk } from "@/lib/query-keys"
import { useAuthStore } from "@/stores/auth.store"
import { INVOICE_STATUS_LABEL } from "@/types/enums"
import type { InvoiceListItem } from "@/types/models"
import { InvoiceFilterBar } from "./InvoiceFilterBar"
import { InvoiceFilterSelect } from "./InvoiceFilterSelect"
import {
  EMPTY_ADVANCED_FILTERS,
  filterInvoices,
  formatInvoiceDateTime,
  getInvoiceLocations,
  invoiceDayLabel,
  invoiceTimestamp,
  paymentStatus,
  readInvoiceFilters,
  sortInvoices,
  writeInvoiceFilters,
  type InvoiceFiltersValue,
  type PaymentFilter,
} from "./invoice-filters"

const ALL_BRANCHES = "all"
const formatCount = (value: number) => value.toLocaleString("vi-VN")
const formatVnd = (value: number) => `${formatCount(Math.round(value))}đ`
const sortOptions = [
  { value: "newest", label: "Mới nhất trước" },
  { value: "oldest", label: "Cũ nhất trước" },
]
const badgeVariants = {
  PAID: "success",
  PENDING: "warning",
  CANCELLED: "secondary",
  REFUNDED: "secondary",
} as const

export default function InvoiceListPage() {
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const role = useAuthStore((state) => state.role)
  const activeBranchId = useAuthStore((state) => state.branchId)
  const restaurantId = useAuthStore((state) => state.account?.restaurantId)
  const isRestaurantAdmin = role === APP_ROLE.RESTAURANT_ADMIN
  const branchDirectory = useBranchesByRestaurant(
    isRestaurantAdmin ? (restaurantId ?? undefined) : undefined,
  )
  const branches = branchDirectory.data ?? []
  const assignedBranch = useBranch(isRestaurantAdmin ? undefined : (activeBranchId ?? undefined))
  const requestedBranch = searchParams.get("chi-nhanh")
  const allBranches = isRestaurantAdmin && requestedBranch === ALL_BRANCHES
  const selectedBranch =
    branches.find((branch) => String(branch.id) === requestedBranch) ??
    branches.find((branch) => branch.id === activeBranchId) ??
    branches[0]
  const branchName = isRestaurantAdmin
    ? selectedBranch?.name
    : (assignedBranch.data?.name ?? (activeBranchId ? `Chi nhánh #${activeBranchId}` : "Chưa gán"))
  const branchId = isRestaurantAdmin ? selectedBranch?.id : activeBranchId
  const branchValue = allBranches ? ALL_BRANCHES : String(branchId ?? "none")
  const scopes = allBranches ? branches : branchId ? [{ id: branchId, name: branchName }] : []
  const invoiceQueries = useQueries({
    queries: scopes.map(({ id }) => ({
      queryKey: qk.invoices.byBranch(id),
      queryFn: () => getInvoicesByBranch(id),
    })),
  })
  const loading =
    (isRestaurantAdmin && branchDirectory.isLoading) ||
    invoiceQueries.some((query) => query.isLoading)
  const error =
    (isRestaurantAdmin && branchDirectory.isError) || invoiceQueries.some((query) => query.isError)
  const unavailable = !loading && !error && scopes.length === 0
  const invoices = invoiceQueries.flatMap((query, index) =>
    (query.data ?? []).map((invoice) => ({
      ...invoice,
      branchName: scopes[index].name ?? invoice.branchName,
    })),
  )

  const [today] = useState(vietnamTodayKey)
  const [resetVersion, setResetVersion] = useState(0)
  const filters = useMemo(() => readInvoiceFilters(searchParams, today), [searchParams, today])
  const oldestFirst = searchParams.get("sort") === "oldest"
  const locations = getInvoiceLocations(invoices)
  const matching = filterInvoices(invoices, filters)
  const counts: Record<PaymentFilter, number> = {
    ALL: matching.length,
    PENDING: 0,
    PAID: 0,
    CANCELLED: 0,
    REFUNDED: 0,
  }
  for (const invoice of matching) counts[paymentStatus(invoice.status)] += 1

  const filtered = sortInvoices(
    filters.status === "ALL"
      ? matching
      : matching.filter((invoice) => paymentStatus(invoice.status) === filters.status),
    oldestFirst,
  )
  const { pageItems, pager } = useListPagination(
    filtered,
    JSON.stringify([branchValue, oldestFirst, filters]),
  )
  const paid = filtered.filter((invoice) => paymentStatus(invoice.status) === "PAID")
  const totalPaid = paid.reduce((total, invoice) => total + (Number(invoice.grandTotal) || 0), 0)
  const pending = filtered.filter((invoice) => paymentStatus(invoice.status) === "PENDING").length
  const perDay = new Map<string, number>()
  for (const invoice of filtered) {
    const day = invoiceTimestamp(invoice.createdAt)?.day ?? ""
    perDay.set(day, (perDay.get(day) ?? 0) + 1)
  }
  const pageGroups = new Map<string, InvoiceListItem[]>()
  for (const invoice of pageItems) {
    const day = invoiceTimestamp(invoice.createdAt)?.day ?? ""
    const group = pageGroups.get(day) ?? []
    group.push(invoice)
    pageGroups.set(day, group)
  }

  const detailRoute = isRestaurantAdmin
    ? RESTAURANT_ADMIN_PATHS.INVOICE_DETAILS
    : role === APP_ROLE.CASHIER
      ? CASHIER_PATHS.E_INVOICE
      : BRANCH_MANAGER_PATHS.E_INVOICE

  function updateFilters(next: InvoiceFiltersValue) {
    const params = writeInvoiceFilters(searchParams, next)
    if (isRestaurantAdmin && (allBranches || branchId)) params.set("chi-nhanh", branchValue)
    setSearchParams(params, { replace: true, flushSync: true })
  }

  function changeBranch(nextBranch: string) {
    const next = writeInvoiceFilters(searchParams, {
      ...filters,
      advanced: { ...filters.advanced, area: "", table: "" },
    })
    next.set("chi-nhanh", nextBranch)
    setSearchParams(next, { replace: true, flushSync: true })
  }

  function clearFilters() {
    const next = writeInvoiceFilters(searchParams, {
      range: null,
      advanced: EMPTY_ADVANCED_FILTERS,
      search: "",
      status: "ALL",
    })
    if (isRestaurantAdmin) next.set("chi-nhanh", ALL_BRANCHES)
    setResetVersion((version) => version + 1)
    setSearchParams(next, { replace: true, flushSync: true })
  }

  function retry() {
    if (isRestaurantAdmin && branchDirectory.isError) void branchDirectory.refetch()
    for (const query of invoiceQueries) {
      if (query.isError) void query.refetch()
    }
  }

  const statsUnavailable = loading || error || unavailable
  const branchOptions = isRestaurantAdmin
    ? [
        { value: ALL_BRANCHES, label: "Tất cả chi nhánh" },
        ...branches.map(({ id, name }) => ({ value: String(id), label: name })),
        ...(!branchId && !allBranches
          ? [
              {
                value: "none",
                label: branchDirectory.isLoading ? "Đang tải…" : "Chưa có chi nhánh",
              },
            ]
          : []),
      ]
    : [{ value: branchValue, label: branchName ?? "Chưa gán" }]

  const headerActions = (
    <>
      <InvoiceFilterSelect
        label="Chi nhánh"
        value={branchValue}
        options={branchOptions}
        disabled={!isRestaurantAdmin || branches.length === 0}
        onChange={changeBranch}
        className="sm:max-w-64"
      />
      <InvoiceFilterSelect
        label="Sắp xếp"
        value={oldestFirst ? "oldest" : "newest"}
        options={sortOptions}
        onChange={(value) => {
          const next = writeInvoiceFilters(searchParams, filters)
          if (isRestaurantAdmin && (allBranches || branchId)) next.set("chi-nhanh", branchValue)
          next.set("sort", value)
          setSearchParams(next, { replace: true, flushSync: true })
        }}
      />
      <Button
        variant="outline"
        className="h-11 rounded-xl"
        disabled={statsUnavailable || filtered.length === 0}
        onClick={() => exportInvoices(filtered, allBranches)}
      >
        Xuất báo cáo
      </Button>
    </>
  )

  return (
    <div className="min-w-0 bg-surface-page">
      <PageHeader
        title="Hóa đơn"
        subtitle={
          isRestaurantAdmin
            ? "Xem hóa đơn theo từng chi nhánh hoặc gộp tất cả chi nhánh."
            : undefined
        }
        actions={headerActions}
      />
      <div className="grid min-w-0 grid-cols-1 gap-2 border-b border-border-default bg-surface-card px-4 py-3 sm:flex sm:flex-wrap md:hidden">
        {headerActions}
      </div>

      <div className="min-w-0 space-y-5 p-4 md:p-6 lg:p-8">
        <section aria-label="Tóm tắt hóa đơn" className="grid gap-3 sm:grid-cols-3">
          <div className="space-y-1 rounded-card border border-border-default bg-surface-card p-4 sm:p-5">
            <h2 className="text-text-secondary">Tổng đã thu</h2>
            <p className="text-2xl font-bold tabular-nums text-text-primary">
              {statsUnavailable ? "—" : formatVnd(totalPaid)}
            </p>
            <p className="text-sm text-text-secondary">
              {statsUnavailable
                ? "Hóa đơn đã thanh toán"
                : `${formatCount(paid.length)} hóa đơn đã thanh toán`}
            </p>
          </div>
          <div className="space-y-1 rounded-card border border-border-default bg-surface-card p-4 sm:p-5">
            <h2 className="text-text-secondary">Trung bình mỗi hóa đơn</h2>
            <p className="text-2xl font-bold tabular-nums text-text-primary">
              {statsUnavailable || !paid.length ? "—" : formatVnd(totalPaid / paid.length)}
            </p>
            <p className="text-sm text-text-secondary">Tính trên hóa đơn đã thanh toán</p>
          </div>
          <button
            type="button"
            disabled={statsUnavailable}
            className="space-y-1 rounded-card border border-status-warning/40 bg-status-warning-subtle p-4 text-left text-text-primary focus-visible:outline-2 focus-visible:outline-ring enabled:hover:border-status-warning sm:p-5"
            onClick={() => updateFilters({ ...filters, status: "PENDING" })}
          >
            <span className="block">Cần xử lý</span>
            <span className="block text-2xl font-bold tabular-nums">
              {statsUnavailable ? "— chờ thanh toán" : `${formatCount(pending)} chờ thanh toán`}
            </span>
            <span className="block text-sm text-text-secondary">Xem hóa đơn chờ thanh toán</span>
          </button>
        </section>

        <section
          aria-label="Danh sách hóa đơn"
          className="min-w-0 rounded-card border border-border-default bg-surface-card"
        >
          <InvoiceFilterBar
            key={`${branchValue}:${resetVersion}`}
            filters={filters}
            counts={statsUnavailable ? undefined : counts}
            today={today}
            locations={locations}
            branchFilter={
              isRestaurantAdmin && !allBranches && branchName
                ? {
                    label: `Chi nhánh: ${branchName}`,
                    remove: () => changeBranch(ALL_BRANCHES),
                  }
                : undefined
            }
            onChange={updateFilters}
            onReset={clearFilters}
          />

          {loading ? (
            <div role="status" className="space-y-3 border-t border-border-default p-5">
              <span className="sr-only">Đang tải hóa đơn…</span>
              {Array.from({ length: 5 }, (_, index) => (
                <div
                  key={index}
                  aria-hidden="true"
                  className="h-11 rounded-lg bg-surface-muted motion-safe:animate-pulse"
                />
              ))}
            </div>
          ) : error ? (
            <div role="alert" className="space-y-3 border-t border-border-default p-8 text-center">
              <p className="text-sm text-text-primary">
                {branchDirectory.isError
                  ? "Không thể tải danh sách chi nhánh."
                  : "Không thể tải danh sách hóa đơn."}
              </p>
              <Button variant="outline" className="h-11" onClick={retry}>
                Thử lại
              </Button>
            </div>
          ) : filtered.length === 0 ? (
            <div className="space-y-3 border-t border-border-default p-8 text-center">
              <p className="text-sm text-text-primary">
                {unavailable ? "Chưa có chi nhánh để tra cứu" : "Không có kết quả phù hợp"}
              </p>
              {!unavailable && (
                <Button variant="outline" className="h-11" onClick={clearFilters}>
                  Xóa bộ lọc
                </Button>
              )}
            </div>
          ) : (
            <Table aria-label="Hóa đơn" className="min-w-185">
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead scope="col">Số hóa đơn</TableHead>
                  {allBranches && <TableHead scope="col">Chi nhánh</TableHead>}
                  <TableHead scope="col">Bàn</TableHead>
                  <TableHead scope="col">Nhân viên</TableHead>
                  <TableHead scope="col" className="text-right">
                    Tổng tiền
                  </TableHead>
                  <TableHead scope="col">Thanh toán</TableHead>
                  <TableHead scope="col">HĐĐT</TableHead>
                  <TableHead scope="col" className="w-14">
                    <span className="sr-only">Chi tiết</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              {Array.from(pageGroups, ([day, rows]) => (
                <TableBody key={day}>
                  <TableRow className="bg-surface-muted/50 hover:bg-surface-muted/50">
                    <th
                      scope="rowgroup"
                      colSpan={allBranches ? 8 : 7}
                      className="px-3 py-2 text-left text-sm font-semibold text-text-primary sm:px-4"
                    >
                      {invoiceDayLabel(day)}{" "}
                      <span className="font-normal text-text-secondary">
                        · {formatCount(perDay.get(day) ?? 0)} hóa đơn
                      </span>
                    </th>
                  </TableRow>
                  {rows.map((invoice) => {
                    const href = generatePath(detailRoute, { invoiceId: String(invoice.id) })
                    const code = invoice.invoiceNumber ?? `#${invoice.id}`
                    const payment = paymentStatus(invoice.status)
                    return (
                      <TableRow
                        key={invoice.id}
                        className="cursor-pointer"
                        onClick={(event) => {
                          if (
                            event.button === 0 &&
                            !event.defaultPrevented &&
                            !(event.target as Element).closest("a")
                          )
                            navigate(href)
                        }}
                      >
                        <TableCell className="py-0">
                          <Link
                            to={href}
                            className="inline-flex min-h-11 items-center font-mono text-text-primary hover:underline focus-visible:outline-2 focus-visible:outline-ring"
                          >
                            {code}
                          </Link>
                        </TableCell>
                        {allBranches && <TableCell>{invoice.branchName || "—"}</TableCell>}
                        <TableCell className="font-semibold">{invoice.tableName || "—"}</TableCell>
                        <TableCell className="text-text-secondary">
                          {invoice.issuerName?.trim() || "Chưa gán"}
                        </TableCell>
                        <TableCell className="text-right font-bold">
                          {formatVnd(invoice.grandTotal)}
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant={badgeVariants[payment]}
                            dot
                            className={
                              payment === "REFUNDED"
                                ? "bg-border-default text-text-primary"
                                : undefined
                            }
                          >
                            {INVOICE_STATUS_LABEL[payment]}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          {invoice.status === "ISSUED" ? (
                            <Badge variant="info" dot>
                              Đã phát hành
                            </Badge>
                          ) : (
                            "—"
                          )}
                        </TableCell>
                        <TableCell className="px-1 py-0 sm:px-2">
                          <Link
                            to={href}
                            aria-label={`Xem chi tiết hóa đơn ${code}`}
                            className={buttonVariants({ variant: "ghost", size: "icon" })}
                          >
                            <ChevronRight aria-hidden="true" />
                          </Link>
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              ))}
            </Table>
          )}

          {!statsUnavailable && (
            <ListPagination
              {...pager}
              summary={`Hiển thị ${formatCount(pageItems.length)} / ${formatCount(pager.total)} hóa đơn`}
              className="m-0 rounded-none border-x-0 border-b-0"
              buttonClassName="size-11"
            />
          )}
        </section>
      </div>
    </div>
  )
}

function exportInvoices(invoices: InvoiceListItem[], includeBranch: boolean) {
  const header = [
    "Số hóa đơn",
    ...(includeBranch ? ["Chi nhánh"] : []),
    "Bàn",
    "Thời gian",
    "Nhân viên",
    "Tổng tiền (VND)",
    "Thanh toán",
    "HĐĐT",
  ]
  const rows = invoices.map((invoice) => [
    invoice.invoiceNumber ?? `#${invoice.id}`,
    ...(includeBranch ? [invoice.branchName ?? ""] : []),
    invoice.tableName ?? "",
    formatInvoiceDateTime(invoice.createdAt),
    invoice.issuerName?.trim() || "Chưa gán",
    invoice.grandTotal,
    INVOICE_STATUS_LABEL[paymentStatus(invoice.status)],
    invoice.status === "ISSUED" ? "Đã phát hành" : "",
  ])
  const csv = [header, ...rows]
    .map((row) =>
      row
        .map((cell) => {
          const safe =
            typeof cell === "string" && /^[\s\uFEFF]*[=+\-@\t\r\n]/.test(cell)
              ? `'${cell}`
              : String(cell)
          return `"${safe.replaceAll('"', '""')}"`
        })
        .join(","),
    )
    .join("\r\n")

  const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }))
  const link = document.createElement("a")
  link.href = url
  link.download = `hoa-don-${vietnamTodayKey()}.csv`
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
