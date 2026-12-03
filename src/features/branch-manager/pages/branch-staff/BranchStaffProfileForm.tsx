import { useState, type FormEvent } from "react"
import { KeyRound } from "lucide-react"
import { useUpdateBranchStaffProfile, type BranchStaffDetail } from "@/api/branch-staff.api"
import { FormField } from "@/components/common/FormField"
import { Button } from "@/components/ui/button"
import { DatePicker } from "@/components/ui/date-picker"
import { DialogFooter } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { ACCOUNT_STATUS_LABEL } from "@/features/restaurant-admin/pages/staff-management/types"
import { getErrorMessage } from "@/lib/http"
import { isStaffPhone, STAFF_PHONE_ERROR } from "@/lib/staff-phone"

export function BranchStaffProfileForm({
  branchId,
  branchName,
  roleLabels,
  detail,
  passwordReset,
  onResetPassword,
  onDone,
}: {
  branchId: number
  branchName: string
  roleLabels: string[]
  detail: BranchStaffDetail
  passwordReset: boolean
  onResetPassword: (button: HTMLButtonElement) => void
  onDone: (saved?: boolean) => void
}) {
  const [hireDate, setHireDate] = useState(detail.hireDate ?? "")
  const [validation, setValidation] = useState("")
  const save = useUpdateBranchStaffProfile(branchId, detail.employee.id)

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (save.isPending) return
    const form = new FormData(event.currentTarget)
    const fullName = String(form.get("fullName") ?? "").trim()
    const phone = String(form.get("phone") ?? "").trim()
    const email = String(form.get("email") ?? "").trim()
    if (!fullName) {
      setValidation("Vui lòng nhập họ và tên.")
      return
    }
    if (phone && phone !== detail.phone && !isStaffPhone(phone)) {
      setValidation(STAFF_PHONE_ERROR)
      return
    }
    if (detail.hireDate && !hireDate) {
      setValidation("Vui lòng chọn ngày vào làm.")
      return
    }
    const profile = {
      fullName: fullName !== detail.employee.fullName ? fullName : undefined,
      phone: phone && phone !== detail.phone ? phone : undefined,
      email: email !== (detail.email ?? "") ? email : undefined,
      hireDate: hireDate && hireDate !== detail.hireDate ? hireDate : undefined,
    }
    if (Object.values(profile).every((value) => value === undefined)) {
      onDone()
      return
    }
    setValidation("")
    save.mutate(profile, {
      onSuccess: () => onDone(true),
    })
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <fieldset disabled={save.isPending} className="grid gap-3 sm:grid-cols-2">
        <label className="space-y-1.5 text-sm font-medium sm:col-span-2">
          Họ và tên
          <Input
            name="fullName"
            defaultValue={detail.employee.fullName}
            required
            maxLength={100}
            autoFocus
          />
        </label>
        <FormField label="Mã nhân viên" htmlFor="branch-staff-profile-code">
          <Input
            id="branch-staff-profile-code"
            value={detail.employee.employeeCode}
            readOnly
            className="bg-surface-muted"
          />
        </FormField>
        <FormField label="Tên đăng nhập" htmlFor="branch-staff-profile-username">
          <Input
            id="branch-staff-profile-username"
            value={detail.employee.username}
            readOnly
            className="bg-surface-muted"
          />
        </FormField>
        <label className="space-y-1.5 text-sm font-medium">
          Số điện thoại
          <Input
            name="phone"
            type="tel"
            inputMode="numeric"
            defaultValue={detail.phone ?? ""}
            required={Boolean(detail.phone)}
          />
        </label>
        <FormField
          label="Ngày vào làm"
          htmlFor="branch-staff-profile-date"
          required={Boolean(detail.hireDate)}
        >
          <DatePicker
            id="branch-staff-profile-date"
            label="Ngày vào làm"
            value={hireDate}
            onChange={setHireDate}
            required={Boolean(detail.hireDate)}
            disabled={save.isPending}
          />
        </FormField>
        <label className="space-y-1.5 text-sm font-medium sm:col-span-2">
          Email
          <Input
            name="email"
            type="email"
            defaultValue={detail.email ?? ""}
            maxLength={100}
            placeholder="Chưa cập nhật"
          />
        </label>
      </fieldset>
      <dl className="grid grid-cols-2 gap-3 rounded-card border border-border-default bg-surface-muted p-3 text-sm">
        <div>
          <dt className="text-xs text-text-secondary">Chi nhánh</dt>
          <dd className="mt-1 font-medium">{branchName}</dd>
        </div>
        <div>
          <dt className="text-xs text-text-secondary">Trạng thái</dt>
          <dd className="mt-1 font-medium">{ACCOUNT_STATUS_LABEL[detail.employee.status]}</dd>
        </div>
        <div className="col-span-2">
          <dt className="text-xs text-text-secondary">Vai trò tại chi nhánh</dt>
          <dd className="mt-1 font-medium">{roleLabels.join(", ") || "Chưa phân công"}</dd>
        </div>
      </dl>
      {(validation || save.isError) && (
        <p role="alert" className="text-sm text-status-danger">
          {validation || getErrorMessage(save.error)}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2 border-t border-border-default pt-3">
        <Button
          type="button"
          variant="outline"
          disabled={save.isPending}
          onClick={(event) => onResetPassword(event.currentTarget)}
        >
          <KeyRound className="size-4" aria-hidden="true" />
          Đặt lại mật khẩu
        </Button>
        {passwordReset && (
          <p role="status" className="text-sm text-emerald-700">
            Đã đặt lại mật khẩu.
          </p>
        )}
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={() => onDone()} disabled={save.isPending}>
          Hủy
        </Button>
        <Button type="submit" disabled={save.isPending}>
          {save.isPending ? "Đang lưu…" : "Lưu hồ sơ"}
        </Button>
      </DialogFooter>
    </form>
  )
}
