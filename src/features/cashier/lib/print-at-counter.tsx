import { useMutation, useQuery } from "@tanstack/react-query"
import { Printer } from "lucide-react"
import { Button } from "@/components/ui/button"
import { toast } from "@/hooks/use-toast"
import { getErrorMessage, http, isApiStatus } from "@/lib/http"

export function PrintAtCounter({
  branchId,
  invoiceId,
  prebill = false,
}: {
  branchId?: number | null
  invoiceId: number
  prebill?: boolean
}) {
  const routing = useQuery({
    queryKey: ["print-routing", branchId],
    enabled: !!branchId,
    retry: false,
    queryFn: async () => {
      try {
        return (
          (await http.get<{ receiptConfigured?: boolean }>(`/print-management/${branchId}/routing`))
            .data ?? {}
        )
      } catch (failure) {
        if (isApiStatus(failure, 404)) return {}
        throw failure
      }
    },
  })
  const print = useMutation({
    mutationFn: () =>
      http.post(`/print-management/${branchId}/receipts/${invoiceId}`, null, {
        params: { prebill },
      }),
    onSuccess: () =>
      toast({
        title: "Đã xếp lệnh in tại quầy",
        description: "Xem kết quả trong Cấu hình → Máy in.",
      }),
    onError: (error) =>
      toast({
        title: "Không gửi được lệnh in",
        description: getErrorMessage(error),
        variant: "danger",
      }),
  })
  if (!routing.data?.receiptConfigured) return null
  return (
    <Button variant="outline" disabled={print.isPending} onClick={() => print.mutate()}>
      <Printer className="size-4" aria-hidden="true" />{" "}
      {print.isPending ? "Đang gửi…" : prebill ? "In tạm tính tại quầy" : "In tại quầy"}
    </Button>
  )
}
