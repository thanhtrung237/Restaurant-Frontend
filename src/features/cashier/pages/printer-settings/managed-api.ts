import { http } from "@/lib/http"

export type PrinterKind = "RECEIPT" | "KITCHEN" | "LABEL"
export type Transport = "LAN" | "USB" | "WINDOWS"
export type PrinterConfig = {
  deviceId: string
  name: string
  kind: PrinterKind
  transport: Transport
  target: string
  port: number
  widthMm: number
  copies: number
  enabled: boolean
  preferred: boolean
  autoBank: boolean
  autoCash: boolean
  autoKitchen: boolean
  cancelTicket: boolean
  transferTicket: boolean
  categoryId: number | null
  station: string | null
  separateItems: boolean
  cutPaper: boolean
}
export type Printer = { id: string; config: PrinterConfig }
export type Device = {
  id: string
  name: string
  version: string | null
  seenAt: string | null
  online: boolean
  inventory: {
    simulated?: boolean
    lan?: { name: string; address: string; port: number }[]
    inventoryError?: string
    queues?: { name: string; driver: string; port: string; status?: string }[]
    usb?: { name: string; instanceId: string; manufacturer?: string; status?: string }[]
  }
}
export type PrintJob = {
  id: string
  printerName: string
  kind: string
  status: string
  detail: string | null
  createdAt: string
  finishedAt: string | null
}

const path = (branch: number, resource: string) => `/print-management/${branch}/${resource}`

export async function getPrinting(branch: number) {
  const [devices, printers, jobs] = await Promise.all([
    http.get<Device[]>(path(branch, "devices")),
    http.get<Printer[]>(path(branch, "printers")),
    http.get<PrintJob[]>(path(branch, "jobs")),
  ])
  if (!Array.isArray(devices.data) || !Array.isArray(printers.data) || !Array.isArray(jobs.data)) {
    throw new Error("Máy chủ chưa trả về cấu hình máy in.")
  }
  return { devices: devices.data, printers: printers.data, jobs: jobs.data }
}

export async function registerDevice(branch: number, name: string) {
  return (await http.post<{ deviceId: string; token: string }>(path(branch, "devices"), { name }))
    .data
}

export async function revokeDevice(branch: number, id: string) {
  await http.delete(path(branch, `devices/${id}`))
}

export async function savePrinter(branch: number, config: PrinterConfig, id?: string) {
  if (id) await http.put(path(branch, `printers/${id}`), config)
  else await http.post(path(branch, "printers"), config)
}

export async function deletePrinter(branch: number, id: string) {
  await http.delete(path(branch, `printers/${id}`))
}

export async function sendPrinterTest(branch: number, config: PrinterConfig, check: boolean) {
  return (await http.post<{ id: string }>(path(branch, check ? "check" : "test"), config)).data.id
}

export async function reprint(branch: number, id: string) {
  await http.post(path(branch, `jobs/${id}/reprint`))
}

export const jobStatus: Record<string, string> = {
  QUEUED: "Đang chờ máy quầy",
  CLAIMED: "Máy quầy đã nhận",
  REACHABLE: "Kết nối được",
  SUBMITTED: "Đã gửi đến máy in",
  FAILED: "Thất bại",
  UNKNOWN: "Chưa xác định",
  SIMULATED: "Mô phỏng",
}

export const printerKinds: Record<PrinterKind, string> = {
  RECEIPT: "Hóa đơn",
  KITCHEN: "Bar / Bếp",
  LABEL: "Tem nhãn",
}
