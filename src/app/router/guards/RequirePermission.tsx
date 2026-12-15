import { useAppSelector } from "@/app/store"
import { Navigate, Outlet } from "react-router-dom"
import { hasPermission, type PermissionKey } from "@/config/permissions"
import { FORBIDDEN_PATH } from "@/app/router/post-login-target"

/**
 * Route Guard bảo vệ màn hình theo phân quyền.
 * Nếu tài khoản (role) không có quyền truy cập, chuyển hướng về trang thông báo 403.
 */
export default function RequirePermission({ permission }: { permission: PermissionKey }) {
  const role = useAppSelector(({ auth: s }) => s.role)

  if (!hasPermission(role, permission)) {
    return <Navigate to={FORBIDDEN_PATH} replace />
  }
  return <Outlet />
}
