const terminalFlag = "pos-print-terminal"

if (
  new URLSearchParams(window.location.search).get(terminalFlag) === "1" &&
  !sessionStorage.getItem(terminalFlag)
) {
  sessionStorage.setItem(terminalFlag, String(Date.now()))
}

export const receiptTerminalStartedAt = Number(sessionStorage.getItem(terminalFlag))
export const receiptTerminalEnabled = receiptTerminalStartedAt > 0

const printerKey = "pos-print-printer"
const selectedPrinter = new URLSearchParams(window.location.search).get(printerKey)
if (receiptTerminalEnabled && selectedPrinter) sessionStorage.setItem(printerKey, selectedPrinter)
export const receiptTerminalPrinter = sessionStorage.getItem(printerKey)

function autoPrintKey(branchId: number) {
  return `tt-pos:printers:${branchId}:auto-print-verified-transfer`
}

export function receiptAutoPrintEnabled(branchId: number) {
  return localStorage.getItem(autoPrintKey(branchId)) !== "off"
}

export function setReceiptAutoPrintEnabled(branchId: number, enabled: boolean) {
  localStorage.setItem(autoPrintKey(branchId), enabled ? "on" : "off")
  window.dispatchEvent(new Event("pos-print-settings"))
}

export function subscribeToReceiptSettings(onChange: () => void) {
  window.addEventListener("pos-print-settings", onChange)
  window.addEventListener("storage", onChange)
  return () => {
    window.removeEventListener("pos-print-settings", onChange)
    window.removeEventListener("storage", onChange)
  }
}
