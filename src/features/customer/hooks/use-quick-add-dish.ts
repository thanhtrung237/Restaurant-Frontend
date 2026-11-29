import { useQueryClient } from "@tanstack/react-query"
import { getDishOptionGroupsByDish } from "@/api/dish-option-groups.api"
import { qk } from "@/lib/query-keys"
import { useCustomerSessionStore } from "../store/session.store"
import type { DishOptionGroup } from "@/types/models"

export function minimumDishOptions(group: DishOptionGroup) {
  return group.selectionType === "REQUIRED" ? Math.max(1, group.minSelect) : group.minSelect
}

export function useQuickAddDish(goToDishDetail: (dishId: string) => void) {
  const queryClient = useQueryClient()

  return async (dishId: number, add: () => void) => {
    const { qrCode, tableSession } = useCustomerSessionStore.getState()
    const pathname = window.location.pathname
    if (!tableSession) return

    let chooseOptions = true
    try {
      const groups = await queryClient.fetchQuery({
        queryKey: qk.dishOptionGroups.byDish(dishId),
        queryFn: () => getDishOptionGroupsByDish(dishId),
        staleTime: 0,
      })
      chooseOptions = groups.some((group) => minimumDishOptions(group) > 0)
    } catch {
      // The detail page can retry loading the options.
    }

    const current = useCustomerSessionStore.getState()
    const liveSession = queryClient.getQueryData<typeof tableSession>(
      qk.tableSessions.detail(tableSession.id),
    )
    if (
      window.location.pathname !== pathname ||
      current.qrCode !== qrCode ||
      current.tableSession?.id !== tableSession.id ||
      current.pendingBillSessionId === tableSession.id ||
      (liveSession?.status ?? current.tableSession.status) !== "SERVING"
    ) {
      return
    }

    if (chooseOptions) goToDishDetail(String(dishId))
    else add()
  }
}
