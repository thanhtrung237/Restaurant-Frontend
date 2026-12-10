import { useEffect, useRef, useState } from "react"
import { Link } from "react-router-dom"
import { MoreHorizontal, Plus } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import type { Conversation } from "./api"

function historyGroup(when: string, now = new Date()) {
  const date = new Date(when)
  const midnight = (value: Date) => Date.UTC(value.getFullYear(), value.getMonth(), value.getDate())
  const days = (midnight(now) - midnight(date)) / 86_400_000
  return days <= 0 ? "Hôm nay" : days === 1 ? "Hôm qua" : days < 7 ? "7 ngày trước" : "Cũ hơn"
}

export function ConversationMenu({
  label,
  onRename,
  onDelete,
}: {
  label: string
  onRename: () => void
  onDelete: () => void
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          aria-label={label}
          className="size-8 shrink-0"
        >
          <MoreHorizontal className="size-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="right">
        <DropdownMenuItem onClick={onRename}>Đổi tên</DropdownMenuItem>
        <DropdownMenuItem onClick={onDelete}>Xóa</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function ConversationList({
  entries,
  base,
  current,
  retentionDays,
  loading,
  failed,
  next,
  more,
  onNew,
  onOpen,
  onRename,
  onDelete,
}: {
  entries: Conversation[]
  base: string
  current?: string
  retentionDays?: number
  loading: boolean
  failed: boolean
  next: boolean
  more: () => void
  onNew: () => void
  onOpen: () => void
  onRename: (id: string, title: string) => void
  onDelete: (id: string | null) => void
}) {
  const [editing, setEditing] = useState<string>()
  const [title, setTitle] = useState("")
  const sentinel = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!next || !sentinel.current) return
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) more()
    })
    observer.observe(sentinel.current)
    return () => observer.disconnect()
  }, [next, more])
  const groups = new Map<string, Conversation[]>()
  for (const entry of entries) {
    const group = historyGroup(entry.lastMessageAt)
    groups.set(group, [...(groups.get(group) ?? []), entry])
  }
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 p-3">
      <Button
        type="button"
        className="h-9 w-full rounded-lg bg-brand-primary text-text-on-brand hover:bg-brand-primary-hover"
        onClick={onNew}
      >
        <Plus className="size-4" /> Chat mới
      </Button>
      <nav aria-label="Lịch sử hội thoại" className="min-h-0 flex-1 space-y-4 overflow-y-auto">
        {loading && (
          <div aria-label="Đang tải lịch sử" className="space-y-2">
            {[1, 2, 3].map((row) => (
              <div key={row} className="h-9 animate-pulse rounded-lg bg-surface-muted" />
            ))}
          </div>
        )}
        {failed && (
          <p role="alert" className="text-sm text-text-secondary">
            Không tải được lịch sử.
          </p>
        )}
        {!loading && !failed && !entries.length && (
          <p className="px-1 text-sm text-text-secondary">Chưa có hội thoại.</p>
        )}
        {[...groups].map(([group, items]) => (
          <section key={group}>
            <h3 className="mb-1 px-2 text-xs font-semibold text-text-secondary">{group}</h3>
            <ul className="space-y-0.5">
              {items.map((entry) => (
                <li
                  key={entry.id}
                  className={`group flex min-w-0 items-center rounded-lg ${entry.id === current ? "bg-secondary font-medium text-secondary-foreground" : "hover:bg-secondary"}`}
                >
                  {editing === entry.id ? (
                    <form
                      className="min-w-0 flex-1 p-1"
                      onSubmit={(event) => {
                        event.preventDefault()
                        if (title.trim()) {
                          onRename(entry.id, title.trim())
                          setEditing(undefined)
                        }
                      }}
                    >
                      <input
                        aria-label="Tên hội thoại"
                        autoFocus
                        maxLength={120}
                        value={title}
                        onChange={(event) => setTitle(event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key === "Escape") setEditing(undefined)
                        }}
                        className="w-full rounded border border-border-default bg-card p-1 text-sm"
                      />
                    </form>
                  ) : (
                    <Link
                      to={`${base}/${entry.id}`}
                      title={entry.title}
                      onClick={onOpen}
                      aria-current={current === entry.id ? "page" : undefined}
                      className="min-w-0 flex-1 truncate rounded-lg py-1.5 pl-2 text-sm"
                    >
                      {entry.title}
                    </Link>
                  )}
                  <div className="shrink-0 lg:opacity-0 lg:group-hover:opacity-100 lg:group-focus-within:opacity-100">
                    <ConversationMenu
                      label={`Tùy chọn ${entry.title}`}
                      onRename={() => {
                        setTitle(entry.title)
                        setEditing(entry.id)
                      }}
                      onDelete={() => onDelete(entry.id)}
                    />
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ))}
        {next && (
          <Button ref={sentinel} type="button" size="sm" variant="ghost" onClick={more}>
            Tải thêm
          </Button>
        )}
      </nav>
      {(retentionDays != null || entries.length > 0) && (
        <div className="space-y-1.5 border-t border-border-default px-1 pt-3">
          {retentionDays != null && (
            <p className="text-xs leading-relaxed text-muted-foreground">
              Lịch sử được lưu {retentionDays} ngày, chỉ bạn xem được.
            </p>
          )}
          {entries.length > 0 && (
            <Button
              type="button"
              size="sm"
              variant="link"
              className="h-auto p-0 text-xs text-status-danger"
              onClick={() => onDelete(null)}
            >
              Xóa tất cả lịch sử
            </Button>
          )}
        </div>
      )}
    </div>
  )
}
