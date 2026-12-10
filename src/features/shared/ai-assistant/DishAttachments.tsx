import { useQuery } from "@tanstack/react-query"
import { BookOpen } from "lucide-react"
import { Link } from "react-router-dom"
import { useBranchMenuOverview } from "@/api/branch-menu.api"
import { getDishesByRestaurant } from "@/api/dishes.api"
import { DishThumbnail } from "@/components/common/DishThumbnail"
import { formatCurrency } from "@/lib/format"
import { qk } from "@/lib/query-keys"
import type { AssistantReply } from "./api"

const dishTools = new Set([
  "search_dishes",
  "get_branch_menu",
  "get_dish_details",
  "get_dish_availability_across_branches",
])

const normalize = (text: string) =>
  text
    .toLocaleLowerCase("vi-VN")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replaceAll("đ", "d")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()

async function getCatalog(restaurantId: number) {
  const size = 100
  const first = await getDishesByRestaurant(restaurantId, { page: 0, size })
  const rest = []
  for (let page = 1; page < first.totalPages; page++) {
    rest.push(...(await getDishesByRestaurant(restaurantId, { page, size })).content)
  }
  return [...first.content, ...rest]
}

interface DishCard {
  id: number
  name: string
  category?: string
  imageUrl?: string
  aiImage?: boolean
  price: number
  soldByWeight?: boolean
  branchId?: number
}

function findDishes(answer: string, dishes: DishCard[]) {
  const text = ` ${normalize(answer)} `
  const byName = new Map<string, DishCard[]>()
  for (const dish of dishes) {
    const name = normalize(dish.name)
    byName.set(name, [...(byName.get(name) ?? []), dish])
  }
  const matches = []
  for (const [name, candidates] of byName) {
    if (!name || candidates.length !== 1) continue
    const phrase = ` ${name} `
    let start = text.indexOf(phrase)
    while (start >= 0) {
      matches.push({ dish: candidates[0], start, end: start + phrase.length - 1 })
      start = text.indexOf(phrase, start + 1)
    }
  }
  const selected = new Map<number, (typeof matches)[number]>()
  for (const match of matches) {
    const covered = matches.some(
      (other) =>
        other.start <= match.start &&
        other.end >= match.end &&
        other.end - other.start > match.end - match.start,
    )
    if (!covered && !selected.has(match.dish.id)) selected.set(match.dish.id, match)
  }
  return [...selected.values()]
    .sort((a, b) => a.start - b.start)
    .slice(0, 6)
    .map(({ dish }) => dish)
}

export function DishAttachments({
  reply,
  branchId,
  restaurantId,
  manager,
  menuPath,
}: {
  reply: AssistantReply
  branchId: number | null
  restaurantId?: number
  manager: boolean
  menuPath: string
}) {
  const hasServerCards = reply.dishAttachments !== undefined
  const hasDishSource = !hasServerCards && reply.dataUsed.some(({ tool }) => dishTools.has(tool))
  const branch = useBranchMenuOverview(hasDishSource ? (branchId ?? undefined) : undefined)
  const catalog = useQuery({
    queryKey: [...qk.dishes.all, "assistant-catalog", restaurantId],
    queryFn: () => getCatalog(restaurantId!),
    enabled: hasDishSource && manager && branchId == null && restaurantId != null,
    staleTime: 60_000,
    retry: false,
  })
  const dishes =
    branchId != null
      ? (branch.data ?? []).map((dish) => ({
          id: dish.dishId,
          name: dish.dishName,
          category: dish.categoryName,
          imageUrl: dish.imageUrl,
          aiImage: dish.aiImage,
          price: dish.effectivePrice,
          soldByWeight: dish.soldByWeight,
        }))
      : (catalog.data ?? []).map((dish) => ({
          ...dish,
          category: dish.categoryName,
          price: dish.basePrice,
        }))
  const cards: DishCard[] =
    reply.dishAttachments ?? (hasDishSource ? findDishes(reply.answer, dishes) : [])
  if (!cards.length) return null

  return (
    <section aria-label="Món trong câu trả lời" className="mt-4 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <h3 className="text-xs font-semibold text-text-secondary">Món trong câu trả lời</h3>
        <Link
          to={menuPath}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-primary hover:underline"
        >
          <BookOpen aria-hidden="true" className="size-3.5" /> Mở thực đơn
        </Link>
      </div>
      <ul className="grid gap-2 sm:grid-cols-2">
        {cards.map((dish) => (
          <li
            key={`${dish.branchId ?? "base"}:${dish.id}`}
            className="flex min-w-0 items-center gap-3 rounded-xl border border-border-default bg-surface-base p-2"
          >
            <DishThumbnail
              imageUrl={dish.imageUrl}
              alt={dish.name}
              className="size-16 rounded-lg md:size-18 [&_svg]:size-6"
            />
            <div className="min-w-0">
              <p className="break-words text-sm font-semibold">{dish.name}</p>
              {dish.category && (
                <p className="break-words text-xs text-text-secondary">{dish.category}</p>
              )}
              <p className="mt-1 text-sm font-semibold text-brand-primary">
                {formatCurrency(dish.price)}
                {dish.soldByWeight ? "/kg" : ""}
              </p>
              <p className="text-xs text-text-secondary">
                {dish.branchId != null || (!hasServerCards && branchId != null)
                  ? "Giá tại chi nhánh"
                  : "Giá gốc"}
              </p>
              {dish.aiImage && dish.imageUrl && (
                <p className="text-xs text-text-secondary">Ảnh minh họa AI</p>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}
