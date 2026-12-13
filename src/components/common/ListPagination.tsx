import { ChevronLeft, ChevronRight } from "lucide-react"
import { Button } from "@/components/ui/button"

interface ListPaginationProps {
  label?: string
  page: number
  totalPages: number
  first: number
  last: number
  total: number
  onPageChange: (page: number) => void
}

export function ListPagination({
  label = "Phân trang danh sách",
  page,
  totalPages,
  first,
  last,
  total,
  onPageChange,
}: ListPaginationProps) {
  if (totalPages <= 1) return null

  return (
    <nav
      aria-label={label}
      className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-card border border-border-default bg-surface-card px-4 py-3 text-sm text-text-secondary"
    >
      <span>
        Hiển thị {first}–{last} trên {total} kết quả
      </span>
      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-label="Trang trước"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
        >
          <ChevronLeft aria-hidden="true" />
        </Button>
        <span className="tabular-nums" aria-live="polite">
          Trang {page} / {totalPages}
        </span>
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-label="Trang sau"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
        >
          <ChevronRight aria-hidden="true" />
        </Button>
      </div>
    </nav>
  )
}
