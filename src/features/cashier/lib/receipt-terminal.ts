const terminalFlag = "pos-print-terminal"

if (
  new URLSearchParams(window.location.search).get(terminalFlag) === "1" &&
  !sessionStorage.getItem(terminalFlag)
) {
  sessionStorage.setItem(terminalFlag, String(Date.now()))
}

export const receiptTerminalStartedAt = Number(sessionStorage.getItem(terminalFlag))
export const receiptTerminalEnabled = receiptTerminalStartedAt > 0
