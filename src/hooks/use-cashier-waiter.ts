import { useAppSelector } from "@/app/store"
import { useAssignmentsByAccount } from "@/api/assignments.api"
import { APP_ROLE, mapRoleCodeToAppRole } from "@/config/roles"

export function useCashierWaiter() {
  const role = useAppSelector(({ auth: state }) => state.role)
  const accountId = useAppSelector(({ auth: state }) => state.account?.id)
  const branchId = useAppSelector(({ auth: state }) => state.branchId)
  const enabled = role === APP_ROLE.CASHIER && branchId != null
  const assignments = useAssignmentsByAccount(enabled ? accountId : undefined)
  return {
    loading: enabled && assignments.isLoading,
    allowed:
      enabled &&
      assignments.isSuccess &&
      [APP_ROLE.CASHIER, APP_ROLE.WAITER].every((requiredRole) =>
        assignments.data.some(
          (assignment) =>
            assignment.branchId === branchId &&
            mapRoleCodeToAppRole(assignment.roleCode) === requiredRole,
        ),
      ),
  }
}
