import { useState } from "react"
import { Monitor, Usb, Wifi } from "lucide-react"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { getErrorMessage } from "@/lib/http"
import { cn } from "@/lib/utils"
import {
  jobStatus,
  printerKinds,
  savePrinter,
  sendPrinterTest,
  type Device,
  type Printer,
  type PrinterConfig,
  type PrintJob,
} from "./managed-api"

const steps = ["Kết nối", "Thiết bị", "Driver", "Thiết lập"]
const transports = [
  {
    value: "LAN",
    name: "Wi-Fi / LAN",
    description: "Kết nối trực tiếp bằng IPv4 nội bộ",
    icon: Wifi,
  },
  { value: "USB", name: "USB", description: "Thiết bị cắm vào máy quầy Windows", icon: Usb },
  {
    value: "WINDOWS",
    name: "Máy in Windows",
    description: "Dùng máy in đã đăng ký trên Windows",
    icon: Monitor,
  },
] as const
const selectStyle =
  "h-11 w-full min-w-0 rounded-button border border-border-default bg-surface-card px-3 text-sm"

function newPrinter(deviceId: string): PrinterConfig {
  return {
    deviceId,
    name: "",
    kind: "RECEIPT",
    transport: "WINDOWS",
    target: "",
    port: 9100,
    widthMm: 80,
    copies: 1,
    enabled: true,
    preferred: false,
    autoBank: false,
    autoCash: false,
    autoKitchen: false,
    cancelTicket: false,
    transferTicket: false,
    categoryId: null,
    station: null,
    separateItems: false,
    cutPaper: false,
  }
}

