import { useAppSelector } from "@/app/store"
import { useLayoutEffect, useRef, useState } from "react"
import { MoreHorizontal, Pencil, Plus, Search, Shield, UserMinus } from "lucide-react"
import {
  branchStaffRoles,
  useBranchStaff,
  useBranchStaffDetail,
  useChangeBranchStaffAccount,
  type BranchStaffMember,
} from "@/api/branch-staff.api"
import { useBranch } from "@/api/branches.api"
import { ListPagination } from "@/components/common/ListPagination"
import { useListPagination } from "@/hooks/use-list-pagination"
import { PageHeader } from "@/components/layout/PageHeader"
import { Button } from "@/components/ui/button"
import { IconButton } from "@/components/ui/icon-button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { ResetPasswordForm } from "@/features/restaurant-admin/pages/staff-management/components/ResetPasswordModal"
import { useToast } from "@/hooks/use-toast"
import { Input } from "@/components/ui/input"
import { StaffNavigationTabs } from "@/features/restaurant-admin/pages/staff-management/components/StaffTabs"
import { getErrorMessage } from "@/lib/http"
import { formatDateForDisplay } from "@/lib/promotion-format"
import { StaffDirectoryTable } from "@/features/restaurant-admin/pages/staff-management/components/StaffTable"
import { initialsOf } from "@/features/restaurant-admin/pages/staff-management/lib"
import { BranchStaffDialog } from "./BranchStaffDialog"
import { BranchStaffProfileForm } from "./BranchStaffProfileForm"

const roleNames: Record<string, string> = {
  ...branchStaffRoles,
  BRANCH_MANAGER: "Quản lý chi nhánh",
  MANAGER: "Quản trị nhà hàng",
}

export default function BranchStaffPage() {
  const branchId = useAppSelector(({ auth: state }) => state.branchId)
  const accountId = useAppSelector(({ auth: state }) => state.account?.id)
  if (branchId == null)
    return <PageHeader title="Nhân viên chi nhánh" subtitle="Chọn chi nhánh để tiếp tục." />
  return <BranchStaff key={`${accountId}:${branchId}`} branchId={branchId} />
}

