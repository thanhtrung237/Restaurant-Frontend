import { useMutation } from "@tanstack/react-query"
import { apiDelete, apiGet, apiPost, http } from "@/lib/http"

export type ChatMessage = { role: "user" | "assistant"; content: string }
export type QuickQuestion = "EXPIRING_SOON" | "NEAR_USAGE_LIMIT" | "OUT_OF_STOCK" | "AVAILABLE"

interface PendingActionBase {
  id: string
  title: string
  expiresAt: string
  status?: "PENDING" | "CONFIRMED" | "EXPIRED" | "CANCELLED" | "FAILED"
  resultMessage?: string
}

export type PendingAction = PendingActionBase &
  (
    | {
        type?: "PROMOTION_USAGE_LIMIT"
        preview: {
          name: string
          code?: string
          oldLimit: number
          newLimit: number
          usageCount: number
          endDate: string
          allBranches: boolean
          branches: string[]
        }
      }
    | {
        type: "BRANCH_DISH_PRICE"
        preview: {
          name: string
          branchName: string
          oldPrice: number
          newPrice: number
          soldByWeight: boolean
        }
      }
  )

export interface AssistantReply {
  answer: string
  dataUsed: { tool: string; scope: string; fetchedAt: string }[]
  followUps: string[]
  pendingActions: PendingAction[]
  dishAttachments?: {
    id: number
    name: string
    category?: string
    imageUrl?: string
    aiImage?: boolean
    price: number
    soldByWeight?: boolean
    branchId?: number
  }[]
}

export interface SavedMessage extends ChatMessage {
  id: string
  seq: number
  kind: "NORMAL" | "ERROR"
  createdAt: string
  reply?: AssistantReply
  quick?: QuickQuestion
}

export interface Conversation {
  id: string
  title: string
  lastMessageAt: string
  messageCount: number
}

export interface History {
  items: Conversation[]
  nextCursor?: string
  retentionDays: number
  messageLimit: number
}

export interface Timeline {
  conversation: Conversation
  items: SavedMessage[]
  nextBefore?: number
  messageLimit: number
}

export interface SendReply {
  conversationId: string
  title: string
  userMessage: SavedMessage
  assistantMessage: SavedMessage
}

const base = "/ai-assistant/conversations"
export const getConversations = (cursor?: string) => apiGet<History>(base, { params: { cursor } })
export const getMessages = (id: string, before?: number) =>
  apiGet<Timeline>(`${base}/${id}/messages`, { params: { before } })
export const renameConversation = (id: string, title: string) =>
  http.patch(`${base}/${id}`, { title })
export const deleteConversation = (id?: string) => apiDelete(id ? `${base}/${id}` : base)

export function useAssistantChat() {
  return useMutation({
    mutationFn: (body: {
      message: string
      conversationId?: string
      clientMessageId: string
      context?: { branchId: number }
      quick?: QuickQuestion
    }) => apiPost<SendReply>("/ai-assistant/chat", body, { timeout: 35_000 }),
  })
}

export function useAssistantAction() {
  return useMutation({
    mutationFn: ({ id, operation }: { id: string; operation: "confirm" | "cancel" }) =>
      apiPost<{ status: string; message: string }>(`/ai-assistant/actions/${id}/${operation}`),
  })
}
