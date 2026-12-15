import { useAppSelector } from "@/app/store"
import { getStaffPaymentPaths } from "@/app/router/paths/staff-payment.paths"
import { useCashierWaiter } from "@/hooks/use-cashier-waiter"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { useBillPreview, useOrderDetailsBySession } from "@/features/shared/floor-ops/api"
import { StatusBadge } from "@/components/common/StatusBadge"
import { formatCurrency } from "@/lib/format"
import * as React from "react"
import { useBlocker, useNavigate, useParams, generatePath } from "react-router-dom"
import { useQueryClient } from "@tanstack/react-query"
import { ChevronLeft, Search, ShoppingCart, Trash2, Utensils } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { QuantityStepper } from "@/components/common/QuantityStepper"
import { StickyActionBar } from "@/components/layout/StickyActionBar"
import { useToast } from "@/hooks/use-toast"
import { PageHeader } from "@/components/layout/PageHeader"
import { APP_ROLE } from "@/config/roles"
import {
  WAITER_PATHS,
  CASHIER_PATHS,
  BRANCH_MANAGER_PATHS,
  RESTAURANT_ADMIN_PATHS,
} from "@/app/router/paths"
import { ROLE_HOME } from "@/app/router/RoleHomeRedirect"
import { useGoBack } from "@/hooks/use-go-back"
import { cn } from "@/lib/utils"
import { getDishOptionGroupsByDish } from "@/api/dish-option-groups.api"
import { takeawayOrdersKey, useCreateTakeaway } from "@/api/takeaway-orders.api"
import { takeawayListPath } from "@/app/router/paths/takeaway.paths"
import { qk } from "@/lib/query-keys"
import { useTableSession, useBranchMenu, useCreateOrder } from "@/features/shared/floor-ops/api"
import type { BranchMenuItem, DishOptionGroup, OptionItem } from "@/types/models"
import type { OrderDetailAddRequest } from "@/types/requests"
import { DishOptionPicker, getUnitPrice } from "./DishOptionPicker"

const formatVnd = formatCurrency

const ALL_CATEGORY_ID = "all"
const MAX_LINE_QUANTITY = 999

interface SelectedLine {
  id: number
  dish: BranchMenuItem
  options: OptionItem[]
  configurable: boolean
  quantity: number
  note: string
  isTakeAway?: boolean
}

/**
 * Thêm món vào bàn — dùng chung Phục vụ / QL chi nhánh / Quản trị NH
 * Nguồn: nút "+ Thêm món vào bàn" ở màn Order chi tiết (@/features/shared/floor-ops/order-detail)
 *
 * API:
 *  - GET /table-sessions/{id}       → lấy branchId + tên bàn để load đúng menu chi nhánh
 *  - GET /branches/{branchId}/menu  → danh sách món (đã resolve giá đè + trạng thái còn/hết)
 *  - POST /orders                   → tạo 1 lượt gọi món mới { tableSessionId, items[], orderedById }
 *    (giống hệt cơ chế "Lượt 1, Lượt 2..." mà khách tự gọi qua QR — chỉ khác `orderedById`
 *    được set = tài khoản nhân viên đang thao tác)
 *
 */
type DishWorkspace = { orderId: number; onBack: () => void }

export default function AddDishPage({
  takeaway = false,
  workspace,
}: { takeaway?: boolean; workspace?: DishWorkspace } = {}) {
  const params = useParams<{ orderId: string }>()
  const orderId = workspace ? String(workspace.orderId) : params.orderId
  const activeBranch = useAppSelector(({ auth: state }) => state.branchId)
  return (
    <AddDishForm
      key={takeaway ? `takeaway-${activeBranch}-${orderId ?? "new"}` : orderId}
      orderId={orderId}
      takeaway={takeaway}
      onBack={workspace?.onBack}
    />
  )
}

