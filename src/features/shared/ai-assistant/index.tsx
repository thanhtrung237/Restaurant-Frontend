import { useAppSelector } from "@/app/store"
import { useEffect, useRef, useState } from "react"
import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query"
import { Link, useNavigate, useParams } from "react-router-dom"
import { ArrowDown, ArrowUp, Copy, PanelLeft, Plus, Sparkles } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { APP_ROLE } from "@/config/roles"
import { BRANCH_MANAGER_PATHS, RESTAURANT_ADMIN_PATHS } from "@/app/router/paths"
import { ApiError, getErrorMessage, isApiStatus } from "@/lib/http"
import { qk } from "@/lib/query-keys"
import {
  deleteConversation,
  getConversations,
  getMessages,
  renameConversation,
  useAssistantChat,
  type QuickQuestion,
  type SavedMessage,
  type SendReply,
} from "./api"
import { PendingActionCard } from "./PendingActionCard"
import { DishAttachments } from "./DishAttachments"
import { ConversationList, ConversationMenu } from "./ConversationList"
import { AssistantMarkdown } from "./AssistantMarkdown"

const suggestions: { label: string; quick?: QuickQuestion; branch?: boolean }[] = [
  { label: "Khuyến mãi nào sắp hết hạn?", quick: "EXPIRING_SOON" },
  { label: "Khuyến mãi nào sắp hết lượt?", quick: "NEAR_USAGE_LIMIT" },
  { label: "Món nào đang hết hàng?", quick: "OUT_OF_STOCK", branch: true },
  { label: "Món nào đang bán ở chi nhánh này?", quick: "AVAILABLE", branch: true },
  { label: "Có khuyến mãi nào sắp hết?" },
  { label: "Thực đơn có những danh mục nào?" },
]

const draftKey = "new"
const collapseKey = "assistant-history-collapsed"
const userBubble =
  "ml-auto max-w-[88%] break-words whitespace-pre-wrap rounded-2xl rounded-br-sm bg-secondary px-4 py-2.5 text-[15px] text-secondary-foreground"
type Pending = { client: string; message: string; quick?: QuickQuestion }

function newClientMessageId() {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID()
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("")
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20),
  ].join("-")
}

export default function AiAssistantPage() {
  const { account, branchId, role } = useAppSelector((state) => state.auth)
  if (!account) return null
  return (
    <Assistant
      key={`${account.id}:${account.restaurantId}:${branchId}:${role}`}
      accountId={account.id}
      restaurantId={account.restaurantId ?? undefined}
      branchId={branchId}
      manager={role === APP_ROLE.RESTAURANT_ADMIN}
    />
  )
}

