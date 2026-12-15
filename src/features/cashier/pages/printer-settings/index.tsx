import { useAppSelector } from "@/app/store"
import { useState, useSyncExternalStore } from "react"
import { useQuery } from "@tanstack/react-query"
import { ArrowLeft, Monitor, Printer } from "lucide-react"
import { Link } from "react-router-dom"
import { useBranch, useBranchesByRestaurant } from "@/api/branches.api"
import { PageHeader } from "@/components/layout/PageHeader"
import { Button, buttonVariants } from "@/components/ui/button"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { toast } from "@/hooks/use-toast"
import { getErrorMessage, isApiStatus } from "@/lib/http"
import { printReceiptWithTitle } from "@/lib/receipt-paper"
import { APP_ROLE } from "@/config/roles"
import {
  receiptAutoPrintEnabled,
  receiptTerminalEnabled,
  receiptTerminalPrinter,
  setReceiptAutoPrintEnabled,
  subscribeToReceiptSettings,
} from "../../lib/receipt-terminal"
import { getPrinting } from "./managed-api"
import { ManagedPrinters } from "./ManagedPrinters"

export default function PrinterSettingsPage() {
  const activeBranchId = useAppSelector(({ auth: state }) => state.branchId)
  const role = useAppSelector(({ auth: state }) => state.role)
  const restaurantId = useAppSelector(({ auth: state }) => state.account?.restaurantId)
  const isAdmin = role === APP_ROLE.RESTAURANT_ADMIN
  const branches = useBranchesByRestaurant(isAdmin ? restaurantId : undefined)
  const [selectedBranch, setSelectedBranch] = useState<number>()
  const branchId = (isAdmin ? selectedBranch : undefined) ?? activeBranchId
  const { data: branch } = useBranch(branchId ?? undefined)
  const management = useQuery({
    queryKey: ["print-management", branchId],
    enabled: branchId != null,
    queryFn: () => getPrinting(branchId!),
    retry: false,
    refetchInterval: (query) => (query.state.status === "success" ? 4000 : false),
  })
  const autoPrint = useSyncExternalStore(
    subscribeToReceiptSettings,
    () => branchId != null && receiptAutoPrintEnabled(branchId),
  )
  const settingsPath = isAdmin ? "/restaurant-admin/settings" : "/branch-manager/settings"
  const managementUnavailable = management.isError && isApiStatus(management.error, 404)

  function printTest() {
    const preview = window.open("", "_blank", "popup")
    if (!preview) {
      toast({ title: "Hãy cho phép cửa sổ bật lên để in thử", variant: "danger" })
      return
    }
    preview.opener = null
    const doc = preview.document
    doc.documentElement.lang = "vi"
    doc.title = "Phiếu in thử T&T POS"
    const css = doc.createElement("style")
    css.textContent =
      "@page{margin:0} body{font:14px Arial,sans-serif;box-sizing:border-box;width:64mm;margin:0;padding:4mm} h1{font-size:18px} p{overflow-wrap:anywhere}"
    doc.head.append(css)
    const heading = doc.createElement("h1")
    heading.textContent = "T&T POS · Phiếu in thử"
    doc.body.append(heading)
    for (const line of [
      branch?.name,
      receiptTerminalPrinter,
      new Date().toLocaleString("vi-VN"),
      "Tiếng Việt: Hóa đơn · Phiếu bếp",
    ]) {
      if (!line) continue
      const paragraph = doc.createElement("p")
      paragraph.textContent = line
      doc.body.append(paragraph)
    }
    preview.addEventListener("afterprint", () => preview.close(), { once: true })
    preview.focus()
    preview.requestAnimationFrame(() => printReceiptWithTitle(doc.title, preview))
  }

  return (
    <div className="min-h-full bg-surface-page">
      <PageHeader title="Máy in" subtitle={branch?.name ?? "Cấu hình thiết bị in"} />
      <div className="flex min-w-0 flex-col gap-5 p-4 md:p-6 lg:p-8">
        <Link
          className={buttonVariants({
            variant: "outline",
            className: "self-start px-4 shadow-2xs",
          })}
          to={settingsPath}
        >
          <ArrowLeft aria-hidden="true" />
          Quay lại cấu hình
        </Link>
        {isAdmin && (
          <div className="flex flex-wrap items-center gap-3">
            <label htmlFor="printer-branch" className="text-sm font-medium">
              Chi nhánh quản lý máy in
            </label>
            <Select
              value={branchId?.toString() ?? ""}
              disabled={!branches.data?.length}
              onValueChange={(id) => setSelectedBranch(Number(id))}
            >
              <SelectTrigger id="printer-branch">
                <SelectValue placeholder={branches.isLoading ? "Đang tải…" : "Chọn chi nhánh"} />
              </SelectTrigger>
              <SelectContent>
                {branches.data?.map(({ id, name }) => (
                  <SelectItem key={id} value={String(id)}>
                    {name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {branches.isError && (
              <Button variant="outline" onClick={() => void branches.refetch()}>
                Tải lại chi nhánh
              </Button>
            )}
          </div>
        )}
        {!isAdmin && branchId == null && (
          <p className="text-sm text-text-secondary">Chọn chi nhánh để quản lý máy in.</p>
        )}
        {branchId != null && management.isPending && (
          <p role="status" className="text-sm">
            Đang tải cấu hình máy in…
          </p>
        )}
        {management.isError && (
          <div
            role="alert"
            className="rounded-card border border-border-default bg-surface-card p-4 text-sm"
          >
            <p>
              {managementUnavailable
                ? "Backend chưa cung cấp API quản lý máy in cho chi nhánh này. Kiểm tra phiên bản backend rồi thử lại."
                : getErrorMessage(management.error)}
            </p>
            <Button variant="outline" className="mt-2" onClick={() => void management.refetch()}>
              Kiểm tra lại
            </Button>
          </div>
        )}
        {branchId != null && management.data && (
          <ManagedPrinters
            key={branchId}
            branch={branchId}
            {...management.data}
            refresh={() => void management.refetch()}
          />
        )}
        {branchId != null && (managementUnavailable || receiptTerminalEnabled) && (
          <details className="space-y-4 rounded-card border border-border-default bg-surface-card p-4">
            <summary className="cursor-pointer text-sm font-medium">
              In qua trình duyệt TT-POS
            </summary>
            <section className="rounded-card border border-border-default bg-surface-card p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <Monitor aria-hidden="true" className="mt-0.5 size-5 text-brand-primary" />
                  <div>
                    <h2 className="font-semibold">Máy quầy</h2>
                    <p className="mt-1 text-sm text-text-secondary">
                      {receiptTerminalEnabled
                        ? "Cửa sổ TT-POS In Tự Động"
                        : "Mở TT-POS In Tự Động trên PC kết nối máy in."}
                    </p>
                  </div>
                </div>
                <span
                  className={
                    receiptTerminalEnabled
                      ? "text-sm font-medium text-status-success"
                      : "text-sm text-text-tertiary"
                  }
                >
                  {receiptTerminalEnabled ? "Đang mở trên thiết bị này" : "Trình duyệt thường"}
                </span>
              </div>
            </section>
            <section className="rounded-card border border-border-default bg-surface-card p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <Printer aria-hidden="true" className="mt-0.5 size-5 text-brand-primary" />
                  <div>
                    <h2 className="font-semibold">{receiptTerminalPrinter ?? "Máy in hóa đơn"}</h2>
                    <p className="mt-1 text-sm text-text-secondary">
                      {receiptTerminalEnabled
                        ? "Dùng máy in mặc định của Windows. Chọn lại trong trình khởi chạy TT-POS."
                        : "In thử qua hộp thoại in của thiết bị đang mở trang."}
                    </p>
                  </div>
                </div>
                <Button type="button" variant="outline" onClick={printTest}>
                  In thử
                </Button>
              </div>
              <div className="mt-5 flex items-center justify-between gap-4 border-t border-border-default pt-4">
                <div>
                  <label htmlFor="receipt-auto-print" className="text-sm font-semibold">
                    Tự in hóa đơn khi SePay xác nhận
                  </label>
                  <p className="mt-1 text-sm text-text-secondary">
                    {branchId == null
                      ? "Chọn chi nhánh để thiết lập."
                      : "Áp dụng cho chi nhánh đang chọn trong trình duyệt TT-POS này."}
                  </p>
                </div>
                <Switch
                  id="receipt-auto-print"
                  checked={autoPrint}
                  disabled={!receiptTerminalEnabled || branchId == null}
                  onCheckedChange={(enabled) => {
                    if (branchId == null) return
                    try {
                      setReceiptAutoPrintEnabled(branchId, enabled)
                    } catch {
                      toast({ title: "Không lưu được cấu hình in", variant: "danger" })
                    }
                  }}
                />
              </div>
            </section>
          </details>
        )}
      </div>
    </div>
  )
}
