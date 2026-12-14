import React from "react"
import { Check, ChevronDown, MapPin, User } from "lucide-react"
import { cn } from "@/lib/utils"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { ACCOUNT_STATUS_LABEL, type StaffStatusFilter } from "../types"

/** "ALL" = không lọc. Số = id chi nhánh / vai trò lấy từ API. */
export type StaffFilterValue = "ALL" | number

export interface StaffFilterOption {
  value: StaffFilterValue
  label: string
}

interface StaffFilterBarProps {
  statusFilter: StaffStatusFilter
  onStatusFilterChange: (status: StaffStatusFilter) => void
  branchOptions: StaffFilterOption[]
  selectedBranch: StaffFilterValue
  onBranchChange: (value: StaffFilterValue) => void
  roleOptions: StaffFilterOption[]
  selectedRole: StaffFilterValue
  onRoleChange: (value: StaffFilterValue) => void
}

const STATUS_OPTIONS: { id: StaffStatusFilter; label: string }[] = [
  { id: "ALL", label: "Tất cả" },
  { id: "ACTIVE", label: ACCOUNT_STATUS_LABEL.ACTIVE },
  { id: "INACTIVE", label: ACCOUNT_STATUS_LABEL.INACTIVE },
]

const filterTrigger =
  "inline-flex min-w-0 cursor-pointer items-center gap-2 rounded-xl border border-border-default bg-surface-card px-3 py-1.5 text-sm font-medium text-text-secondary transition-colors hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
const selectedFilterTrigger =
  "border-brand-primary/30 bg-brand-primary-subtle text-brand-primary-hover hover:bg-brand-primary-subtle"
const selectedFilterOption =
  "bg-brand-primary-subtle text-brand-primary-hover hover:bg-brand-primary-subtle"

function labelOf(options: StaffFilterOption[], value: StaffFilterValue, fallback: string): string {
  return options.find((option) => option.value === value)?.label ?? fallback
}

/**
 * Thanh lọc của bảng Nhân viên.
 *
 * Hai dropdown lấy danh sách TỪ API (`useBranchesByRestaurant`, `useRolesByRestaurant`) và
 * lọc theo **id**, không theo chuỗi nhãn: lọc theo chuỗi sẽ hỏng ngay khi một tài khoản có
 * nhiều chi nhánh.
 *
 * Đã bỏ nút "Bộ lọc" cũ: `onToggleFilter` là prop optional mà không trang nào truyền vào và
 * cũng chưa có panel nào để mở.
 */
export const StaffFilterBar: React.FC<StaffFilterBarProps> = ({
  statusFilter,
  onStatusFilterChange,
  branchOptions,
  selectedBranch,
  onBranchChange,
  roleOptions,
  selectedRole,
  onRoleChange,
}) => {
  return (
    <div className="flex flex-col justify-between gap-3 py-1 sm:flex-row sm:items-center">
      <div
        className="flex flex-wrap items-center gap-2"
        role="group"
        aria-label="Lọc theo trạng thái"
      >
        {STATUS_OPTIONS.map((option) => {
          const isActive = statusFilter === option.id
          return (
            <button
              key={option.id}
              type="button"
              onClick={() => onStatusFilterChange(option.id)}
              aria-pressed={isActive}
              className={cn(
                "cursor-pointer rounded-full px-4 py-1.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                isActive
                  ? "border border-brand-primary bg-brand-primary text-text-on-brand shadow-xs hover:border-brand-primary-hover hover:bg-brand-primary-hover"
                  : "border border-border-default bg-surface-card text-text-secondary hover:bg-surface-muted hover:text-text-primary",
              )}
            >
              {option.label}
            </button>
          )
        })}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {/* Dropdown Chi nhánh */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className={cn(filterTrigger, selectedBranch !== "ALL" && selectedFilterTrigger)}
            >
              <MapPin className="size-4 shrink-0" />
              <span>{labelOf(branchOptions, selectedBranch, "Tất cả chi nhánh")}</span>
              <ChevronDown className="ml-0.5 size-3.5 shrink-0" />
            </button>
          </DropdownMenuTrigger>
          {/*
            `DropdownMenuContent` ở repo này là component TỰ VIẾT (components/ui/dropdown-menu.tsx),
            KHÔNG phải Radix: `align` chỉ nhận "left" | "right" | "center" và mặc định "right".
            Nên "right" là giá trị ĐÚNG, còn "start"/"end" kiểu Radix là lỗi kiểu.
          */}
          <DropdownMenuContent align="right" className="w-56">
            {branchOptions.map((option) => (
              <DropdownMenuItem
                key={String(option.value)}
                onClick={() => onBranchChange(option.value)}
                aria-pressed={option.value === selectedBranch}
                icon={option.value === selectedBranch ? <Check aria-hidden="true" /> : undefined}
                className={cn(
                  "cursor-pointer focus-visible:ring-2 focus-visible:ring-ring",
                  option.value === selectedBranch && selectedFilterOption,
                )}
              >
                {option.label}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>

        {/* Dropdown Vai trò */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className={cn(filterTrigger, selectedRole !== "ALL" && selectedFilterTrigger)}
            >
              <User className="size-4 shrink-0" />
              <span>{labelOf(roleOptions, selectedRole, "Tất cả vai trò")}</span>
              <ChevronDown className="ml-0.5 size-3.5 shrink-0" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="right" className="w-56">
            {roleOptions.map((option) => (
              <DropdownMenuItem
                key={String(option.value)}
                onClick={() => onRoleChange(option.value)}
                aria-pressed={option.value === selectedRole}
                icon={option.value === selectedRole ? <Check aria-hidden="true" /> : undefined}
                className={cn(
                  "cursor-pointer focus-visible:ring-2 focus-visible:ring-ring",
                  option.value === selectedRole && selectedFilterOption,
                )}
              >
                {option.label}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  )
}