export function PrinterWizard({
  branch,
  devices,
  jobs,
  printer,
  categories,
  onClose,
  refresh,
}: {
  branch: number
  devices: Device[]
  jobs: PrintJob[]
  printer?: Printer
  categories: { id: number; name: string }[]
  onClose: () => void
  refresh: () => void
}) {
  const [step, setStep] = useState(printer ? 3 : 0)
  const [config, setConfig] = useState(
    () => printer?.config ?? newPrinter(devices.find((agent) => agent.online)?.id ?? ""),
  )
  const [error, setError] = useState("")
  const [test, setTest] = useState<string>()
  const [confirmed, setConfirmed] = useState(false)
  const [busy, setBusy] = useState(false)
  const agent = devices.find((device) => device.id === config.deviceId)
  const queue = agent?.inventory.queues?.find((item) => item.name === config.target)
  const result = jobs.find((job) => job.id === test)
  const compatible = agent?.online && agent.version?.split(".")[0] === "1"
  const lan = config.transport === "LAN"
  const driver = lan
    ? "Không yêu cầu driver Windows"
    : queue?.driver
      ? "Đã cài driver Windows"
      : agent?.inventory.inventoryError
        ? "Chưa xác định được"
        : "Chưa tìm thấy driver và hàng đợi phù hợp"

  function update<K extends keyof PrinterConfig>(key: K, value: PrinterConfig[K]) {
    setConfig((current) => ({ ...current, [key]: value }))
    setError("")
    setTest(undefined)
    setConfirmed(false)
  }

  function validEndpoint() {
    if (!lan) return Boolean(queue?.driver)
    const octets = config.target.trim().split(".")
    if (
      octets.length !== 4 ||
      octets.some((n) => !/^(0|[1-9][0-9]{0,2})$/.test(n) || Number(n) > 255)
    )
      return false
    const [a, b] = octets.map(Number)
    return (
      (a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31)) &&
      Number.isInteger(config.port) &&
      config.port >= 1 &&
      config.port <= 65535
    )
  }

  async function run(action: () => Promise<void>) {
    setBusy(true)
    setError("")
    try {
      await action()
    } catch (failure) {
      setError(getErrorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  function next() {
    if (!compatible) return setError("Hãy kết nối Print Agent phiên bản 1.x trên máy quầy.")
    if (step === 0 && lan && config.kind === "LABEL")
      return setError("Chọn máy in Windows đã cài driver cho máy tem.")
    if (step === 1 && !validEndpoint() && lan) return setError("Nhập IPv4 nội bộ và cổng hợp lệ.")
    if (step === 2 && !validEndpoint())
      return setError("Cài driver phù hợp và chọn hàng đợi Windows ở bước Thiết bị.")
    setError("")
    setStep(step + 1)
  }

  function submit(check?: boolean) {
    if (!compatible || !validEndpoint())
      return setError("Hãy kiểm tra cấu hình kết nối và máy quầy.")
    if (
      !config.name.trim() ||
      !Number.isInteger(config.copies) ||
      config.copies < 1 ||
      config.copies > 5 ||
      !Number.isInteger(config.widthMm) ||
      config.widthMm < 20 ||
      config.widthMm > 120
    )
      return setError("Nhập tên máy in, khổ giấy hợp lệ và số bản từ 1 đến 5.")
    const changedLanEndpoint =
      !printer ||
      printer.config.target !== config.target ||
      printer.config.port !== config.port ||
      printer.config.deviceId !== config.deviceId
    if (
      check === undefined &&
      lan &&
      changedLanEndpoint &&
      !confirmed &&
      !agent?.inventory.simulated
    )
      return setError("In thử và xác nhận đã nhận phiếu để lưu máy ESC/POS.")
    void run(async () => {
      if (check !== undefined) setTest(await sendPrinterTest(branch, config, check))
      else {
        await savePrinter(branch, config, printer?.id)
        onClose()
      }
      refresh()
    })
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose()
      }}
    >
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{printer ? "Chỉnh sửa máy in" : "Thêm máy in"}</DialogTitle>
          <DialogDescription>
            Bước {step + 1}/4 · {steps[step]}
          </DialogDescription>
        </DialogHeader>
        <ol className="grid grid-cols-4 gap-2 border-b border-border-default pb-4 text-xs">
          {steps.map((name, index) => (
            <li
              key={name}
              aria-current={index === step ? "step" : undefined}
              className="flex flex-col gap-2"
            >
              <span
                className={cn(
                  "grid size-7 place-items-center rounded-full bg-surface-muted",
                  index <= step && "bg-brand-primary text-white",
                )}
              >
                {index < step ? "✓" : index + 1}
              </span>
              <span>{name}</span>
            </li>
          ))}
        </ol>
        {step === 0 && (
          <div className="space-y-4">
            <label className="block space-y-1 text-sm">
              Máy quầy
              <select
                className={selectStyle}
                value={config.deviceId}
                onChange={(e) => update("deviceId", e.target.value)}
              >
                <option value="">Chọn máy quầy</option>
                {devices.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name} · {item.online ? "Đang kết nối" : "Ngoại tuyến"}
                  </option>
                ))}
              </select>
            </label>
            {!compatible && (
              <p className="text-sm text-status-warning">
                Đăng ký hoặc khởi động Print Agent phiên bản 1.x rồi kiểm tra lại.
              </p>
            )}
            {agent?.inventory.simulated && (
              <p className="text-sm text-status-info">Máy quầy đang chạy ở chế độ mô phỏng.</p>
            )}
            <label className="block space-y-1 text-sm">
              Loại máy in
              <select
                className={selectStyle}
                value={config.kind}
                onChange={(e) => {
                  const kind = e.target.value as PrinterConfig["kind"]
                  setConfig((current) => ({
                    ...current,
                    kind,
                    autoBank: false,
                    autoCash: false,
                    autoKitchen: false,
                    cancelTicket: false,
                    transferTicket: false,
                  }))
                }}
              >
                {Object.entries(printerKinds).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <fieldset className="grid gap-2">
              <legend className="mb-2 text-sm font-medium">Phương thức kết nối</legend>
              {transports.map(({ value, name, description, icon: Icon }) => (
                <label
                  key={value}
                  className={cn(
                    "flex cursor-pointer items-center gap-3 rounded-card border border-border-default p-3 text-sm",
                    config.transport === value && "border-brand-primary bg-brand-primary-subtle",
                  )}
                >
                  <Icon className="size-5 text-brand-primary" aria-hidden="true" />
                  <span className="flex-1">
                    <strong>{name}</strong>
                    <span className="block text-text-secondary">{description}</span>
                  </span>
                  <input
                    type="radio"
                    name="transport"
                    checked={config.transport === value}
                    onChange={() => {
                      update("transport", value)
                      update("target", "")
                    }}
                  />
                </label>
              ))}
            </fieldset>
          </div>
        )}
        {step === 1 && (
          <div className="space-y-3">
            <Button type="button" variant="outline" onClick={refresh}>
              Cập nhật danh sách thiết bị
            </Button>
            {!compatible && (
              <p className="text-sm text-status-warning">
                Máy quầy đang ngoại tuyến hoặc cần cập nhật.
              </p>
            )}
            {lan ? (
              <>
                <p className="text-sm text-text-secondary">
                  Nhập địa chỉ IPv4 hiển thị trên phiếu cấu hình mạng của máy in. Kết nối ESC/POS
                  thường dùng cổng 9100.
                </p>
                {!!agent?.inventory.lan?.length && (
                  <label className="block text-sm">
                    Máy in mạng đã thấy trên Windows
                    <select
                      className={selectStyle}
                      value=""
                      onChange={(event) => {
                        const selected = agent.inventory.lan?.find(
                          (item) => item.name === event.target.value,
                        )
                        if (selected) {
                          update("target", selected.address)
                          update("port", selected.port || 9100)
                        }
                      }}
                    >
                      <option value="">Chọn thiết bị hoặc nhập IP bên dưới</option>
                      {agent.inventory.lan.map((item) => (
                        <option key={item.name} value={item.name}>
                          {item.address} · {item.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="block space-y-1 text-sm">
                    IPv4 của máy in
                    <Input
                      value={config.target}
                      onChange={(e) => update("target", e.target.value)}
                    />
                  </label>
                  <label className="block space-y-1 text-sm">
                    Cổng
                    <Input
                      type="number"
                      min={1}
                      max={65535}
                      value={config.port}
                      onChange={(e) => update("port", Number(e.target.value))}
                    />
                  </label>
                </div>
              </>
            ) : (
              <>
                {config.transport === "USB" && (
                  <div className="space-y-1 text-sm">
                    <p className="font-medium">USB đang nhận diện</p>
                    {agent?.inventory.usb?.length ? (
                      agent.inventory.usb.map((item) => (
                        <p key={item.instanceId} className="break-all text-text-secondary">
                          {item.name} · {item.manufacturer} · {item.instanceId}
                        </p>
                      ))
                    ) : (
                      <p className="text-text-secondary">Chưa nhận diện được máy in USB.</p>
                    )}
                  </div>
                )}
                <label className="block text-sm">
                  Hàng đợi Windows
                  <select
                    className={selectStyle}
                    value={config.target}
                    onChange={(e) => update("target", e.target.value)}
                  >
                    <option value="">Chọn máy in</option>
                    {agent?.inventory.queues
                      ?.filter(
                        (item) =>
                          config.transport !== "USB" ||
                          /^USB/i.test(item.port) ||
                          agent.inventory.simulated,
                      )
                      .map((item) => (
                        <option key={item.name} value={item.name}>
                          {item.name} · {item.driver} · {item.port}
                        </option>
                      ))}
                  </select>
                </label>
                {agent?.inventory.inventoryError && (
                  <p role="status" className="text-sm text-status-warning">
                    {agent.inventory.inventoryError}
                  </p>
                )}
              </>
            )}
          </div>
        )}
        {step === 2 && (
          <div className="space-y-3">
            <p className="font-semibold">{config.target || "Thiết bị Windows"}</p>
            <p className="rounded-card bg-surface-muted p-3 text-sm">
              {driver}
              {queue?.driver && ` · ${queue.driver}`}
            </p>
            {lan ? (
              <p className="text-sm text-text-secondary">
                Kết nối TCP chỉ xác nhận cổng có phản hồi. Hãy in thử để kiểm tra máy có hiểu
                ESC/POS.
              </p>
            ) : (
              !queue?.driver && (
                <div className="rounded-card bg-status-warning-subtle p-3 text-sm">
                  Cài driver đúng model từ trang hỗ trợ của nhà sản xuất trên máy quầy, xác nhận yêu
                  cầu UAC của Windows rồi quay lại bước Thiết bị để cập nhật danh sách.
                </div>
              )
            )}
          </div>
        )}
        {step === 3 && (
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block space-y-1 text-sm">
                Tên máy in
                <Input
                  maxLength={120}
                  value={config.name}
                  onChange={(e) => update("name", e.target.value)}
                />
              </label>
              <label className="block space-y-1 text-sm">
                Khổ giấy (mm)
                {config.kind === "LABEL" ? (
                  <Input
                    type="number"
                    min={20}
                    max={120}
                    value={config.widthMm}
                    onChange={(e) => update("widthMm", Number(e.target.value))}
                  />
                ) : (
                  <select
                    className={selectStyle}
                    value={config.widthMm}
                    onChange={(e) => update("widthMm", Number(e.target.value))}
                  >
                    <option>58</option>
                    <option>80</option>
                  </select>
                )}
              </label>
              <label className="block space-y-1 text-sm">
                Số bản in
                <Input
                  type="number"
                  min={1}
                  max={5}
                  value={config.copies}
                  onChange={(e) => update("copies", Number(e.target.value))}
                />
              </label>
              {config.kind === "KITCHEN" && (
                <>
                  <label className="block text-sm">
                    Danh mục món
                    <select
                      className={selectStyle}
                      value={config.categoryId ?? ""}
                      onChange={(e) =>
                        update("categoryId", e.target.value ? Number(e.target.value) : null)
                      }
                    >
                      <option value="">Mọi danh mục</option>
                      {categories.map((category) => (
                        <option key={category.id} value={category.id}>
                          {category.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block text-sm">
                    Mã khu chế biến
                    <Input
                      maxLength={50}
                      value={config.station ?? ""}
                      onChange={(e) => update("station", e.target.value || null)}
                    />
                  </label>
                </>
              )}
            </div>
            <div className="grid gap-2 border-t border-border-default pt-4 sm:grid-cols-2">
              <Toggle
                label="Bật sử dụng"
                checked={config.enabled}
                change={(value) => update("enabled", value)}
              />
              <Toggle
                label="Máy in ưu tiên cho loại phiếu này"
                checked={config.preferred}
                change={(value) => update("preferred", value)}
              />
              {lan && (
                <Toggle
                  label="Cắt giấy sau khi in (nếu hỗ trợ)"
                  checked={config.cutPaper}
                  change={(value) => update("cutPaper", value)}
                />
              )}
              {config.kind === "RECEIPT" && (
                <>
                  <Toggle
                    label="Tự in khi SePay xác nhận"
                    checked={config.autoBank}
                    change={(value) => update("autoBank", value)}
                  />
                  <Toggle
                    label="Tự in khi thu đủ tiền mặt"
                    checked={config.autoCash}
                    change={(value) => update("autoCash", value)}
                  />
                </>
              )}
              {config.kind === "KITCHEN" && (
                <>
                  <Toggle
                    label="Tự in khi gửi bếp"
                    checked={config.autoKitchen}
                    change={(value) => update("autoKitchen", value)}
                  />
                  <Toggle
                    label="In riêng từng món"
                    checked={config.separateItems}
                    change={(value) => update("separateItems", value)}
                  />
                  <Toggle
                    label="In phiếu hủy món"
                    checked={config.cancelTicket}
                    change={(value) => update("cancelTicket", value)}
                  />
                  <Toggle
                    label="In phiếu chuyển bàn"
                    checked={config.transferTicket}
                    change={(value) => update("transferTicket", value)}
                  />
                </>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" disabled={busy} onClick={() => submit(true)}>
                Kiểm tra kết nối
              </Button>
              <Button variant="outline" disabled={busy} onClick={() => submit(false)}>
                In thử
              </Button>
            </div>
            {test && (
              <p role="status" className="text-sm">
                {jobStatus[result?.status ?? "QUEUED"]}
                {result?.detail && ` · ${result.detail}`}
              </p>
            )}
            {result?.kind === "TEST" && result.status === "SUBMITTED" && (
              <Toggle
                label="Tôi đã nhận và kiểm tra giấy in thử"
                checked={confirmed}
                change={setConfirmed}
              />
            )}
          </div>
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
            onClick={() => (step === 0 ? onClose() : setStep(step - 1))}
          >
            {step === 0 ? "Đóng" : "Quay lại"}
          </Button>
          <Button disabled={busy} onClick={() => (step === 3 ? submit() : next())}>
            {step === 3 ? "Lưu máy in" : "Tiếp tục"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function Toggle({
  label,
  checked,
  change,
}: {
  label: string
  checked: boolean
  change: (value: boolean) => void
}) {
  return (
    <label className="flex min-h-11 min-w-0 items-center gap-2 rounded-button border border-border-default px-3 py-2 text-sm">
      <input
        type="checkbox"
        className="size-4 shrink-0 accent-brand-primary"
        checked={checked}
        onChange={(e) => change(e.target.checked)}
      />
      {label}
    </label>
  )
}
