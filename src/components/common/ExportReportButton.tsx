import { Download, Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

interface ExportReportButtonProps {
  onClick: () => void
  isExporting: boolean
  disabled?: boolean
  className?: string
}

export function ExportReportButton({
  onClick,
  isExporting,
  disabled,
  className,
}: ExportReportButtonProps) {
  return (
    <Button
      type="button"
      disabled={disabled || isExporting}
      onClick={onClick}
      className={cn("h-10 cursor-pointer rounded-xl px-3 disabled:opacity-60", className)}
    >
      {isExporting ? <Loader2 aria-hidden className="animate-spin" /> : <Download aria-hidden />}
      {isExporting ? "Đang xuất..." : "Xuất báo cáo"}
    </Button>
  )
}