function AddDishForm({
  orderId,
  takeaway,
  onBack,
}: {
  orderId?: string
  takeaway: boolean
  onBack?: () => void
}) {
  const { toast } = useToast()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const account = useAppSelector(({ auth: s }) => s.account)
  const activeBranch = useAppSelector(({ auth: s }) => s.branchId)

  const parsedId = Number(orderId)
  const tableSessionId = Number.isSafeInteger(parsedId) && parsedId > 0 ? parsedId : undefined
  const creatingTakeaway = takeaway && orderId === undefined
  const addingToTakeaway = takeaway && !creatingTakeaway

  const role = useAppSelector(({ auth: s }) => s.role)
  const { allowed: canAlsoServe } = useCashierWaiter()
  /**
   * Nút "Quay lại" ở đây nói rõ "Về Order chi tiết", nên fallback cũng phải là Order chi tiết
   * của ĐÚNG vai trò (màn này dùng chung cho Phục vụ / QL chi nhánh / Quản trị NH). Thiếu
   * `:orderId` (không xảy ra khi đi đúng route) thì lùi về Sơ đồ bàn của vai trò.
   */
  const orderDetailPath =
    role === APP_ROLE.BRANCH_MANAGER
      ? BRANCH_MANAGER_PATHS.ORDER_DETAIL
      : role === APP_ROLE.RESTAURANT_ADMIN
        ? RESTAURANT_ADMIN_PATHS.ORDER_DETAIL
        : role === APP_ROLE.CASHIER
          ? CASHIER_PATHS.ORDER_DETAIL
          : WAITER_PATHS.ORDER_DETAIL
  const tableMapPath = role ? ROLE_HOME[role] : WAITER_PATHS.TABLE_MAP
  const takeawayPath = takeawayListPath(tableMapPath)
  const goBack = useGoBack(
    orderId
      ? generatePath(orderDetailPath, { orderId })
      : role
        ? ROLE_HOME[role]
        : WAITER_PATHS.TABLE_MAP,
  )

  const sessionQuery = useTableSession(tableSessionId)
  const session = sessionQuery.data
  const canEditTable =
    takeaway ||
    !onBack ||
    (session?.status === "SERVING" &&
      session.branchId === activeBranch &&
      (role !== APP_ROLE.CASHIER || canAlsoServe))
  const bill = useBillPreview(tableSessionId)
  const details = useOrderDetailsBySession(tableSessionId)
  const ordered = details.data?.filter((item) => item.status !== "CANCELLED") ?? []
  const editableTakeaway =
    session?.takeaway &&
    session.branchId === activeBranch &&
    (session.canAddTakeawayItems ?? session.status === "SERVING")
  const branchId = creatingTakeaway
    ? (activeBranch ?? undefined)
    : addingToTakeaway && !editableTakeaway
      ? undefined
      : session?.branchId
  const showPackingOption = !takeaway && !session?.takeaway

  const { data: menuItems = [], isLoading: menuLoading, error: menuError } = useBranchMenu(branchId)

  const createOrderMutation = useCreateOrder()
  const createTakeaway = useCreateTakeaway()
  const [customerName, setCustomerName] = React.useState("")
  const checkoutPaths = getStaffPaymentPaths(role)
  const submittingRef = React.useRef(false)

  const [searchText, setSearchText] = React.useState("")
  const [activeCategoryId, setActiveCategoryId] = React.useState<string>(ALL_CATEGORY_ID)
  const [selected, setSelected] = React.useState<SelectedLine[]>([])
  const [leaving, setLeaving] = React.useState(false)
  const allowExit = React.useRef(false)
  const blocker = useBlocker(() => selected.length > 0 && !allowExit.current)
  const [picker, setPicker] = React.useState<{
    dish: BranchMenuItem
    groups: DishOptionGroup[]
    line?: SelectedLine
  } | null>(null)
  const [loadingDishId, setLoadingDishId] = React.useState<number>()
  const loadingOptions = React.useRef(false)
  const triggerRef = React.useRef<HTMLButtonElement>(null)
  const searchRef = React.useRef<HTMLInputElement>(null)
  const nextId = React.useRef(0)

  // Chỉ hiển thị món chưa bị ẩn ở chi nhánh này
  const visibleItems = React.useMemo(() => menuItems.filter((item) => !item.isHidden), [menuItems])

  // Tab danh mục suy ra trực tiếp từ dữ liệu món thật, giống MenuPage của khách
  const categoryTabs = React.useMemo(() => {
    const seen = new Map<number, string>()
    visibleItems.forEach((item) => {
      if (!seen.has(item.categoryId)) {
        seen.set(item.categoryId, item.categoryName || `Danh mục ${item.categoryId}`)
      }
    })
    return [
      { id: ALL_CATEGORY_ID, label: "Tất cả" },
      ...Array.from(seen.entries()).map(([id, label]) => ({ id: String(id), label })),
    ]
  }, [visibleItems])

  const filteredItems = React.useMemo(() => {
    let filtered = visibleItems

    if (activeCategoryId !== ALL_CATEGORY_ID) {
      filtered = filtered.filter((d) => String(d.categoryId) === activeCategoryId)
    }

    if (searchText.trim()) {
      const q = searchText.toLowerCase().trim()
      filtered = filtered.filter(
        (d) => d.dishName.toLowerCase().includes(q) || d.description?.toLowerCase().includes(q),
      )
    }

    return filtered
  }, [visibleItems, activeCategoryId, searchText])

  function addDish(dish: BranchMenuItem, options: OptionItem[], configurable = false) {
    const id = nextId.current++
    setSelected((prev) => {
      const existing = prev.find(
        (line) =>
          line.dish.dishId === dish.dishId &&
          !line.note &&
          !line.isTakeAway &&
          line.quantity < MAX_LINE_QUANTITY &&
          line.options.length === options.length &&
          line.options.every((item) => options.some((option) => item.id === option.id)),
      )
      return existing
        ? prev.map((line) =>
            line.id === existing.id
              ? { ...line, dish, options, configurable, quantity: line.quantity + 1 }
              : line,
          )
        : [...prev, { id, dish, options, configurable, quantity: 1, note: "" }]
    })
  }

  async function chooseDish(dish: BranchMenuItem, trigger: HTMLButtonElement, line?: SelectedLine) {
    if (loadingOptions.current || submittingRef.current) return
    loadingOptions.current = true
    setLoadingDishId(dish.dishId)
    try {
      const groups = await queryClient.fetchQuery({
        queryKey: qk.dishOptionGroups.byDish(dish.dishId),
        queryFn: () => getDishOptionGroupsByDish(dish.dishId),
        staleTime: 0,
        retry: false,
      })
      if (!groups.length && !line) {
        addDish(dish, [])
      } else {
        triggerRef.current = trigger
        setPicker({ dish, groups, line })
      }
    } catch {
      toast({
        title: "Không tải được tùy chọn món",
        description: "Hãy bấm lại vào món để thử lại.",
        variant: "danger",
      })
    } finally {
      loadingOptions.current = false
      setLoadingDishId(undefined)
      if (!triggerRef.current && trigger.isConnected) trigger.focus()
    }
  }

  function updateLine(
    id: number,
    update: Partial<
      Pick<SelectedLine, "note" | "quantity" | "options" | "configurable" | "isTakeAway">
    >,
  ) {
    setSelected((prev) => prev.map((line) => (line.id === id ? { ...line, ...update } : line)))
  }

  const totalQuantity = selected.reduce((sum, line) => sum + line.quantity, 0)
  const totalAmount = selected.reduce(
    (sum, line) =>
      line.dish.soldByWeight ? sum : sum + getUnitPrice(line.dish, line.options) * line.quantity,
    0,
  )
  const hasWeightedDish = selected.some((line) => line.dish.soldByWeight)
  const sending = createOrderMutation.isPending || createTakeaway.isPending
  const busy = loadingDishId !== undefined || sending

  function exitEditor() {
    if (onBack) onBack()
    else if (takeaway) navigate(takeawayPath)
    else goBack()
  }

  function askToLeave() {
    if (selected.length) setLeaving(true)
    else exitEditor()
  }

  function leaveAfterSave() {
    allowExit.current = true
    if (blocker.state === "blocked") blocker.proceed()
    else exitEditor()
  }

  async function handleConfirm() {
    if (busy || !canEditTable) return
    if (!selected.length || submittingRef.current || !branchId) return

    const items: OrderDetailAddRequest[] = selected.map((line) => ({
      dishId: line.dish.dishId,
      quantity: line.quantity,
      note: line.note.trim() || undefined,
      optionItemIds: line.options.length ? line.options.map((option) => option.id) : undefined,
      isTakeAway: line.isTakeAway || undefined,
    }))

    submittingRef.current = true
    try {
      if (creatingTakeaway) {
        const order = await createTakeaway.mutateAsync({
          branchId,
          customerName: customerName.trim() || undefined,
          items,
        })
        toast({ title: `Đã gửi bếp · ${order.label}`, variant: "success" })
        allowExit.current = true
        if (blocker.state === "blocked") blocker.proceed()
        else navigate(takeawayPath, { replace: true })
        return
      }
      if (!tableSessionId) return
      await createOrderMutation.mutateAsync({
        tableSessionId,
        items,
        orderedById: account?.id,
      })
      void queryClient.invalidateQueries({ queryKey: qk.tableSessions.billPreview(tableSessionId) })
      if (addingToTakeaway) {
        void queryClient.invalidateQueries({ queryKey: takeawayOrdersKey(branchId) })
        toast({ title: `Đã gửi thêm món · Mang về #${tableSessionId}`, variant: "success" })
        leaveAfterSave()
        return
      }
      toast({
        title: "Đã thêm món vào bàn",
        description: hasWeightedDish
          ? `${totalQuantity} món · Có món chờ cân`
          : `${totalQuantity} món · ${formatVnd(totalAmount)}`,
        variant: "success",
      })
      leaveAfterSave()
    } catch (error) {
      if (addingToTakeaway) void sessionQuery.refetch()
      toast({
        title: "Không thể thêm món",
        description: error instanceof Error ? error.message : "Vui lòng thử lại.",
        variant: "danger",
      })
    } finally {
      submittingRef.current = false
    }
  }

  const tableName = session?.tableName || `Bàn #${tableSessionId}`
  const title = creatingTakeaway
    ? "Tạo đơn mang về"
    : addingToTakeaway
      ? tableSessionId
        ? `Thêm món · Mang về #${tableSessionId}`
        : "Thêm món mang về"
      : `Thêm món cho ${tableName}`
  const submitLabel = sending
    ? "Đang gửi…"
    : creatingTakeaway
      ? "Gửi bếp"
      : addingToTakeaway
        ? "Gửi thêm món"
        : `Gửi bếp${totalQuantity ? ` (${totalQuantity} món)` : ""}`

  const header = (
    <PageHeader
      title={title}
      mobileSubtitle=""
      actions={
        <button
          type="button"
          onClick={askToLeave}
          className="inline-flex items-center gap-1 text-sm font-medium text-text-tertiary hover:text-text-primary transition-colors cursor-pointer"
        >
          <ChevronLeft className="size-4" /> {takeaway ? "Về đơn mang về" : "Về sơ đồ bàn"}
        </button>
      }
    />
  )

  if (addingToTakeaway && !editableTakeaway) {
    return (
      <div className="flex flex-1 flex-col min-h-screen bg-surface-page">
        {header}
        <div className="space-y-3 p-6 sm:p-8">
          {tableSessionId != null && sessionQuery.isPending ? (
            <p role="status">Đang tải đơn mang về…</p>
          ) : sessionQuery.isError && !session ? (
            <>
              <p role="alert">Không tải được đơn mang về.</p>
              <Button variant="outline" onClick={() => void sessionQuery.refetch()}>
                Thử lại
              </Button>
            </>
          ) : session?.takeaway &&
            session.status === "WAITING_FOR_PAY" &&
            session.canAddTakeawayItems == null ? (
            <p role="alert">
              Máy chủ đang chạy phiên bản cũ. Hãy khởi động lại backend để thêm món cho đơn đang chờ
              thanh toán.
            </p>
          ) : (
            <p role="alert">Đơn mang về đã lập hóa đơn hoặc không còn mở để thêm món.</p>
          )}
          <Button variant="ghost" className="md:hidden" onClick={() => navigate(takeawayPath)}>
            Về đơn mang về
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div className={cn("flex flex-1 flex-col bg-surface-page", "min-h-screen")}>
      {header}
      <div
        className={cn(
          "flex flex-1 flex-col items-start gap-6 p-6 sm:p-8 lg:flex-row",
          onBack && "lg:gap-4 lg:p-4",
        )}
      >
        {/* ============================================================
            2. CỘT TRÁI: DANH SÁCH MÓN (menu chi nhánh)
            ============================================================ */}
        <div className="w-full min-w-0 flex-1 rounded-2xl border border-border-default/60 bg-surface-card p-6 shadow-xs">
          {!canEditTable && session && (
            <p role="status" className="mb-3 text-sm text-status-warning">
              Phiên bàn hiện không thể nhận thêm món.
            </p>
          )}
          <div className="relative">
            <Search className="absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-text-tertiary" />
            <Input
              ref={searchRef}
              aria-label="Tìm món trong thực đơn"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Tìm món trong thực đơn..."
              className="pl-10"
            />
          </div>

          <div className="mt-4 flex max-w-full gap-2.5 overflow-x-auto pb-1 max-md:overscroll-x-contain md:[-ms-overflow-style:none] md:[scrollbar-width:none] md:[&::-webkit-scrollbar]:hidden">
            {categoryTabs.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setActiveCategoryId(c.id)}
                className={cn(
                  "h-9 shrink-0 rounded-full px-4 text-sm transition-all whitespace-nowrap max-md:h-auto max-md:min-h-11 max-md:max-w-full max-md:whitespace-normal max-md:wrap-anywhere max-md:py-1",
                  c.id === activeCategoryId
                    ? "bg-brand-primary font-bold text-white"
                    : "border border-border-default bg-surface-card font-medium text-text-secondary hover:border-border-strong",
                )}
              >
                {c.label}
              </button>
            ))}
          </div>

          <div className="mt-5">
            {menuLoading ? (
              <p className="py-8 text-center text-text-tertiary">Đang tải thực đơn...</p>
            ) : menuError ? (
              <p className="py-8 text-center text-status-danger">
                Không thể tải thực đơn. Vui lòng thử lại.
              </p>
            ) : filteredItems.length === 0 ? (
              <p className="py-8 text-center text-text-tertiary">Không tìm thấy món phù hợp.</p>
            ) : (
              <div
                className={cn(
                  "grid grid-cols-1 gap-3 sm:grid-cols-2",
                  "xl:grid-cols-3 2xl:grid-cols-4",
                )}
              >
                {filteredItems.map((dish) => {
                  const outOfStock = dish.stockStatus === "OUT_OF_STOCK"
                  const inCart = selected.reduce(
                    (sum, line) => (line.dish.dishId === dish.dishId ? sum + line.quantity : sum),
                    0,
                  )
                  return (
                    <button
                      key={dish.dishId}
                      type="button"
                      disabled={!canEditTable || outOfStock || createOrderMutation.isPending}
                      aria-busy={loadingDishId === dish.dishId || undefined}
                      onClick={(event) => void chooseDish(dish, event.currentTarget)}
                      className={cn(
                        "relative flex min-w-0 flex-col items-stretch gap-2 rounded-xl border p-2.5 text-left transition-colors cursor-pointer",
                        outOfStock
                          ? "cursor-not-allowed border-border-default/60 bg-surface-muted/50 opacity-60"
                          : inCart
                            ? "border-brand-primary bg-brand-primary-subtle"
                            : "border-border-default bg-surface-card hover:border-border-strong",
                      )}
                    >
                      <div className="flex aspect-[4/3] w-full items-center justify-center overflow-hidden rounded-lg bg-surface-muted text-xl">
                        {dish.imageUrl ? (
                          <img
                            src={dish.imageUrl}
                            alt={dish.dishName}
                            className="size-full object-cover"
                          />
                        ) : (
                          <Utensils aria-hidden="true" className="size-5 text-text-tertiary" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="wrap-anywhere text-sm font-bold text-text-primary">
                          {dish.dishName}
                        </p>
                        <p className="mt-0.5 text-sm font-semibold text-brand-primary">
                          {formatVnd(dish.effectivePrice)}
                          {dish.soldByWeight ? " / kg" : ""}
                        </p>
                        {outOfStock ? (
                          <p className="mt-0.5 text-xs font-medium text-status-danger">Hết hàng</p>
                        ) : loadingDishId === dish.dishId ? (
                          <p className="mt-0.5 text-xs text-text-secondary">Đang tải tùy chọn…</p>
                        ) : inCart > 0 ? (
                          <span
                            aria-label={`Đã chọn ${inCart}`}
                            className="absolute right-4 top-4 grid size-7 place-items-center rounded-full bg-brand-primary text-xs font-bold text-text-on-brand"
                          >
                            {inCart}
                          </span>
                        ) : null}
                      </div>
                    </button>
                  )
                })}
              </div>
            )}
          </div>
        </div>

        {/* ============================================================
            3. CỘT PHẢI: GIỎ TẠM + XÁC NHẬN
            ============================================================ */}
        {
          <div className={cn("w-full shrink-0", onBack ? "lg:w-[min(38%,24rem)]" : "lg:w-[380px]")}>
            <div className="sticky top-6 flex flex-col rounded-2xl border border-border-default/60 bg-surface-card p-6 shadow-xs">
              {tableSessionId && (
                <details className="mb-4 rounded-lg border border-border-default px-3">
                  <summary className="cursor-pointer py-3 text-sm font-semibold">
                    Đã gọi · {ordered.reduce((sum, item) => sum + item.quantity, 0)} món ·{" "}
                    {typeof bill.data?.grandTotal === "number"
                      ? formatCurrency(bill.data.grandTotal)
                      : "—"}
                  </summary>
                  {details.isLoading ? (
                    <p className="pb-3 text-sm">Đang tải món…</p>
                  ) : (
                    <ul className="divide-y divide-border-default">
                      {ordered.map((item) => (
                        <li
                          key={item.id}
                          className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"
                        >
                          <span>
                            {item.quantity}× {item.dishName}
                          </span>
                          <StatusBadge type="orderDetail" status={item.status} />
                        </li>
                      ))}
                    </ul>
                  )}
                </details>
              )}
              <p className="flex items-center gap-2 text-sm font-bold text-text-primary">
                <ShoppingCart className="size-4" />
                Món mới · chưa gửi bếp ({totalQuantity})
              </p>
              {creatingTakeaway && (
                <label className="mt-4 block space-y-1.5 text-sm font-medium">
                  Tên khách <span className="text-text-secondary">(tùy chọn)</span>
                  <Input
                    value={customerName}
                    disabled={busy}
                    maxLength={100}
                    onChange={(event) => setCustomerName(event.target.value)}
                    placeholder="Tên để gọi khi đơn sẵn sàng"
                  />
                </label>
              )}

              {selected.length === 0 ? (
                <p className="mt-6 text-center text-sm text-text-tertiary">
                  Chọn món từ danh sách bên trái để thêm vào bàn.
                </p>
              ) : (
                <div className="mt-4 max-h-[50vh] space-y-3 overflow-y-auto pr-1">
                  {selected.map((line) => (
                    <div key={line.id} className="rounded-lg border border-border-default/60 p-3">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-sm font-semibold text-text-primary">
                          {line.dish.dishName}
                        </p>
                        <button
                          type="button"
                          onClick={() =>
                            setSelected((prev) => prev.filter((item) => item.id !== line.id))
                          }
                          disabled={busy}
                          aria-label="Bỏ món"
                          className="shrink-0 text-text-tertiary hover:text-status-danger transition-colors cursor-pointer"
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      </div>
                      {line.configurable ? (
                        <div className="mt-1 flex flex-wrap items-baseline gap-x-2 text-xs text-text-secondary">
                          {line.options.length ? (
                            <p className="min-w-0 break-words">
                              {line.options.map((option) => option.name).join(" · ")}
                            </p>
                          ) : null}
                          <Button
                            type="button"
                            variant="link"
                            size="sm"
                            className="h-auto p-0"
                            disabled={busy}
                            onClick={(event) =>
                              void chooseDish(line.dish, event.currentTarget, line)
                            }
                          >
                            Sửa tùy chọn
                          </Button>
                        </div>
                      ) : null}
                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                        <QuantityStepper
                          value={line.quantity}
                          onChange={(quantity) => updateLine(line.id, { quantity })}
                          inputLabel={`Số lượng ${line.dish.dishName}`}
                          max={MAX_LINE_QUANTITY}
                          disabled={busy}
                          variant="simple"
                          className="min-h-11 [&>button]:size-11"
                        />
                        <span className="text-sm font-bold text-text-primary">
                          {line.dish.soldByWeight
                            ? `${formatVnd(getUnitPrice(line.dish, line.options))}/kg · Chờ cân`
                            : formatVnd(getUnitPrice(line.dish, line.options) * line.quantity)}
                        </span>
                      </div>
                      <input
                        value={line.note}
                        onChange={(e) => updateLine(line.id, { note: e.target.value })}
                        disabled={sending}
                        placeholder="Ghi chú (vd: ít cay)..."
                        className="mt-2 w-full rounded-md border border-border-default bg-surface-page px-2.5 py-1.5 text-xs text-text-primary placeholder:text-text-tertiary outline-none focus:border-brand-primary"
                      />
                      {showPackingOption && (
                        <label className="mt-2 inline-flex items-center gap-2 text-xs font-medium text-text-secondary">
                          <input
                            type="checkbox"
                            className="size-4 accent-brand-primary"
                            checked={Boolean(line.isTakeAway)}
                            disabled={busy}
                            onChange={(event) =>
                              updateLine(line.id, { isTakeAway: event.target.checked })
                            }
                          />
                          Đóng gói mang về
                        </label>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {/* Ẩn ở <md: tổng tiền + nút xác nhận đã nằm ở thanh thao tác cố định */}
              <div className="mt-5 hidden items-center justify-between border-t border-border-default/60 pt-4 md:flex">
                <span className="text-sm font-bold text-text-secondary">
                  {hasWeightedDish ? "Món mới · chưa gồm món cân" : "Món mới"}
                </span>
                <span className="text-xl font-bold text-text-primary">
                  {formatVnd(totalAmount)}
                </span>
              </div>

              {typeof bill.data?.grandTotal === "number" && (
                <div className="mt-2 flex items-center justify-between gap-2 text-sm">
                  <span>Tạm tính cả {takeaway ? "đơn" : "bàn"} (dự kiến)</span>
                  <strong className="text-brand-primary">
                    {formatVnd(bill.data.grandTotal + totalAmount)}
                  </strong>
                </div>
              )}
              <Button
                className="mt-4 hidden h-12 w-full text-base font-bold md:inline-flex"
                disabled={!canEditTable || !selected.length || busy}
                onClick={handleConfirm}
              >
                {submitLabel}
              </Button>
              {tableSessionId &&
                checkoutPaths &&
                (session?.status === "SERVING" || session?.status === "WAITING_FOR_PAY") && (
                  <Button
                    type="button"
                    variant="outline"
                    className="mt-2 hidden min-h-11 md:inline-flex"
                    disabled={sending}
                    onClick={() =>
                      navigate(generatePath(orderDetailPath, { orderId: String(tableSessionId) }))
                    }
                  >
                    Về đơn để thanh toán
                  </Button>
                )}
              {tableSessionId && (
                <Button
                  type="button"
                  variant="outline"
                  className="mt-2 hidden min-h-11 md:inline-flex"
                  onClick={askToLeave}
                  disabled={sending}
                >
                  {takeaway ? "Xong, về đơn mang về" : "Xong, về sơ đồ bàn"}
                </Button>
              )}
            </div>
          </div>
        }
      </div>

      {/* <md: giữ NGUYÊN tổng tiền cạnh nút xác nhận — bỏ tổng tiền thì nhân viên gửi
          order mà không thấy số tiền sẽ cộng vào bàn. */}
      <StickyActionBar>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-medium leading-tight text-text-tertiary">
            {hasWeightedDish ? "Tạm tính · chưa gồm món cân" : `Tổng cộng · ${totalQuantity} món`}
          </p>
          <p className="truncate text-base font-bold leading-tight text-text-primary">
            {formatVnd(totalAmount)}
          </p>
        </div>
        <Button
          className="h-11 shrink-0 px-5 font-bold"
          disabled={!canEditTable || !selected.length || busy}
          onClick={handleConfirm}
        >
          {submitLabel}
        </Button>
      </StickyActionBar>
      <Dialog
        open={leaving || blocker.state === "blocked"}
        onOpenChange={(open) => {
          if (!open && !sending) {
            setLeaving(false)
            if (blocker.state === "blocked") blocker.reset()
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Còn món chưa gửi bếp</DialogTitle>
            <DialogDescription>
              Bạn muốn gửi các món đã chọn trước khi rời thực đơn?
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={sending}
              onClick={() => {
                setLeaving(false)
                if (blocker.state === "blocked") blocker.reset()
              }}
            >
              Ở lại
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={sending}
              onClick={() => {
                setSelected([])
                leaveAfterSave()
              }}
            >
              Bỏ món mới
            </Button>
            <Button
              type="button"
              disabled={!canEditTable || busy}
              onClick={() => void handleConfirm()}
            >
              {submitLabel}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {picker ? (
        <DishOptionPicker
          dish={picker.dish}
          groups={picker.groups}
          initialOptions={picker.line?.options ?? []}
          editing={Boolean(picker.line)}
          onSave={(options) => {
            if (picker.line)
              updateLine(picker.line.id, { options, configurable: picker.groups.length > 0 })
            else addDish(picker.dish, options, true)
            setPicker(null)
          }}
          onClose={() => setPicker(null)}
          onRestoreFocus={() => {
            const trigger = triggerRef.current
            if (trigger?.isConnected && !trigger.disabled) trigger.focus()
            else searchRef.current?.focus()
            triggerRef.current = null
          }}
        />
      ) : null}
    </div>
  )
}
