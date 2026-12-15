type ExportCell = string | number

const MAX_COLUMN_WIDTH = 64

function textWidth(value: ExportCell) {
  return Math.max(
    ...String(value)
      .split(/\r\n?|\n/)
      .map((line) => [...line].length),
  )
}

export async function downloadExcel(
  fileName: string,
  sheet: string,
  headers: string[],
  rows: ExportCell[][],
) {
  const { default: writeExcelFile } = await import("write-excel-file/universal-single-thread")
  const widths = headers.map(textWidth)

  for (const row of rows) {
    row.forEach((value, index) => {
      widths[index] = Math.max(widths[index], textWidth(value))
    })
  }

  const columns = widths.map((length) => ({
    width: Math.min(MAX_COLUMN_WIDTH, Math.max(12, Math.ceil(length * 1.2) + 4)),
  }))
  const header = headers.map((value) => ({
    value,
    type: String,
    fontWeight: "bold" as const,
    wrap: true,
  }))
  const data = rows.map((row) =>
    row.map((value) =>
      typeof value === "number" ? { value, type: Number } : { value, type: String, wrap: true },
    ),
  )
  const blob = await writeExcelFile([header, ...data], { sheet, columns }).toBlob()
  const url = URL.createObjectURL(blob)
  const link = document.createElement("a")
  link.href = url
  link.download = `${fileName}.xlsx`
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