function BranchStaff({ branchId }: { branchId: number }) {
  const branch = useBranch(branchId)
  const staff = useBranchStaff(branchId)
  const accountChange = useChangeBranchStaffAccount(branchId)
  const { toast } = useToast()
  const [employeeToRemove, setEmployeeToRemove] = useState<BranchStaffMember | null>(null)

  async function removeEmployee() {
    if (!employeeToRemove || accountChange.isPending) return
    try {
      await accountChange.mutateAsync({ id: employeeToRemove.id, kind: "remove" })
      toast({ title: "Đã gỡ nhân viên khỏi chi nhánh", variant: "success" })
      setEmployeeToRemove(null)
    } catch (error) {
      toast({
        title: "Chưa gỡ được nhân viên",
        description: getErrorMessage(error),
        variant: "danger",
      })
    }
  }
  const [search, setSearch] = useState("")
  const [dialog, setDialog] = useState<"create" | BranchStaffMember | null>(null)
  const [profileId, setProfileId] = useState<number | null>(null)
  const detailOpener = useRef<HTMLButtonElement>(null)
  const opener = useRef<HTMLButtonElement>(null)
  const branchActive = branch.data?.status === "ACTIVE"
  const branchName = branch.data?.name ?? "chi nhánh này"
  const term = search.trim().toLocaleLowerCase("vi")
  const rows = (staff.data ?? []).filter((employee) =>
    [employee.fullName, employee.username, employee.employeeCode].some((value) =>
      value.toLocaleLowerCase("vi").includes(term),
    ),
  )
  const { pageItems, pager } = useListPagination(rows, term)
  const tabs = <StaffNavigationTabs activeTab="staff" />
  const add = (
    <Button
      disabled={branch.data?.status !== "ACTIVE" || !staff.isSuccess}
      onClick={(event) => {
        opener.current = event.currentTarget
        setDialog("create")
      }}
    >
      <Plus className="size-4" /> Thêm nhân viên
    </Button>
  )

  function renderRowActions(employee: BranchStaffMember) {
    return (
      <div className="flex shrink-0 items-center gap-1.5">
        {branchActive && employee.accountManageable && (
          <IconButton
            variant="row"
            size="row"
            className="cursor-pointer focus-visible:ring-2 focus-visible:ring-brand-primary/50"
            title="Chỉnh sửa nhân viên"
            aria-label={`Chỉnh sửa ${employee.fullName}`}
            onClick={(event) => {
              detailOpener.current = event.currentTarget
              setProfileId(employee.id)
            }}
          >
            <Pencil aria-hidden="true" />
          </IconButton>
        )}
        {branchActive && (employee.editable || employee.removable) && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <IconButton
                variant="row"
                size="row"
                className="cursor-pointer focus-visible:ring-2 focus-visible:ring-brand-primary/50"
                title="Thao tác khác"
                aria-label={`Thao tác khác cho ${employee.fullName}`}
                onClick={(event) => {
                  opener.current = event.currentTarget
                }}
              >
                <MoreHorizontal aria-hidden="true" />
              </IconButton>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="right" className="w-52">
              {employee.editable && (
                <DropdownMenuItem icon={<Shield />} onClick={() => setDialog(employee)}>
                  Đổi vai trò
                </DropdownMenuItem>
              )}
              {employee.removable && (
                <DropdownMenuItem
                  icon={<UserMinus />}
                  variant="danger"
                  onClick={() => setEmployeeToRemove(employee)}
                >
                  Gỡ khỏi chi nhánh
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
    )
  }

  return (
    <div className="flex min-h-full flex-col bg-surface-ground">
      <PageHeader
        title="Nhân viên chi nhánh"
        subtitle={branch.data?.name}
        actions={add}
        tabs={tabs}
      />
      <div className="space-y-4 p-4 sm:p-6 lg:p-8">
        <div className="md:hidden">{tabs}</div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="relative w-full sm:max-w-xs">
            <Search
              aria-hidden
              className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-text-tertiary"
            />
            <Input
              aria-label="Tìm nhân viên"
              className="bg-surface-card pl-9"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Tìm tên, mã hoặc tên đăng nhập…"
            />
          </label>
          <div className="md:hidden">{add}</div>
        </div>
        {branch.data?.status === "INACTIVE" && (
          <p role="status" className="text-sm text-text-secondary">
            Chi nhánh đang ngừng hoạt động. Danh sách chỉ để xem.
          </p>
        )}
        {branch.isError && (
          <p role="alert" className="text-sm text-status-danger">
            Chưa tải được thông tin chi nhánh.
          </p>
        )}
        {staff.isError ? (
          <div
            role="alert"
            className="space-y-2 rounded-card border border-border-default bg-surface-card p-5"
          >
            <p>{getErrorMessage(staff.error)}</p>
            <Button
              variant="outline"
              onClick={() => {
                void staff.refetch()
                void branch.refetch()
              }}
            >
              Thử lại
            </Button>
          </div>
        ) : staff.isPending ? (
          <p role="status" className="text-sm text-text-secondary">
            Đang tải nhân viên…
          </p>
        ) : rows.length === 0 ? (
          <p className="rounded-card border border-border-default bg-surface-card p-6 text-sm text-text-secondary">
            {term
              ? "Không tìm thấy nhân viên phù hợp."
              : "Chi nhánh chưa có nhân viên được phân công."}
          </p>
        ) : (
          <section aria-label="Danh sách nhân viên chi nhánh">
            <StaffDirectoryTable
              staffMembers={pageItems.map((employee) => ({
                ...employee,
                employee,
                initials: initialsOf(employee.fullName),
                roles: employee.roles.map((role) => ({
                  key: role,
                  label: roleNames[role] ?? role,
                })),
                branches: branch.data?.name
                  ? [{ key: String(branchId), label: branch.data.name }]
                  : [],
              }))}
              renderActions={({ employee }) => renderRowActions(employee)}
            />
            <ListPagination {...pager} label="Phân trang nhân viên" buttonClassName="size-11" />
          </section>
        )}
      </div>
      {profileId !== null && (
        <BranchStaffDetailDialog
          branchId={branchId}
          branchName={branchName}
          employeeId={profileId}
          branchActive={branchActive}
          onClose={() => setProfileId(null)}
          restoreFocus={() => detailOpener.current?.focus()}
        />
      )}
      {employeeToRemove && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open && !accountChange.isPending) setEmployeeToRemove(null)
          }}
        >
          <DialogContent className="sm:max-w-[440px]">
            <DialogHeader>
              <DialogTitle>Gỡ khỏi chi nhánh</DialogTitle>
              <DialogDescription>
                {employeeToRemove.fullName} · {branchName}
              </DialogDescription>
            </DialogHeader>
            <p className="text-sm text-text-secondary">
              Nhân viên sẽ mất quyền tại chi nhánh này. Lịch sử hóa đơn và hoạt động được giữ lại.
            </p>
            <DialogFooter>
              <Button
                variant="outline"
                disabled={accountChange.isPending}
                onClick={() => setEmployeeToRemove(null)}
              >
                Hủy
              </Button>
              <Button
                variant="destructive"
                disabled={accountChange.isPending}
                onClick={() => void removeEmployee()}
              >
                {accountChange.isPending ? "Đang gỡ…" : "Gỡ khỏi chi nhánh"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
      {dialog && (
        <BranchStaffDialog
          branchId={branchId}
          branchName={branchName}
          restoreFocus={() => opener.current?.focus()}
          employee={dialog === "create" ? undefined : dialog}
          onClose={() => setDialog(null)}
          onReload={() => {
            setDialog(null)
            void staff.refetch()
          }}
        />
      )}
    </div>
  )
}

function BranchStaffDetailDialog({
  branchId,
  branchName,
  employeeId,
  branchActive,
  onClose,
  restoreFocus,
}: {
  branchId: number
  branchName: string
  employeeId: number
  branchActive: boolean
  onClose: () => void
  restoreFocus: () => void
}) {
  const [editing, setEditing] = useState(true)
  const [saved, setSaved] = useState(false)
  const [resettingPassword, setResettingPassword] = useState(false)
  const [passwordReset, setPasswordReset] = useState(false)
  const restoreEditFocus = useRef(false)
  const resetTrigger = useRef<HTMLButtonElement>(null)
  const detail = useBranchStaffDetail(branchId, employeeId)
  const accountChange = useChangeBranchStaffAccount(branchId)
  const canEdit = branchActive && detail.data?.employee.accountManageable
  const roleLabels = detail.data?.employee.roles.map((role) => roleNames[role] ?? role) ?? []
  const fields = detail.data
    ? [
        ["Mã nhân viên", detail.data.employee.employeeCode],
        ["Tên đăng nhập", detail.data.employee.username],
        ["Số điện thoại", detail.data.phone],
        ["Email", detail.data.email],
        ["Ngày vào làm", detail.data.hireDate && formatDateForDisplay(detail.data.hireDate)],
        [
          "Trạng thái",
          detail.data.employee.status === "ACTIVE" ? "Đang hoạt động" : "Đã vô hiệu hóa",
        ],
        ["Vai trò tại chi nhánh", roleLabels.join(", ")],
      ]
    : []

  useLayoutEffect(() => {
    if (!resettingPassword) resetTrigger.current?.focus()
  }, [resettingPassword])

  function closeReset() {
    if (!accountChange.isPending) setResettingPassword(false)
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (open) return
        if (resettingPassword) closeReset()
        else onClose()
      }}
    >
      <DialogContent
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          restoreFocus()
        }}
      >
        <DialogHeader>
          <DialogTitle>
            {resettingPassword
              ? "Đặt lại mật khẩu"
              : editing && canEdit
                ? "Sửa hồ sơ nhân viên"
                : "Chi tiết nhân viên"}
          </DialogTitle>
          <DialogDescription>
            {resettingPassword && detail.data
              ? `Đặt mật khẩu mới cho ${detail.data.employee.fullName}.`
              : branchName}
          </DialogDescription>
        </DialogHeader>
        {detail.isPending && (
          <p role="status" className="text-sm">
            Đang tải hồ sơ…
          </p>
        )}
        {detail.isError && (
          <p role="alert" className="text-sm text-status-danger">
            {getErrorMessage(detail.error)}
          </p>
        )}
        {detail.isSuccess && editing && canEdit && (
          <div hidden={resettingPassword}>
            <BranchStaffProfileForm
              branchId={branchId}
              branchName={branchName}
              roleLabels={roleLabels}
              detail={detail.data}
              passwordReset={passwordReset}
              onResetPassword={(button) => {
                resetTrigger.current = button
                accountChange.reset()
                setPasswordReset(false)
                setResettingPassword(true)
              }}
              onDone={(updated = false) => {
                restoreEditFocus.current = true
                setSaved(updated)
                setEditing(false)
              }}
            />
          </div>
        )}
        {resettingPassword && (
          <ResetPasswordForm
            isSaving={accountChange.isPending}
            error={accountChange.isError ? getErrorMessage(accountChange.error) : undefined}
            onClose={closeReset}
            onSubmit={async (password) => {
              try {
                await accountChange.mutateAsync({ id: employeeId, kind: "password", password })
                setPasswordReset(true)
                setResettingPassword(false)
              } catch {
                // The mutation error is rendered in the form.
              }
            }}
          />
        )}
        {detail.isSuccess && (!editing || !canEdit) && (
          <div className="space-y-4">
            <h3 className="text-base font-semibold">{detail.data.employee.fullName}</h3>
            <dl className="grid grid-cols-2 gap-4 rounded-card border border-border-default bg-surface-muted p-4">
              {fields.map(([label, value]) => (
                <div key={label}>
                  <dt className="text-xs text-text-secondary">{label}</dt>
                  <dd className="mt-1 text-sm font-medium">{value || "Chưa cập nhật"}</dd>
                </div>
              ))}
            </dl>
            {saved && (
              <p role="status" className="text-sm text-emerald-700">
                Đã lưu hồ sơ nhân viên.
              </p>
            )}
            {canEdit && (
              <DialogFooter>
                <Button
                  ref={(button) => {
                    if (button && restoreEditFocus.current) {
                      restoreEditFocus.current = false
                      button.focus()
                    }
                  }}
                  onClick={() => {
                    setSaved(false)
                    setPasswordReset(false)
                    setEditing(true)
                  }}
                >
                  <Pencil className="size-4" aria-hidden="true" />
                  Sửa hồ sơ
                </Button>
              </DialogFooter>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
