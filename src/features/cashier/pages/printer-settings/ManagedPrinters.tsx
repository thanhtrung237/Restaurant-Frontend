import { useAppSelector } from "@/app/store"
import { useState } from "react"
import { Monitor, Plus, Printer as PrinterIcon, RefreshCw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { useCategoriesByRestaurant } from "@/api/categories.api"
import { getErrorMessage } from "@/lib/http"
import {
  deletePrinter,
  jobStatus,
  printerKinds,
  registerDevice,
  revokeDevice,
  reprint,
  sendPrinterTest,
  type Device,
  type Printer,
  type PrintJob,
} from "./managed-api"
import { PrinterWizard } from "./PrinterWizard"

const panel =
  "min-w-0 space-y-4 rounded-card border border-border-default bg-surface-card p-4 shadow-2xs sm:p-5"
const transportLabel = { WINDOWS: "Windows", USB: "USB", LAN: "Wi-Fi / LAN" }
const dayTime = (value: string) => new Date(value).toLocaleString("vi-VN")
const ticketLabel: Record<string, string> = {
  TEST: "In thử",
  CHECK: "Kiểm tra",
  CASH: "Hóa đơn tiền mặt",
  BANK: "Hóa đơn SePay",
  PREBILL: "Tạm tính",
  RECEIPT: "Hóa đơn thanh toán",
  KITCHEN: "Phiếu bếp",
  CANCEL: "Phiếu hủy món",
  TRANSFER: "Phiếu chuyển bàn",
}

export function ManagedPrinters({
  branch,
  devices,
  printers,
  jobs,
  refresh,
}: {
  branch: number
  devices: Device[]
  printers: Printer[]
  jobs: PrintJob[]
  refresh: () => void
}) {
  const restaurantId = useAppSelector(({ auth: state }) => state.account?.restaurantId)
  const { data: categories } = useCategoriesByRestaurant(restaurantId ?? undefined)
  const [wizard, setWizard] = useState<Printer | "new">()
  const [pairing, setPairing] = useState(false)
  const [name, setName] = useState("")
  const [pairingToken, setPairingToken] = useState("")
  const [confirm, setConfirm] = useState<{
    title: string
    description: string
    action: () => Promise<unknown>
  }>()
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState("")
  const [error, setError] = useState("")

  async function run(action: () => Promise<unknown>, notice: string) {
    setBusy(true)
    setError("")
    setNotice("")
    try {
      await action()
      setNotice(notice)
      refresh()
      return true
    } catch (failure) {
      setError(getErrorMessage(failure))
      return false
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      {notice && (
        <p
          role="status"
          className="rounded-card bg-status-info-subtle p-3 text-sm text-status-info"
        >
          {notice}
        </p>
      )}
      {error && (
        <p
          role="alert"
          className="rounded-card bg-status-danger-subtle p-3 text-sm text-status-danger"
        >
          {error}
        </p>
      )}
      <div className="grid min-w-0 items-start gap-5 xl:grid-cols-2">
        <section className={panel}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="flex items-center gap-2 font-semibold">
              <Monitor className="size-5 text-brand-primary" aria-hidden="true" /> Máy quầy
            </h2>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={refresh}>
                <RefreshCw className="size-4" /> Kiểm tra lại
              </Button>
              <Button
                onClick={() => {
                  setName("")
                  setPairingToken("")
                  setPairing(true)
                }}
              >
                Kết nối máy quầy
              </Button>
            </div>
          </div>
          {devices.length === 0 && (
            <p className="text-sm text-text-secondary">Chưa có máy quầy đăng ký tại chi nhánh.</p>
          )}
          {devices.map((device) => (
            <div
              className="flex flex-wrap items-start justify-between gap-2 border-t border-border-default pt-3"
              key={device.id}
            >
              <div>
                <p className="font-medium">{device.name}</p>
                <p className="text-sm text-text-secondary">
                  {device.version ? `Print Agent ${device.version}` : "Chờ chạy Print Agent"}
                  {device.seenAt ? ` · Lần cuối ${dayTime(device.seenAt)}` : ""}
                </p>
              </div>
              <p
                className={
                  device.online ? "text-sm text-status-success" : "text-sm text-status-warning"
                }
              >
                {device.online ? "Đang kết nối" : "Ngoại tuyến"}
                {device.inventory.simulated && " · Mô phỏng"}
              </p>
              <Button
                variant="ghost"
                size="sm"
                disabled={busy}
                onClick={() =>
                  setConfirm({
                    title: "Ngắt đăng ký máy quầy",
                    description: `Khóa đăng ký của ${device.name} sẽ hết hiệu lực và các máy in gắn với máy quầy sẽ bị tắt.`,
                    action: () => revokeDevice(branch, device.id),
                  })
                }
              >
                Ngắt đăng ký
              </Button>
            </div>
          ))}
        </section>
        <section className={panel}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="flex items-center gap-2 font-semibold">
              <PrinterIcon className="size-5 text-brand-primary" aria-hidden="true" /> Danh sách máy
              in
            </h2>
            <Button onClick={() => setWizard("new")}>
              <Plus className="size-4" /> Thêm máy in
            </Button>
          </div>
          {printers.length === 0 && (
            <p className="text-sm text-text-secondary">
              Chưa có máy in. Kết nối máy quầy để thêm máy.
            </p>
          )}
          {printers.map(({ id, config }) => {
            const device = devices.find((agent) => agent.id === config.deviceId)
            const driver = device?.inventory.queues?.find(
              (queue) => queue.name === config.target,
            )?.driver
            return (
              <div key={id} className="space-y-2 border-t border-border-default pt-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="font-medium">
                    {config.name}
                    {config.preferred && " · Ưu tiên"}
                  </h3>
                  <span className="text-sm text-text-secondary">
                    {config.enabled ? "Đang sử dụng" : "Đã tắt"}
                  </span>
                </div>
                <p className="break-all text-sm text-text-secondary">
                  {printerKinds[config.kind]} · {transportLabel[config.transport]} · {config.target}
                  {config.transport === "LAN" && `:${config.port}`} · {config.widthMm} mm ·{" "}
                  {config.copies} bản
                </p>
                <p className="text-sm text-text-secondary">
                  {device?.name} ·{" "}
                  {device?.online ? "Máy quầy đang kết nối" : "Máy quầy ngoại tuyến"} ·{" "}
                  {config.transport === "LAN"
                    ? "Không yêu cầu driver Windows"
                    : driver || "Chưa xác định driver"}
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={busy || !device?.online}
                    onClick={() =>
                      void run(
                        () => sendPrinterTest(branch, config, true),
                        "Đã xếp lệnh kiểm tra. Xem kết quả trong Lịch sử in.",
                      )
                    }
                  >
                    Kiểm tra kết nối
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={busy || !device?.online}
                    onClick={() =>
                      void run(
                        () => sendPrinterTest(branch, config, false),
                        "Đã xếp lệnh in thử. Hãy kiểm tra giấy in tại máy.",
                      )
                    }
                  >
                    In thử
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => setWizard({ id, config })}>
                    Chỉnh sửa
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={busy}
                    onClick={() =>
                      setConfirm({
                        title: "Xóa máy in",
                        description: config.name,
                        action: () => deletePrinter(branch, id),
                      })
                    }
                  >
                    Xóa
                  </Button>
                </div>
              </div>
            )
          })}
        </section>
      </div>
      <section className={panel}>
        <h2 className="font-semibold">Lịch sử in</h2>
        {!jobs.length && <p className="text-sm text-text-secondary">Chưa có lệnh in.</p>}
        {jobs.map((job) => (
          <div
            key={job.id}
            className="flex flex-wrap items-start justify-between gap-2 border-t border-border-default pt-3 text-sm"
          >
            <div className="min-w-0">
              <p className="font-medium">
                {ticketLabel[job.kind] ?? job.kind} · {job.printerName}
              </p>
              <p className="text-text-secondary">
                {dayTime(job.createdAt)} · {jobStatus[job.status] ?? job.status}
              </p>
              {job.detail && <p className="break-words text-text-secondary">{job.detail}</p>}
            </div>
            {["FAILED", "UNKNOWN", "SUBMITTED"].includes(job.status) &&
              !["CHECK", "TEST"].includes(job.kind) && (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  onClick={() =>
                    setConfirm({
                      title: "In lại phiếu",
                      description: "Kiểm tra giấy đã in tại quầy trước khi tạo lệnh mới.",
                      action: () => reprint(branch, job.id),
                    })
                  }
                >
                  In lại
                </Button>
              )}
          </div>
        ))}
      </section>
      {wizard && (
        <PrinterWizard
          branch={branch}
          devices={devices}
          jobs={jobs}
          categories={categories ?? []}
          printer={wizard === "new" ? undefined : wizard}
          onClose={() => setWizard(undefined)}
          refresh={refresh}
        />
      )}
      <Dialog
        open={pairing}
        onOpenChange={(open) => {
          if (!busy) setPairing(open)
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Kết nối máy quầy</DialogTitle>
            <DialogDescription>
              Cài Print Agent trên PC có máy in để nhận lệnh của chi nhánh.
            </DialogDescription>
          </DialogHeader>
          <a
            href={
              import.meta.env.VITE_PRINT_AGENT_DOWNLOAD_URL || "/downloads/TtPosPrintAgentSetup.exe"
            }
            className="text-sm font-medium text-brand-primary hover:underline"
          >
            Tải bộ cài Print Agent
          </a>
          {!pairingToken ? (
            <label className="block text-sm">
              Tên máy quầy
              <Input maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
            </label>
          ) : (
            <label className="block text-sm">
              Khóa đăng ký máy quầy
              <Input readOnly value={pairingToken} onFocus={(e) => e.currentTarget.select()} />
            </label>
          )}
          {pairingToken && (
            <p className="text-sm text-text-secondary">
              Mở Print Agent Setup trên PC, nhập địa chỉ web nhân viên và dán khóa này. Khóa chỉ
              hiển thị khi đăng ký.
            </p>
          )}
          {error && (
            <p role="alert" className="text-sm text-status-danger">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => {
                setPairing(false)
                setPairingToken("")
              }}
            >
              Đóng
            </Button>
            {!pairingToken && (
              <Button
                disabled={busy || !name.trim()}
                onClick={() =>
                  void run(async () => {
                    setPairingToken((await registerDevice(branch, name.trim())).token)
                  }, "Đã tạo khóa đăng ký.")
                }
              >
                Tạo khóa đăng ký
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {confirm && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open && !busy) setConfirm(undefined)
          }}
        >
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{confirm.title}</DialogTitle>
              <DialogDescription>{confirm.description}</DialogDescription>
            </DialogHeader>
            {error && (
              <p role="alert" className="text-sm text-status-danger">
                {error}
              </p>
            )}
            <DialogFooter>
              <Button variant="outline" disabled={busy} onClick={() => setConfirm(undefined)}>
                Hủy
              </Button>
              <Button
                disabled={busy}
                onClick={async () => {
                  if (await run(confirm.action, "Đã xử lý yêu cầu.")) setConfirm(undefined)
                }}
              >
                Xác nhận
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </>
  )
}
