import { skipToken, useQuery } from "@tanstack/react-query"
import { apiGet, apiPost } from "@/lib/http"
import { qk } from "@/lib/query-keys"
import type { TableSession } from "@/types/models"
import type { GuestLocation } from "../lib/geolocation"
import { getBranchIdFromTableQr } from "../lib/table-qr"
export interface GuestTableInfo {
  tableId: number
  branchId: number
  tableName: string
  branchName: string
  restaurantName: string
  locationRequired: boolean
  joinRequired: boolean
}
export interface GuestAccessRequest {
  branchId: number
  qrCode: string
  guestCount: number
  joinCode?: string
  location?: GuestLocation
}
export function getGuestTable(branchId: number, qrCode: string) {
  return apiGet<GuestTableInfo>("/guest/table", { params: { branchId, qrCode } })
}

export function getGuestVenueName(table?: GuestTableInfo) {
  return [table?.restaurantName, table?.branchName].filter(Boolean).join(" · ")
}

export function useGuestTable(branchId?: number, qrCode?: string) {
  const tableBranchId = branchId ?? getBranchIdFromTableQr(qrCode)
  return useQuery({
    queryKey: qk.tables.guestByQrCode(tableBranchId, qrCode),
    queryFn:
      tableBranchId != null && qrCode ? () => getGuestTable(tableBranchId, qrCode) : skipToken,
  })
}

export function enterGuestTable(body: GuestAccessRequest) {
  return apiPost<{ token: string; session: TableSession }>("/guest/access", body)
}