function Assistant({
  accountId,
  restaurantId,
  branchId,
  manager,
}: {
  accountId: number
  restaurantId?: number
  branchId: number | null
  manager: boolean
}) {
  const { conversationId } = useParams()
  const navigate = useNavigate()
  const client = useQueryClient()
  const scope = qk.assistant.history(accountId, restaurantId, branchId)
  const paths = manager ? RESTAURANT_ADMIN_PATHS : BRANCH_MANAGER_PATHS
  const base = paths.AI_ASSISTANT
  const active = useRef(conversationId)
  const mounted = useRef(false)
  const running = useRef(new Map<string, Pending>())
  const scroll = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLTextAreaElement>(null)
  const nearBottom = useRef(true)
  const [showBottom, setShowBottom] = useState(false)
  const [draft, setDraft] = useState("")
  const [pending, setPending] = useState<Record<string, Pending>>({})
  const [errors, setErrors] = useState<
    Record<string, { text: string; retry: Pending; reuseRequest: boolean }>
  >({})
  const [mobile, setMobile] = useState(false)
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem(collapseKey) === "1"
    } catch {
      return false
    }
  })
  const [remove, setRemove] = useState<string | null | undefined>()
  const [rename, setRename] = useState<{ id: string; title: string }>()
  const [records, setRecords] = useState<Record<string, SendReply>>({})
  const chat = useAssistantChat()
  const history = useInfiniteQuery({
    queryKey: [...scope, "list"],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => getConversations(pageParam),
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  })
  const timeline = useInfiniteQuery({
    queryKey: [...scope, "messages", conversationId],
    initialPageParam: undefined as number | undefined,
    queryFn: ({ pageParam }) => getMessages(conversationId!, pageParam),
    enabled: !!conversationId,
    getNextPageParam: (page) => page.nextBefore ?? undefined,
    retry: (count, error) => !isApiStatus(error, 404, 400) && count < 1,
  })
  const update = useMutation({
    mutationFn: async (operation: { id?: string; title?: string }) => {
      if (operation.id && operation.title) await renameConversation(operation.id, operation.title)
      else await deleteConversation(operation.id)
    },
    onSuccess: (_, operation) => {
      if (!operation.title && (!operation.id || operation.id === active.current)) newChat()
      if (!operation.title)
        setRecords((old) =>
          operation.id
            ? Object.fromEntries(Object.entries(old).filter(([id]) => id !== operation.id))
            : {},
        )
      setRename(undefined)
      setRemove(undefined)
      void client.invalidateQueries({ queryKey: scope })
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  })
  const key = conversationId ?? draftKey
  const currentPage = timeline.data?.pages[0]
  const currentRecord = conversationId ? records[conversationId] : undefined
  const title = currentPage?.conversation.title ?? currentRecord?.title ?? "Trợ lý AI"
  const entries = history.data?.pages.flatMap((page) => page.items) ?? []
  const rows = timeline.data?.pages.toReversed().flatMap((page) => page.items) ?? []
  const messages =
    currentRecord && !rows.some((row) => row.id === currentRecord.assistantMessage.id)
      ? [
          ...rows.filter((row) => row.id !== currentRecord.userMessage.id),
          currentRecord.userMessage,
          currentRecord.assistantMessage,
        ]
      : rows
  const latest = messages.at(-1)
  const count = Math.max(currentPage?.conversation.messageCount ?? 0, latest?.seq ?? 0)
  const limit = currentPage?.messageLimit ?? history.data?.pages[0].messageLimit ?? 200
  const full = count + 2 > limit
  const wait = pending[key]
  const error = errors[key]
  const missing = isApiStatus(timeline.error, 404, 400)
  const disabled = !!wait || (!!conversationId && (timeline.isPending || timeline.isError)) || full
  const starterSuggestions =
    branchId == null
      ? [suggestions[0], suggestions[1], suggestions[4], suggestions[5]]
      : suggestions.filter((item) => item.quick)

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  useEffect(() => {
    active.current = conversationId
    nearBottom.current = true
    if (scroll.current) scroll.current.scrollTop = scroll.current.scrollHeight
  }, [conversationId])
  useEffect(() => {
    if (nearBottom.current && scroll.current) scroll.current.scrollTop = scroll.current.scrollHeight
  }, [latest?.id, wait, error])
  useEffect(() => {
    const area = input.current
    if (area) {
      area.style.height = "auto"
      area.style.height = `${Math.min(area.scrollHeight, 144)}px`
    }
  }, [draft])

  function newChat() {
    setMobile(false)
    setDraft("")
    setErrors((previous) => {
      const next = { ...previous }
      delete next[draftKey]
      return next
    })
    if (active.current == null && running.current.has(draftKey)) return
    active.current = undefined
    navigate(base)
    input.current?.focus()
  }

  async function send(text: string, quick?: QuickQuestion, clientMessageId?: string) {
    const message = text.trim()
    const origin = active.current
    const originKey = origin ?? draftKey
    if (!message || message.length > 500 || running.current.has(originKey) || full) return
    const attempt = { client: clientMessageId ?? newClientMessageId(), message, quick }
    running.current.set(originKey, attempt)
    nearBottom.current = true
    setDraft("")
    setPending((current) => ({ ...current, [originKey]: attempt }))
    setErrors((previous) => {
      const next = { ...previous }
      delete next[originKey]
      return next
    })
    try {
      const result = await chat.mutateAsync({
        conversationId: origin,
        clientMessageId: attempt.client,
        message,
        quick,
        context: branchId == null ? undefined : { branchId },
      })
      if (!mounted.current) return
      setRecords((previous) => ({ ...previous, [result.conversationId]: result }))
      if (!origin && active.current == null) {
        active.current = result.conversationId
        navigate(`${base}/${result.conversationId}`, { replace: true })
      }
    } catch (failure) {
      if (!mounted.current) return
      const failedConversation =
        failure instanceof ApiError
          ? (failure.raw as { conversationId?: string } | undefined)?.conversationId
          : undefined
      if (!origin && active.current == null && failedConversation) {
        active.current = failedConversation
        navigate(`${base}/${failedConversation}`, { replace: true })
      }
      setErrors((previous) => ({
        ...previous,
        [originKey]: {
          text: getErrorMessage(failure),
          retry: attempt,
          reuseRequest: isApiStatus(failure, 0, 502, 503, 504) && !failedConversation,
        },
      }))
    } finally {
      running.current.delete(originKey)
      setPending((current) => {
        const next = { ...current }
        delete next[originKey]
        return next
      })
      void client.invalidateQueries({ queryKey: scope })
      if (active.current === origin) input.current?.focus()
    }
  }

  async function older() {
    const area = scroll.current
    const height = area?.scrollHeight ?? 0
    nearBottom.current = false
    await timeline.fetchNextPage()
    requestAnimationFrame(() => {
      if (area) area.scrollTop += area.scrollHeight - height
    })
  }

  function toggle() {
    const value = !collapsed
    setCollapsed(value)
    try {
      localStorage.setItem(collapseKey, value ? "1" : "0")
    } catch {
      /* optional preference */
    }
  }

  const listProps = {
    entries,
    base,
    current: conversationId,
    retentionDays: history.data?.pages[0].retentionDays,
    loading: history.isPending,
    failed: history.isError,
    next: history.hasNextPage,
    more: () => {
      if (!history.isFetchingNextPage) void history.fetchNextPage()
    },
    onNew: newChat,
    onOpen: () => {
      setMobile(false)
      setDraft("")
    },
    onRename: (id: string, next: string) => update.mutate({ id, title: next }),
    onDelete: (id: string | null) => setRemove(id),
  }

  return (
    <section className="flex min-h-[calc(100dvh-8rem)] w-full min-w-0 bg-card text-card-foreground md:h-dvh">
      {!collapsed && (
        <aside className="hidden w-72 shrink-0 flex-col border-r border-border-default bg-surface-page lg:flex dark:bg-background">
          <ConversationList {...listProps} />
        </aside>
      )}
      <Dialog open={mobile} onOpenChange={setMobile}>
        <DialogContent className="left-0 top-0 flex h-dvh max-h-dvh w-[min(85vw,280px)] max-w-none translate-x-0 translate-y-0 flex-col overflow-hidden rounded-none bg-surface-page p-0 pt-10 sm:p-0 sm:pt-10 dark:bg-background">
          <DialogTitle className="sr-only">Lịch sử hội thoại</DialogTitle>
          <DialogDescription className="sr-only">Mở và quản lý hội thoại của bạn</DialogDescription>
          <ConversationList {...listProps} />
        </DialogContent>
      </Dialog>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex min-h-13 shrink-0 items-center gap-2 border-b border-border-default px-3 py-1.5 sm:px-4">
          <Button
            type="button"
            size="icon"
            variant="ghost"
            aria-label="Lịch sử hội thoại"
            className="lg:hidden"
            onClick={() => setMobile(true)}
          >
            <PanelLeft className="size-5" />
          </Button>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            aria-label={collapsed ? "Mở lịch sử" : "Thu gọn lịch sử"}
            className="hidden lg:inline-flex"
            onClick={toggle}
          >
            <PanelLeft className="size-5" />
          </Button>
          <h1 className="min-w-0 flex-1 truncate font-semibold" title={title}>
            {title}
          </h1>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className={collapsed ? undefined : "lg:hidden"}
            aria-label="Chat mới"
            onClick={newChat}
          >
            <Plus className="size-5" />
          </Button>
          {conversationId && !missing && (
            <ConversationMenu
              label="Tùy chọn hội thoại"
              onRename={() => setRename({ id: conversationId, title })}
              onDelete={() => setRemove(conversationId)}
            />
          )}
        </header>
        <div
          ref={scroll}
          role="log"
          aria-label="Hội thoại"
          onScroll={(event) => {
            const area = event.currentTarget
            nearBottom.current = area.scrollHeight - area.scrollTop - area.clientHeight < 100
            setShowBottom(!nearBottom.current)
          }}
          className="min-h-48 max-h-[58dvh] flex-1 overflow-y-auto overscroll-contain md:max-h-none"
        >
          <div className="mx-auto flex w-full max-w-[720px] flex-col gap-6 px-3 py-5 sm:px-6">
            {missing ? (
              <div className="space-y-3">
                <p role="alert">Không tìm thấy hội thoại.</p>
                <Button onClick={newChat}>Chat mới</Button>
              </div>
            ) : timeline.isError ? (
              <p role="alert">
                Không tải được hội thoại.{" "}
                <Button size="sm" variant="outline" onClick={() => void timeline.refetch()}>
                  Tải lại
                </Button>
              </p>
            ) : conversationId && timeline.isPending && !currentRecord ? (
              <p role="status">Đang tải hội thoại…</p>
            ) : (
              !conversationId &&
              !wait &&
              !error && (
                <div className="my-6 space-y-5 sm:my-12">
                  <Sparkles className="size-8 text-brand-primary" aria-hidden="true" />
                  <h2 className="text-2xl font-semibold">Bạn muốn tìm hiểu gì hôm nay?</h2>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {starterSuggestions.map(({ label, quick }) => (
                      <Button
                        type="button"
                        key={label}
                        variant="outline"
                        className="h-auto min-h-12 justify-start whitespace-normal text-left"
                        onClick={() => void send(label, quick)}
                      >
                        {label}
                      </Button>
                    ))}
                  </div>
                </div>
              )
            )}
            {timeline.hasNextPage && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="self-center"
                disabled={timeline.isFetchingNextPage}
                onClick={() => void older()}
              >
                Xem tin cũ hơn
              </Button>
            )}
            {messages.map((message) => (
              <MessageRow
                key={message.id}
                message={message}
                current={latest?.id === message.id}
                menuPath={paths.MENU}
                promotionPath={paths.PROMOTIONS}
                branchId={branchId}
                restaurantId={restaurantId}
                manager={manager}
                disabled={disabled}
                send={send}
                resolved={() =>
                  void client.invalidateQueries({
                    queryKey: [...scope, "messages", conversationId],
                  })
                }
                retry={() => {
                  const original = messages.find(
                    (item) => item.seq === message.seq - 1 && item.role === "user",
                  )
                  if (original) void send(original.content, original.quick)
                }}
              />
            ))}
            {wait && (
              <>
                <p className={userBubble}>{wait.message}</p>
                <p role="status" className="animate-pulse text-sm text-text-secondary">
                  Đang xử lý…
                </p>
              </>
            )}
            {error && (!latest || latest.kind !== "ERROR") && (
              <div
                role="alert"
                className="rounded-xl border border-border-default bg-surface-muted p-3 text-sm"
              >
                {error.text}{" "}
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={disabled}
                  onClick={() =>
                    void send(
                      error.retry.message,
                      error.retry.quick,
                      error.reuseRequest ? error.retry.client : undefined,
                    )
                  }
                >
                  Thử lại
                </Button>
              </div>
            )}
          </div>
        </div>
        <div className="mx-auto w-full max-w-[720px] px-3 pt-2 pb-3 sm:px-6 sm:pb-4">
          {showBottom && (
            <Button
              className="mb-2"
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                if (scroll.current) scroll.current.scrollTop = scroll.current.scrollHeight
              }}
            >
              <ArrowDown className="size-4" /> Xuống cuối
            </Button>
          )}
          {full && (
            <p className="mb-2 text-sm">
              Hội thoại đã đầy.{" "}
              <button type="button" className="underline" onClick={newChat}>
                Mở chat mới
              </button>
            </p>
          )}
          <form
            className="flex items-end gap-2 rounded-2xl border border-border-default bg-card p-1.5 shadow-sm focus-within:border-brand-primary sm:pl-2.5"
            onSubmit={(event) => {
              event.preventDefault()
              if (!disabled) void send(draft)
            }}
          >
            <div className="min-w-0 flex-1">
              <label htmlFor="assistant-message" className="sr-only">
                Câu hỏi về thực đơn hoặc khuyến mãi
              </label>
              <textarea
                ref={input}
                id="assistant-message"
                rows={1}
                maxLength={500}
                value={draft}
                disabled={disabled}
                placeholder="Nhập câu hỏi…"
                className="block max-h-36 w-full resize-none bg-transparent p-2 text-[15px] outline-none"
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                    event.preventDefault()
                    if (!disabled) void send(draft)
                  }
                }}
              />
            </div>
            <span className="shrink-0 self-end pb-2 text-[11px] text-muted-foreground tabular-nums">
              {draft.length}/500
            </span>
            <Button
              type="submit"
              size="icon"
              className="size-9 shrink-0 rounded-full bg-brand-primary text-text-on-brand hover:bg-brand-primary-hover"
              aria-label="Gửi"
              disabled={disabled || !draft.trim()}
            >
              <ArrowUp className="size-5" />
            </Button>
          </form>
        </div>
      </div>
      <AlertDialog
        open={remove !== undefined}
        onOpenChange={(open) => {
          if (!open && !update.isPending) setRemove(undefined)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {remove === null ? "Xóa tất cả lịch sử?" : "Xóa hội thoại?"}
            </AlertDialogTitle>
            <AlertDialogDescription>Tin nhắn đã xóa sẽ không thể khôi phục.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={update.isPending}>Hủy</AlertDialogCancel>
            <AlertDialogAction
              disabled={update.isPending}
              onClick={(event) => {
                event.preventDefault()
                update.mutate({ id: remove ?? undefined })
              }}
            >
              Xóa
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <Dialog
        open={!!rename}
        onOpenChange={(open) => {
          if (!open) setRename(undefined)
        }}
      >
        <DialogContent>
          <DialogTitle>Đổi tên hội thoại</DialogTitle>
          <DialogDescription>Đặt tên để dễ tìm trong lịch sử.</DialogDescription>
          {rename && (
            <form
              className="space-y-3"
              onSubmit={(event) => {
                event.preventDefault()
                update.mutate({ id: rename.id, title: rename.title.trim() })
              }}
            >
              <input
                aria-label="Tên hội thoại"
                maxLength={120}
                value={rename.title}
                onChange={(event) => setRename({ ...rename, title: event.target.value })}
                className="w-full rounded-lg border border-border-default bg-surface-base p-2"
              />
              <Button type="submit" disabled={!rename.title.trim() || update.isPending}>
                Lưu
              </Button>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </section>
  )
}

function MessageRow({
  message,
  current,
  menuPath,
  promotionPath,
  branchId,
  restaurantId,
  manager,
  disabled,
  send,
  resolved,
  retry,
}: {
  message: SavedMessage
  current: boolean
  menuPath: string
  promotionPath: string
  branchId: number | null
  restaurantId?: number
  manager: boolean
  disabled: boolean
  send: (text: string) => Promise<void>
  resolved: () => void
  retry: () => void
}) {
  if (message.role === "user")
    return (
      <article aria-label="Bạn" className={userBubble}>
        {message.content}
      </article>
    )
  return (
    <article aria-label="Trợ lý AI" className="group flex min-w-0 items-start gap-2 sm:gap-3">
      <span className="grid size-7 shrink-0 place-items-center rounded-full bg-brand-primary-subtle text-brand-primary">
        <Sparkles aria-hidden="true" className="size-3.5" />
      </span>
      <div className="min-w-0 flex-1 pt-1">
        {message.kind === "ERROR" ? (
          <div className="rounded-xl border border-border-default bg-surface-muted p-3 text-sm">
            {message.content}{" "}
            <Button type="button" variant="ghost" size="sm" onClick={retry} disabled={disabled}>
              Thử lại
            </Button>
          </div>
        ) : (
          <AssistantMarkdown text={message.content} />
        )}
        {message.reply && (
          <DishAttachments
            reply={message.reply}
            branchId={branchId}
            restaurantId={restaurantId}
            manager={manager}
            menuPath={menuPath}
          />
        )}
        {manager &&
          message.reply?.pendingActions.map((action) => (
            <PendingActionCard key={action.id} action={action} onResolved={resolved} />
          ))}
        {!!message.reply?.dataUsed.length && (
          <details className="mt-2 text-xs text-text-secondary">
            <summary className="cursor-pointer">Dữ liệu đã dùng</summary>
            <ul className="mt-1">
              {message.reply.dataUsed.map((source, index) => (
                <li key={index}>
                  {source.scope} · {new Date(source.fetchedAt).toLocaleString("vi-VN")}
                </li>
              ))}
            </ul>
          </details>
        )}
        {message.content.includes("chưa hỗ trợ") && (
          <p className="mt-2 flex flex-wrap gap-3 text-sm">
            <Link className="underline" to={menuPath}>
              Thực đơn
            </Link>
            <Link className="underline" to={promotionPath}>
              Khuyến mãi
            </Link>
          </p>
        )}
        {current && !!message.reply?.followUps.length && (
          <div className="mt-2 flex flex-wrap gap-2">
            {message.reply.followUps.map((text) => (
              <Button
                type="button"
                key={text}
                size="sm"
                variant="outline"
                className="rounded-full"
                disabled={disabled}
                onClick={() => void send(text)}
              >
                {text}
              </Button>
            ))}
          </div>
        )}
        <Button
          type="button"
          size="icon"
          variant="ghost"
          className="size-8 sm:opacity-0 sm:group-hover:opacity-100 sm:focus:opacity-100"
          aria-label="Sao chép câu trả lời"
          onClick={() =>
            void navigator.clipboard.writeText(message.content).then(
              () => toast.success("Đã sao chép"),
              () => toast.error("Không sao chép được"),
            )
          }
        >
          <Copy className="size-4" />
        </Button>
      </div>
    </article>
  )
}
