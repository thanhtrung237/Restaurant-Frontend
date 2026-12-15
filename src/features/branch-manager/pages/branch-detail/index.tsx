import { useAppSelector } from "@/app/store"
import { Navigate, useNavigate } from "react-router-dom"
import { FORBIDDEN_PATH } from "@/app/router/post-login-target"
import { BranchDetailPage as SharedBranchDetailPage } from "@/features/shared/branch-detail/BranchDetailPage"
import { BRANCH_MANAGER_PATHS } from "@/app/router/paths"

/**
 * Chi tiết chi nhánh — Màn hình thuộc Quản lý chi nhánh (branch-manager).
 * Nav "Chi nhánh" đi thẳng vào đây với chi nhánh CỦA MÌNH (không có danh sách chọn chi nhánh
 * như Quản trị NH). Component dùng chung: @/features/shared/branch-detail
 */
export default function BranchDetailPage() {
  const navigate = useNavigate()
  const branchId = useAppSelector(({ auth: s }) => s.branchId)
  if (branchId == null || !Number.isSafeInteger(branchId) || branchId <= 0) {
    return <Navigate to={FORBIDDEN_PATH} replace />
  }

  const handleConfigBranch = () => {
    navigate(BRANCH_MANAGER_PATHS.CONFIG)
  }

  return <SharedBranchDetailPage branchId={branchId} onConfigBranch={handleConfigBranch} />
}
