import { useAppSelector } from "@/app/store"
import { ListPagination } from "@/components/common/ListPagination"
import { useListPagination } from "@/hooks/use-list-pagination"
import { useState } from "react"
import { useNavigate } from "react-router-dom"
import { Plus } from "lucide-react"
import { FAB } from "@/components/common/FAB"
import { FAB_POSITION_CLASS } from "@/components/layout/StickyActionBar"
import { PageHeader } from "@/components/layout/PageHeader"
import { Button } from "@/components/ui/button"
import { PromotionTable } from "./components/PromotionTable"
import { RESTAURANT_ADMIN_PATHS } from "@/app/router/paths"
import {
  useRestaurantPromotionList,
  useChangePromotionStatus,
  useDeletePromotion,
} from "@/api/promotions.api"
import { useToast } from "@/hooks/use-toast"
import { cn } from "@/lib/utils"
import type { Promotion } from "@/types/models"
import type { PromotionStatus } from "@/types/enums"

/**
 * Quản lý khuyến mãi — Phân hệ Quản trị nhà hàng (restaurant-admin)
 * Nguồn: QuanLy/Khuyến mãi.png
 *
 * Nghiệp vụ BR-22 (Hệ thống tự áp khi đủ điều kiện), BR-23 (Ưu tiên áp dụng)
 */
interface PromotionsPageProps {
  /** Base URI cho trang "Tạo khuyến mãi" — mặc định là của Quản trị NH. */
  createPath?: string
  /** Base URI cho trang "Chỉnh sửa khuyến mãi" — mặc định là của Quản trị NH. */
  editBasePath?: string
}

type FilterStatus = "ALL" | "ACTIVE" | "INACTIVE" | "EXPIRED"

const FILTER_TABS: { key: FilterStatus; label: string }[] = [
  { key: "ALL", label: "Tất cả" },
  { key: "ACTIVE", label: "Đang chạy" },
  { key: "INACTIVE", label: "Tạm dừng" },
  { key: "EXPIRED", label: "Hết hạn" },
]

