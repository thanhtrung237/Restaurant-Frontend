import { getTableByQrCode } from "@/api/tables.api"
import { getOpenSessionByTable } from "@/api/table-sessions.api"
import { customerSessionActions } from "@/app/store"
import type { TableSession } from "@/types/models"
import { getBranchIdFromTableQr } from "./table-qr"

export async function syncCustomerSessionWithBackend(qrCode: string): Promise<TableSession | null> {
  const branchId = getBranchIdFromTableQr(qrCode)
  if (branchId == null) return null

  try {
    const table = await getTableByQrCode(branchId, qrCode)
    if (!table?.id) return null

    const session = await getOpenSessionByTable(table.id)
    if (session && ["SERVING", "WAITING_FOR_OPEN", "WAITING_FOR_PAY"].includes(session.status)) {
      customerSessionActions.setSession({ qrCode, tableSession: session })
      return session
    }
  } catch {
    // No active session could be restored for this table.
  }
  return null
}
