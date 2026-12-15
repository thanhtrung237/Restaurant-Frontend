import { useAppSelector } from "@/app/store"
import { Navigate } from "react-router-dom"
import { FORBIDDEN_PATH } from "@/app/router/post-login-target"
import { BranchConfigPage as SharedBranchConfigPage } from "@/features/shared/branch-detail/BranchConfigPage"

/**
 * Cấu hình chi nhánh — Màn hình thuộc Quản lý chi nhánh (branch-manager).
 * QL chi nhánh chỉ xem/sửa được cấu hình của CHI NHÁNH MÌNH (giờ giấc, TK ngân hàng,
 * thời gian tự huỷ phiên — FR-BRN-02). KHÔNG có cấu hình nhà hàng (VAT/phí DV/MST — mục 4.3).
 * Component dùng chung: @/features/shared/branch-detail
 */
export default function BranchConfigPage() {
  const branchId = useAppSelector(({ auth: s }) => s.branchId)
  if (branchId == null || !Number.isSafeInteger(branchId) || branchId <= 0) {
    return <Navigate to={FORBIDDEN_PATH} replace />
  }

  return <SharedBranchConfigPage branchId={branchId} />
}
