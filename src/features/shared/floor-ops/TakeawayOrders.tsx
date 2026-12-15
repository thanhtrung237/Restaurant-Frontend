import { useAppSelector } from "@/app/store"
import { useCashierWaiter } from "@/hooks/use-cashier-waiter"
import { APP_ROLE } from "@/config/roles"
import {
  BRANCH_MANAGER_PATHS,
  CASHIER_PATHS,
  RESTAURANT_ADMIN_PATHS,
  WAITER_PATHS,
} from "@/app/router/paths"
import { formatDuration } from "@/lib/format-duration"
import { FilterPill, splitLayoutClass } from "./components/presentation"
import { useSearchParams } from "react-router-dom"
import { useTablesByBranch } from "./api"
import { lazy, Suspense, useState } from "react"
import { generatePath, Link, useNavigate } from "react-router-dom"
import { Plus, ShoppingBag, Utensils } from "lucide-react"
import {
  useHandoffTakeaway,
  useTakeawayOrders,
  type TakeawayOrder,
} from "@/api/takeaway-orders.api"
import { requestPayment } from "@/api/table-sessions.api"
import { useOrderDetailsBySession } from "@/api/order-details.api"
import { useBillPreview } from "@/api/table-sessions.api"
import { StatusBadge } from "@/components/common/StatusBadge"
import { getStaffPaymentPaths } from "@/app/router/paths/staff-payment.paths"
import {
  takeawayAddItemsPath,
  takeawayCreatePath,
  takeawayListPath,
} from "@/app/router/paths/takeaway.paths"
import { Button, buttonVariants } from "@/components/ui/button"
import { SearchInput } from "@/components/common/SearchInput"
import { PageHeader } from "@/components/layout/PageHeader"
import { useToast } from "@/hooks/use-toast"
import { cn } from "@/lib/utils"
import { formatCurrency } from "@/lib/format"
import { useFloorWorkspace } from "./use-floor-workspace"

const AddDishPage = lazy(() => import("./add-dish"))

const steps = {
  PENDING: ["Chờ xác nhận", "bg-blue-50 text-blue-800"],
  PREPARING: ["Đang chế biến", "bg-amber-50 text-amber-900"],
  READY: ["Sẵn sàng giao", "bg-green-50 text-green-800"],
  EMPTY: ["Món đã hủy", "bg-surface-muted text-text-secondary"],
} as const

export function ServiceModeLinks({
  path,
  mode,
  count,
  tableCount = 0,
}: {
  path: string
  mode: "table" | "takeaway"
  count?: number
  tableCount?: number
}) {
  const modeClass = (active: boolean) =>
    cn(
      buttonVariants({ variant: "ghost" }),
      "px-3 text-base sm:px-5",
      active
        ? "bg-neutral-900 text-white hover:bg-neutral-800 hover:text-white"
        : "text-text-primary",
    )

  return (
    <nav
      aria-label="Hình thức phục vụ"
      className="flex flex-wrap items-center gap-2 px-4 pt-4 sm:px-8"
    >
      <div className="inline-flex gap-1 rounded-xl border border-border-default bg-surface-card p-1 shadow-xs">
        <Link
          to={path}
          aria-current={mode === "table" ? "page" : undefined}
          className={modeClass(mode === "table")}
        >
          <Utensils aria-hidden="true" /> Tại bàn{" "}
          <span className="rounded-full bg-white/15 px-2 text-xs">{tableCount}</span>
        </Link>
        <Link
          to={takeawayListPath(path)}
          aria-current={mode === "takeaway" ? "page" : undefined}
          className={modeClass(mode === "takeaway")}
        >
          <ShoppingBag aria-hidden="true" /> Mang về
          {count != null ? (
            <span
              className={cn(
                "rounded-full px-2 text-xs tabular-nums",
                "bg-brand-primary text-text-on-brand",
              )}
            >
              {count}
            </span>
          ) : null}
        </Link>
      </div>
      <Link
        to={takeawayCreatePath(path)}
        className={cn(
          buttonVariants({ size: "sm" }),
          "ml-auto md:hidden",
          mode === "table" && "hidden",
        )}
      >
        + Đơn mang về
      </Link>
    </nav>
  )
}

