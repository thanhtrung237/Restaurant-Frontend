export function getBranchIdFromTableQr(qrCode?: string): number | undefined {
  const branchId = Number(qrCode?.match(/^(?:QR[-_\s]*)?B(\d+)(?=[-_\s]|$)/i)?.[1])
  return Number.isSafeInteger(branchId) && branchId > 0 ? branchId : undefined
}
