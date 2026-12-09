import { toast } from "@/hooks/use-toast"

export const RECEIPT_PAPER_WIDTH_MM = 80
export const RECEIPT_MARGIN_MM = 4
export const RECEIPT_CONTENT_WIDTH_MM = RECEIPT_PAPER_WIDTH_MM - 2 * RECEIPT_MARGIN_MM

export function printReceiptWithTitle(title: string, printWindow: Window = window) {
  // Chrome uses the tab title as the suggested PDF name, including for iframe prints.
  const previousTitle = document.title
  document.title = title
    .replace(/[<>:"/\\|?*]/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\.+$/, "")
  try {
    printWindow.print()
  } finally {
    document.title = previousTitle
  }
}

export function printToLocalEmulator(getHtml: () => string) {
  if (!import.meta.env.DEV_POS_EMULATOR) return

  return fetch("/__local-pos-print", {
    method: "POST",
    headers: { "Content-Type": "text/html", "X-Local-POS-Print": "1" },
    body: getHtml(),
  })
    .then(async (response) => {
      if (!response.ok) {
        throw new Error(
          response.status === 403
            ? "Mở trang trên chính máy Windows đang chạy Vite và POS Printer Emulator."
            : await response.text(),
        )
      }
      toast({ title: "Đã gửi phiếu đến POS Printer Emulator", variant: "success" })
    })
    .catch((error: Error) => {
      toast({
        title: "Không in được qua máy in ảo",
        description: error.message,
        variant: "danger",
      })
    })
}