export function TakeawayOrders({
  branchId,
  tableMapPath,
}: {
  branchId: number
  tableMapPath: string
}) {
  const { toast } = useToast()
  const navigate = useNavigate()
  const role = useAppSelector(({ auth: state }) => state.role)
  const { allowed: canAlsoServe } = useCashierWaiter()
  const kitchenPath =
    role === APP_ROLE.RESTAURANT_ADMIN
      ? RESTAURANT_ADMIN_PATHS.ORDER_AND_PREP
      : role === APP_ROLE.BRANCH_MANAGER
        ? BRANCH_MANAGER_PATHS.ORDER_AND_PREP
        : role === APP_ROLE.WAITER
          ? WAITER_PATHS.ORDER_AND_PREP
          : canAlsoServe
            ? CASHIER_PATHS.ORDER_AND_PREP
            : undefined
  const list = useTakeawayOrders(branchId)
  const handoff = useHandoffTakeaway(branchId)
  const [paying, setPaying] = useState<number | null>(null)
  const [search, setSearch] = useState("")
  const splitView = useFloorWorkspace()
  const [params, setParams] = useSearchParams()
  const selectedId = Number(params.get("order"))
  function setSelectedId(id: number) {
    const next = new URLSearchParams(params)
    next.set("order", String(id))
    setParams(next, { replace: true })
  }
  const [filter, setFilter] = useState("ALL")
  const { data: tables } = useTablesByBranch(branchId)
  const filters = [
    { key: "ALL", label: "Tất cả", matches: () => true },
    {
      key: "PENDING",
      label: "Chờ xác nhận",
      matches: (order: TakeawayOrder) => order.kitchenStatus === "PENDING",
    },
    {
      key: "PREPARING",
      label: "Đang chế biến",
      matches: (order: TakeawayOrder) => order.kitchenStatus === "PREPARING",
    },
    { key: "UNPAID", label: "Chưa thanh toán", matches: (order: TakeawayOrder) => !order.paid },
  ]
  const [addingTo, setAddingTo] = useState<number>()
  const paymentPaths = getStaffPaymentPaths(role)
  const orders = list.data ?? []
  const query = search.trim().toLocaleLowerCase("vi-VN")
  const visibleOrders = orders.filter(
    (order) =>
      (filters.find((item) => item.key === filter)?.matches(order) ?? true) &&
      `${order.label} ${order.customerName ?? ""}`.toLocaleLowerCase("vi-VN").includes(query),
  )
  const selected =
    !list.isError && (visibleOrders.find((order) => order.id === selectedId) ?? visibleOrders[0])

  async function pay(order: TakeawayOrder) {
    if (!paymentPaths || paying != null) return
    setPaying(order.id)
    try {
      if (order.sessionStatus === "SERVING") {
        await requestPayment(order.id)
        void list.refetch()
      }
      navigate(generatePath(paymentPaths.CHECKOUT, { tableSessionId: String(order.id) }))
    } catch (error) {
      toast({
        title: "Chưa thể mở thanh toán",
        description: error instanceof Error ? error.message : "Hãy thử lại.",
        variant: "danger",
      })
      void list.refetch()
    } finally {
      setPaying(null)
    }
  }

  if (addingTo !== undefined) {
    return (
      <Suspense
        fallback={
          <p role="status" className="p-6">
            Đang tải thực đơn…
          </p>
        }
      >
        <AddDishPage
          takeaway
          workspace={{ orderId: addingTo, onBack: () => setAddingTo(undefined) }}
        />
      </Suspense>
    )
  }

  function orderStatus(order: TakeawayOrder) {
    return (
      <div className="flex flex-wrap gap-2 text-xs font-semibold">
        <span className={cn("rounded-full px-2 py-1", steps[order.kitchenStatus][1])}>
          {steps[order.kitchenStatus][0]}
        </span>
        <span
          className={cn(
            "rounded-full px-2 py-1",
            order.paid ? "bg-green-50 text-green-800" : "bg-surface-muted text-text-secondary",
          )}
        >
          {order.paid ? "Đã thanh toán" : "Chưa thanh toán"}
        </span>
      </div>
    )
  }

  function orderActions(order: TakeawayOrder) {
    return (
      <>
        {order.paid && order.invoiceId != null && paymentPaths && (
          <Link
            to={generatePath(paymentPaths.E_INVOICE, { invoiceId: String(order.invoiceId) })}
            className={buttonVariants({ variant: "ghost", size: "sm" })}
          >
            Xem hóa đơn
          </Link>
        )}
        {!order.paid && order.sessionStatus === "WAITING_FOR_PAY" && order.invoiceId != null && (
          <p className="text-sm text-text-secondary">
            Đã lập hóa đơn. Tiếp tục thanh toán để hoàn tất đơn.
          </p>
        )}
        {!order.paid &&
          order.sessionStatus === "WAITING_FOR_PAY" &&
          order.invoiceId == null &&
          order.canAddTakeawayItems == null && (
            <p className="text-sm text-text-secondary">
              Cần cập nhật máy chủ để thêm món vào đơn này.
            </p>
          )}
        {!order.paid && (
          <div className="mt-auto flex flex-wrap gap-2 empty:hidden">
            {(order.canAddTakeawayItems ?? order.sessionStatus === "SERVING") &&
              (splitView ? (
                <Button
                  type="button"
                  className="w-full"
                  onClick={() => {
                    setSelectedId(order.id)
                    setAddingTo(order.id)
                  }}
                >
                  <Plus aria-hidden="true" /> Thêm món
                </Button>
              ) : (
                <Link
                  to={takeawayAddItemsPath(tableMapPath, order.id)}
                  className={cn(buttonVariants(), "min-w-32 flex-1")}
                >
                  <Plus aria-hidden="true" /> Thêm món
                </Link>
              ))}
            {paymentPaths && order.kitchenStatus !== "EMPTY" && (
              <Button
                type="button"
                variant="outline"
                className="min-w-32 flex-1"
                disabled={paying != null}
                onClick={() => void pay(order)}
              >
                Thanh toán
              </Button>
            )}
          </div>
        )}
        {kitchenPath &&
          (order.kitchenStatus === "PENDING" || order.kitchenStatus === "PREPARING") && (
            <Link
              to={kitchenPath}
              className={cn(
                buttonVariants({ variant: "ghost" }),
                "min-h-11 w-full whitespace-normal text-center",
              )}
            >
              Mở trong Gọi món &amp; Chế biến
            </Link>
          )}
        {order.paid && order.kitchenStatus === "READY" && (
          <Button
            type="button"
            disabled={handoff.isPending}
            onClick={() =>
              handoff.mutate(order.id, {
                onSuccess: () => toast({ title: `Đã giao ${order.label}`, variant: "success" }),
                onError: (error) =>
                  toast({
                    title: "Chưa thể giao đơn",
                    description: error.message,
                    variant: "danger",
                  }),
              })
            }
          >
            Đã giao khách
          </Button>
        )}
      </>
    )
  }

  return (
    <div className="flex min-h-full flex-col bg-surface-page lg:h-dvh lg:min-h-0 lg:flex-none">
      <PageHeader
        title="Đơn mang về"
        subtitle={`${orders.length} đơn tại quầy`}
        actions={
          <Link to={takeawayCreatePath(tableMapPath)} className={buttonVariants()}>
            <ShoppingBag aria-hidden="true" /> + Đơn mang về mới
          </Link>
        }
      />
      <div className={splitLayoutClass}>
        <div className="min-w-0 lg:overflow-y-auto">
          <ServiceModeLinks
            path={tableMapPath}
            mode="takeaway"
            count={orders.length}
            tableCount={tables?.filter((table) => table.status !== "INACTIVE").length}
          />
          <div className="space-y-4 p-4 sm:p-8">
            {orders.length > 0 && (
              <SearchInput
                aria-label="Tìm đơn mang về"
                placeholder="Tìm mã đơn hoặc tên khách…"
                className="max-w-80 border-border-default bg-surface-card"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                onClear={() => setSearch("")}
              />
            )}
            <div role="group" aria-label="Lọc đơn mang về" className="flex flex-wrap gap-2">
              {filters.map((item) => (
                <FilterPill
                  key={item.key}
                  active={filter === item.key}
                  count={orders.filter(item.matches).length}
                  onClick={() => setFilter(item.key)}
                >
                  {item.label}
                </FilterPill>
              ))}
            </div>
            {list.isPending ? (
              <p role="status">Đang tải đơn mang về…</p>
            ) : list.isError ? (
              <div role="alert" className="space-y-2">
                <p>Không tải được đơn mang về.</p>
                <Button type="button" variant="outline" onClick={() => void list.refetch()}>
                  Thử lại
                </Button>
              </div>
            ) : visibleOrders.length === 0 ? (
              <p className="rounded-card border border-border-default bg-surface-card p-6 text-center text-text-secondary">
                {query || filter !== "ALL"
                  ? "Không tìm thấy đơn mang về phù hợp."
                  : "Chưa có đơn mang về đang xử lý."}
              </p>
            ) : (
              <ul className="grid gap-3 sm:grid-cols-2">
                {visibleOrders.map((order) => (
                  <li
                    key={order.id}
                    className={cn(
                      "min-w-0 rounded-card border border-l-4 bg-surface-card",
                      splitView
                        ? selected && selected.id === order.id
                          ? "border-brand-primary ring-1 ring-brand-primary"
                          : "border-border-default"
                        : "flex flex-col gap-3 border-border-default p-4",
                      order.kitchenStatus === "PENDING" && "border-l-blue-700",
                      order.kitchenStatus === "PREPARING" && "border-l-amber-500",
                    )}
                  >
                    {splitView ? (
                      <button
                        type="button"
                        aria-pressed={Boolean(selected && selected.id === order.id)}
                        onClick={() => setSelectedId(order.id)}
                        className="grid w-full cursor-pointer gap-2 rounded-card p-3 text-left focus-visible:outline-2 focus-visible:outline-brand-primary"
                      >
                        <span className="flex flex-wrap items-center justify-between gap-2 font-bold">
                          {order.label}
                          {order.openedAt && (
                            <span className="text-xs font-normal text-text-secondary">
                              {formatDuration(
                                (Date.now() - new Date(order.openedAt).getTime()) / 60000,
                              )}{" "}
                              trước
                            </span>
                          )}
                        </span>
                        <span className="text-sm text-text-secondary">
                          {[order.customerName, `${order.portions} phần`]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                        {orderStatus(order)}
                        {selected && selected.id === order.id && (
                          <TakeawayCardAmount sessionId={order.id} />
                        )}
                      </button>
                    ) : (
                      <>
                        <div>
                          <h2 className="font-bold">{order.label}</h2>
                          <p className="text-sm text-text-secondary">
                            {[order.customerName, `${order.portions} phần`]
                              .filter(Boolean)
                              .join(" · ")}
                          </p>
                        </div>
                        {orderStatus(order)}
                        <TakeawayItems sessionId={order.id} />
                        {orderActions(order)}
                      </>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
        {splitView && (
          <aside
            aria-label="Chi tiết đơn mang về"
            className="flex min-h-0 min-w-0 flex-col border-l border-border-default bg-surface-card"
          >
            {selected ? (
              <>
                <header className="space-y-2 border-b border-border-default p-4">
                  <h2 className="text-lg font-bold">{selected.label}</h2>
                  <p className="text-sm text-text-secondary">
                    {[
                      selected.customerName,
                      `${selected.portions} phần`,
                      selected.openedAt
                        ? `Tạo lúc ${new Date(selected.openedAt).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })}`
                        : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                  {orderStatus(selected)}
                </header>
                <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
                  <h3 className="text-xs font-bold uppercase text-text-secondary">Món trong đơn</h3>
                  <TakeawayItemList key={selected.id} sessionId={selected.id} />
                </div>
                <footer className="shrink-0 space-y-2 border-t border-border-default p-4">
                  <TakeawayTotal sessionId={selected.id} />
                  {orderActions(selected)}
                </footer>
              </>
            ) : (
              <div className="grid flex-1 place-content-center justify-items-center gap-3 p-5 text-center">
                <ShoppingBag aria-hidden="true" className="size-9 text-text-tertiary" />
                <h2 className="font-semibold">Chi tiết đơn mang về</h2>
              </div>
            )}
          </aside>
        )}
      </div>
    </div>
  )
}

function TakeawayItems({ sessionId }: { sessionId: number }) {
  const [open, setOpen] = useState(false)
  return (
    <details onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className="cursor-pointer text-sm font-semibold text-text-secondary">
        Xem món
      </summary>
      {open && <TakeawayItemList sessionId={sessionId} />}
    </details>
  )
}

function TakeawayItemList({ sessionId }: { sessionId: number }) {
  const details = useOrderDetailsBySession(sessionId)
  if (details.isPending)
    return (
      <p role="status" className="text-sm text-text-secondary">
        Đang tải món…
      </p>
    )
  if (details.isError)
    return (
      <Button type="button" size="sm" variant="link" onClick={() => void details.refetch()}>
        Tải lại món
      </Button>
    )
  const items = details.data?.filter((item) => item.status !== "CANCELLED") ?? []
  if (!items.length) return <p className="text-sm text-text-secondary">Chưa có món trong đơn.</p>
  return (
    <ul className="divide-y divide-border-default">
      {items.map((item) => (
        <li key={item.id} className="space-y-1 py-2.5 text-sm">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <span className="min-w-0 font-semibold wrap-anywhere">{item.dishName}</span>
            <span className="flex flex-wrap items-center gap-2">
              <StatusBadge type="orderDetail" status={item.status} />
              <span className="tabular-nums">×{item.quantity}</span>
              <span className="font-semibold tabular-nums">
                {formatCurrency(item.price ?? item.priceAtOrderTime * item.quantity)}
              </span>
            </span>
          </div>
          {item.options?.length ? (
            <p className="text-xs text-text-secondary">
              {item.options.map((option) => option.optionItemName).join(" · ")}
            </p>
          ) : null}
          {item.note ? <p className="text-xs text-text-secondary">{item.note}</p> : null}
        </li>
      ))}
    </ul>
  )
}

function TakeawayCardAmount({ sessionId }: { sessionId: number }) {
  const amount = useBillPreview(sessionId).data?.grandTotal
  return typeof amount === "number" ? (
    <strong className="text-right tabular-nums">{formatCurrency(amount)}</strong>
  ) : null
}

function TakeawayTotal({ sessionId }: { sessionId: number }) {
  const bill = useBillPreview(sessionId)
  const amount = bill.data?.grandTotal
  return (
    <div className="flex items-center justify-between gap-2 font-bold">
      <span>Tổng cộng</span>
      <span className="text-lg text-brand-primary">
        {typeof amount === "number" ? formatCurrency(amount) : "—"}
      </span>
    </div>
  )
}
