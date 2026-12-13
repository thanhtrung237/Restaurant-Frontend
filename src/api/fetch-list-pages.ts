import type { PageResponse } from "@/types/api"

export async function fetchListPages<T>(fetchPage: (page: number) => Promise<PageResponse<T>>) {
  const first = await fetchPage(0)
  const items = [...first.content]
  for (let page = 1; page < first.totalPages; page++) {
    const result = await fetchPage(page)
    items.push(...result.content)
    if (result.last) break
  }
  return items
}
