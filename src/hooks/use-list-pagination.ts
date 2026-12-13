import { useState } from "react"

const LIST_PAGE_SIZE = 10

export function useListPagination<T>(items: readonly T[], filterKey = "") {
  const [selection, setSelection] = useState({ filterKey, page: 1 })
  const total = items.length
  const totalPages = Math.max(1, Math.ceil(total / LIST_PAGE_SIZE))
  const page = selection.filterKey === filterKey ? Math.min(selection.page, totalPages) : 1
  if (selection.filterKey !== filterKey || selection.page !== page) {
    setSelection({ filterKey, page })
  }
  const start = (page - 1) * LIST_PAGE_SIZE

  return {
    pageItems: items.slice(start, start + LIST_PAGE_SIZE),
    pager: {
      page,
      totalPages,
      first: start + 1,
      last: Math.min(start + LIST_PAGE_SIZE, total),
      total,
      onPageChange: (nextPage: number) => setSelection({ filterKey, page: nextPage }),
    },
  }
}
