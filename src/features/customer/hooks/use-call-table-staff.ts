import { useCallStaff } from "@/api/table-sessions.api"
import { useCustomerSessionStore } from "@/features/customer/store/session.store"
import { useToast } from "@/hooks/use-toast"
import { getGuestCredential } from "@/lib/guest-credential"

const callableStatuses = new Set(["WAITING_FOR_OPEN", "SERVING", "WAITING_FOR_PAY"])

export function useCallTableStaff(qrCode?: string) {
  const { toast } = useToast()
  const mutation = useCallStaff()
  const session = useCustomerSessionStore((state) =>
    state.qrCode === qrCode ? state.tableSession : null,
  )
  const canCallStaff = Boolean(
    session &&
    callableStatuses.has(session.status) &&
    getGuestCredential()?.sessionId === session.id,
  )

  function callStaff() {
    if (mutation.isPending || !session || !canCallStaff) return

    mutation.mutate(session.id, {
      onSuccess: () => {
        toast({
          title: "Đã gửi yêu cầu gọi nhân viên",
          description: "Vui lòng chờ nhân viên hỗ trợ tại bàn.",
          variant: "success",
        })
      },
      onError: () => {
        toast({
          title: "Chưa gọi được nhân viên",
          description: "Vui lòng thử lại hoặc nhờ nhân viên hỗ trợ trực tiếp.",
          variant: "danger",
        })
      },
    })
  }

  return { callStaff, canCallStaff, isCallingStaff: mutation.isPending }
}