export default function PromotionsPage({
  createPath = RESTAURANT_ADMIN_PATHS.PROMOTION_CREATE,
  editBasePath = RESTAURANT_ADMIN_PATHS.PROMOTIONS,
}: PromotionsPageProps = {}) {
  const navigate = useNavigate()
  const { toast } = useToast()
  const restaurantId = useAppSelector(({ auth: s }) => s.account?.restaurantId)
  const [filterStatus, setFilterStatus] = useState<FilterStatus>("ALL")

  // Fetch promotions từ API — Tự động làm mới mỗi 20 giây để cập nhật lượt dùng real-time
  const { data: allPromotions = [], isLoading } = useRestaurantPromotionList(restaurantId)
  const changeStatusMutation = useChangePromotionStatus()
  const deleteMutation = useDeletePromotion()

  // Lọc theo trạng thái hiển thị
  const promotions = allPromotions.filter((promo) => {
    if (filterStatus === "ALL") return true
    if (filterStatus === "EXPIRED") {
      const today = new Date().toISOString().split("T")[0]
      return promo.endDate < today
    }
    return promo.status === filterStatus
  })

  const { pageItems, pager } = useListPagination(promotions, `${restaurantId}:${filterStatus}`)

  // Đếm số lượng theo từng trạng thái
  const counts = {
    ALL: allPromotions.length,
    ACTIVE: allPromotions.filter((p) => {
      const today = new Date().toISOString().split("T")[0]
      return p.status === "ACTIVE" && p.endDate >= today
    }).length,
    INACTIVE: allPromotions.filter((p) => p.status === "INACTIVE").length,
    EXPIRED: allPromotions.filter((p) => {
      const today = new Date().toISOString().split("T")[0]
      return p.endDate < today
    }).length,
  }

  // Bật / tắt trạng thái hoạt động của chương trình khuyến mãi
  const handleToggleStatus = async (id: number, newStatus: boolean) => {
    const status: PromotionStatus = newStatus ? "ACTIVE" : "INACTIVE"

    try {
      await changeStatusMutation.mutateAsync({ id, status })
      toast({
        title: "Thành công",
        description: `Đã ${newStatus ? "kích hoạt" : "tạm dừng"} khuyến mãi`,
        variant: "success",
      })
    } catch (error: any) {
      const errorMsg = error?.response?.data?.message || error?.message || "Có lỗi xảy ra"
      toast({
        title: "Lỗi",
        description: errorMsg,
        variant: "danger",
      })
    }
  }

  // Điều hướng sang trang tạo khuyến mãi mới
  const handleCreatePromotion = () => {
    navigate(createPath)
  }

  // Chỉnh sửa khuyến mãi
  const handleEditPromotion = (promotion: Promotion) => {
    navigate(`${editBasePath}/${promotion.id}/edit`)
  }

  // Xoá khuyến mãi (Đã có AlertDialog xác nhận trong PromotionTable)
  const handleDeletePromotion = async (promotion: Promotion) => {
    try {
      await deleteMutation.mutateAsync(promotion.id)
      toast({
        title: "Thành công",
        description: `Đã xóa khuyến mãi "${promotion.name}"`,
        variant: "success",
      })
    } catch (error: any) {
      const errorMsg = error?.response?.data?.message || error?.message || "Có lỗi xảy ra"
      toast({
        title: "Lỗi",
        description: errorMsg,
        variant: "danger",
      })
    }
  }

  return (
    <div className="flex min-h-full flex-col bg-surface-page">
      <PageHeader
        title="Khuyến mãi"
        subtitle="Hệ thống tự động áp dụng khi đủ điều kiện · Áp dụng theo thứ tự ưu tiên"
        mobileSubtitle="Tự động áp dụng khi đủ điều kiện"
        actions={
          <Button
            type="button"
            onClick={handleCreatePromotion}
            className="h-10 gap-1.5 px-4 cursor-pointer"
          >
            <Plus className="size-4 stroke-[2.5]" />
            <span>Tạo khuyến mãi</span>
          </Button>
        }
      />

      <div className="flex flex-1 flex-col gap-6 p-6 lg:p-8">
        <div
          className="flex flex-wrap items-center gap-2"
          role="group"
          aria-label="Lọc theo trạng thái"
        >
          {FILTER_TABS.map((tab) => {
            const isActive = filterStatus === tab.key
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setFilterStatus(tab.key)}
                aria-pressed={isActive}
                className={cn(
                  "inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-1.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                  isActive
                    ? "border border-brand-primary bg-brand-primary text-text-on-brand shadow-xs hover:border-brand-primary-hover hover:bg-brand-primary-hover"
                    : "border border-border-default bg-surface-card text-text-secondary hover:bg-surface-muted hover:text-text-primary",
                )}
              >
                {tab.label}
                <span
                  className={cn(
                    "rounded-full px-1.5 text-xs tabular-nums",
                    isActive
                      ? "bg-white/20 text-text-on-brand"
                      : "bg-surface-muted text-text-secondary",
                  )}
                >
                  {counts[tab.key]}
                </span>
              </button>
            )
          })}
        </div>

        {isLoading ? (
          <div className="flex items-center justify-center py-16 text-text-tertiary">
            <div className="flex flex-col items-center gap-2">
              <div className="size-8 animate-spin rounded-full border-2 border-border-default border-t-brand-primary" />
              <span className="text-xs">Đang tải danh sách khuyến mãi...</span>
            </div>
          </div>
        ) : (
          <PromotionTable
            promotions={pageItems}
            onToggleStatus={handleToggleStatus}
            onEditPromotion={handleEditPromotion}
            onDeletePromotion={handleDeletePromotion}
            onCreatePromotion={handleCreatePromotion}
            isUpdating={changeStatusMutation.isPending || deleteMutation.isPending}
          />
        )}
        {!isLoading && <ListPagination {...pager} />}
      </div>

      {/* FAB cho mobile */}
      <FAB
        variant="circle"
        aria-label="Tạo khuyến mãi"
        title="Tạo khuyến mãi"
        icon={<Plus className="size-6 text-white" strokeWidth={2.5} />}
        onClick={handleCreatePromotion}
        className={FAB_POSITION_CLASS}
      />
    </div>
  )
}
