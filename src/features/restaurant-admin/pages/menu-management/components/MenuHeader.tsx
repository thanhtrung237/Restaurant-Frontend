import { ArrowLeft, Plus, SlidersHorizontal, Tags } from "lucide-react"
import { Button } from "@/components/ui/button"
import type { MenuTabType } from "../types"

interface MenuHeaderProps {
  activeTab: Exclude<MenuTabType, "menu-chi-nhanh">
  onTabChange: (tab: MenuTabType) => void
  onAdd: () => void
}

const addLabels = {
  mon: "Thêm món",
  "danh-muc": "Thêm danh mục",
  "tuy-chon": "Thêm nhóm tùy chọn",
}

export function MenuHeaderActions({ activeTab, onTabChange, onAdd }: MenuHeaderProps) {
  const isDishList = activeTab === "mon"

  return (
    <div
      className={
        isDishList
          ? "grid w-full grid-cols-[auto_minmax(0,1fr)_auto] gap-1 sm:flex sm:w-auto sm:flex-wrap sm:items-center sm:gap-2"
          : "flex flex-wrap items-center gap-2"
      }
    >
      {isDishList ? (
        <>
          <Button
            type="button"
            variant="outline"
            className="h-10 min-w-0 cursor-pointer gap-1 px-2 text-xs leading-tight whitespace-normal text-text-primary sm:h-11 sm:gap-2 sm:px-3 sm:text-sm sm:whitespace-nowrap [&_svg]:size-3.5 [&_svg]:text-brand-primary sm:[&_svg]:size-4"
            onClick={() => onTabChange("danh-muc")}
          >
            <Tags aria-hidden="true" />
            Danh mục
          </Button>
          <Button
            type="button"
            variant="outline"
            className="h-10 min-w-0 cursor-pointer gap-1 px-2 text-xs leading-tight whitespace-normal text-text-primary sm:h-11 sm:gap-2 sm:px-3 sm:text-sm sm:whitespace-nowrap [&_svg]:size-3.5 [&_svg]:text-brand-primary sm:[&_svg]:size-4"
            onClick={() => onTabChange("tuy-chon")}
          >
            <SlidersHorizontal aria-hidden="true" />
            Tùy chọn món
          </Button>
        </>
      ) : (
        <Button
          type="button"
          variant="outline"
          className="h-11 cursor-pointer gap-2 border-brand-primary/30 bg-brand-primary-subtle px-3 font-bold hover:border-brand-primary hover:bg-surface-card sm:px-4"
          onClick={() => onTabChange("mon")}
        >
          <ArrowLeft aria-hidden="true" />
          Về danh sách món
        </Button>
      )}
      <Button
        type="button"
        aria-haspopup="dialog"
        className={
          isDishList
            ? "h-10 cursor-pointer gap-1 px-2 text-xs font-bold shadow-sm sm:ms-1 sm:h-11 sm:gap-2.5 sm:px-5 sm:text-base"
            : "h-11 cursor-pointer px-3 sm:px-4"
        }
        onClick={onAdd}
      >
        {isDishList ? (
          <span
            className="grid size-5 place-items-center rounded-md bg-white/15 sm:size-6"
            aria-hidden="true"
          >
            <Plus />
          </span>
        ) : (
          <Plus aria-hidden="true" />
        )}
        {addLabels[activeTab]}
      </Button>
    </div>
  )
}
