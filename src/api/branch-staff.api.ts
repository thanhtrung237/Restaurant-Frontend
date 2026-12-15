import { useAppSelector } from "@/app/store"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { apiDelete, apiGet, apiPost, apiPut } from "@/lib/http"
import type { AccountStatus } from "@/types/enums"

export const branchStaffRoles = { WAITER: "Phục vụ", CASHIER: "Thu ngân" } as const
export type BranchStaffRole = keyof typeof branchStaffRoles

export interface BranchStaffMember {
  id: number
  fullName: string
  username: string
  employeeCode: string
  status: AccountStatus
  roles: string[]
  editable: boolean
  accountManageable?: boolean
  removable?: boolean
  viewable?: boolean
}

export interface BranchStaffDetail {
  employee: BranchStaffMember
  phone: string | null
  email: string | null
  hireDate: string | null
}

interface BranchStaffProfile {
  fullName?: string
  phone?: string
  email?: string
  hireDate?: string
}

export interface BranchStaffCreate {
  fullName: string
  username: string
  phone: string
  hireDate: string
  password: string
  roles: BranchStaffRole[]
}

type StaffChange =
  | { create: BranchStaffCreate }
  | {
      accountId: number
      expected: string[]
      roles: BranchStaffRole[]
    }

type AccountChange =
  { id: number; kind: "password"; password: string } | { id: number; kind: "remove" }

const staffPath = (branchId: number) => `/branches/${branchId}/staff`

function useStaffKey(branchId: number) {
  const account = useAppSelector(({ auth: state }) => state.account)
  return ["branch-staff", account?.id, account?.restaurantId, branchId] as const
}

export function useBranchStaff(branchId: number) {
  return useQuery({
    queryKey: useStaffKey(branchId),
    queryFn: () => apiGet<BranchStaffMember[]>(staffPath(branchId)),
  })
}

export function useBranchStaffDetail(branchId: number, employeeId: number) {
  return useQuery({
    queryKey: [...useStaffKey(branchId), employeeId],
    queryFn: () => apiGet<BranchStaffDetail>(`${staffPath(branchId)}/${employeeId}`),
    gcTime: 0,
    retry: false,
  })
}

export function useUpdateBranchStaffProfile(branchId: number, employeeId: number) {
  const key = useStaffKey(branchId)
  const cache = useQueryClient()
  return useMutation({
    mutationFn: (profile: BranchStaffProfile) =>
      apiPut<BranchStaffDetail>(`${staffPath(branchId)}/${employeeId}/profile`, profile),
    onSuccess: async (detail) => {
      const detailKey = [...key, employeeId]
      await cache.cancelQueries({ queryKey: detailKey, exact: true })
      cache.setQueryData(detailKey, detail)
      await cache.invalidateQueries({ queryKey: key, exact: true })
    },
  })
}

export function useSaveBranchStaff(branchId: number) {
  const key = useStaffKey(branchId)
  const cache = useQueryClient()
  return useMutation({
    mutationFn: (change: StaffChange) => {
      if ("create" in change) return apiPost<BranchStaffMember>(staffPath(branchId), change.create)
      return apiPut<BranchStaffMember>(`${staffPath(branchId)}/${change.accountId}/roles`, {
        expected: change.expected,
        roles: change.roles,
      })
    },
    onSuccess: (saved) => {
      cache.setQueryData<BranchStaffMember[]>(key, (previous) =>
        [...(previous ?? []).filter(({ id }) => id !== saved.id), saved].sort(
          (a, b) => a.fullName.localeCompare(b.fullName, "vi") || a.id - b.id,
        ),
      )
      void cache.invalidateQueries({ queryKey: key })
    },
  })
}

export function useChangeBranchStaffAccount(branchId: number) {
  const key = useStaffKey(branchId)
  const cache = useQueryClient()
  return useMutation({
    mutationFn: async (change: AccountChange) => {
      const path = `${staffPath(branchId)}/${change.id}`
      if (change.kind === "remove") {
        await apiDelete<void>(path)
        return null
      }
      return apiPut<BranchStaffMember>(`${path}/password`, { password: change.password })
    },
    onSuccess: async (saved, { id }) => {
      await cache.cancelQueries({ queryKey: key })
      cache.setQueryData<BranchStaffMember[]>(key, (rows) =>
        rows?.flatMap((row) => (row.id !== id ? [row] : saved ? [saved] : [])),
      )
      await cache.invalidateQueries({ queryKey: key })
    },
  })
}
