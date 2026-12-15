import { useAppSelector } from "@/app/store"
import * as React from "react"
import { useForm, useWatch, Controller } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { z } from "zod"
import { ImagePlus, Loader2, X, Layers, Sparkles } from "lucide-react"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { Checkbox } from "@/components/ui/checkbox"
import { FormField } from "@/components/common/FormField"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { KITCHEN_STATION_OPTIONS } from "@/config/kitchen-stations"
import { generateDishImage, useUploadDishImage } from "@/api/upload.api"
import { useOptionGroupsByRestaurant } from "@/api/option-groups.api"
import { useOptionItemsByGroup } from "@/api/option-items.api"
import { useDishOptionGroups } from "@/api/dish-option-groups.api"
import { APP_ROLE } from "@/config/roles"
import { getErrorMessage } from "@/lib/http"
import { cn } from "@/lib/utils"
import { useToast } from "@/hooks/use-toast"
import type { Category, Dish, OptionGroup } from "@/types/models"

/** Giới hạn của `CloudinaryServiceImpl` ở backend — kiểm trước ở FE cho đỡ tốn lượt gọi. */
const MAX_IMAGE_BYTES = 5 * 1024 * 1024
const ACCEPTED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"]

/**
 * Ràng buộc bám đúng `DishAddRequest` / `DishUpdateRequest` của backend.
 *
 * `kitchenStationType` BẮT BUỘC chọn: backend gom phiếu bếp theo đúng chuỗi này và dồn
 * `null` vào nhóm `"DEFAULT"`, nên để trống sẽ khiến đồ uống bị in chung phiếu với bếp
 * (FR-SRV-07). Không đặt giá trị mặc định vì không có khu nào đúng cho mọi món.
 *
 * BRANCH_MANAGER tạo món luôn bắt buộc có branchId (FE enforce - BE có lỗ hổng theo QĐ-27).
 */
const dishSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Vui lòng nhập tên món")
    .max(200, "Tên món không được vượt quá 200 ký tự"),
  categoryId: z.string().min(1, "Vui lòng chọn danh mục"),
  basePrice: z
    .string()
    .trim()
    .min(1, "Vui lòng nhập giá")
    .refine((v) => /^\d+$/.test(v), "Giá chỉ được chứa chữ số")
    .refine((v) => Number(v) > 0, "Giá phải lớn hơn 0"),
  kitchenStationType: z.string().min(1, "Vui lòng chọn khu chế biến"),
  soldByWeight: z.boolean(),
  description: z.string().trim().max(1000, "Mô tả quá dài"),
  imageUrl: z.string().trim().max(500, "Đường dẫn ảnh quá dài"),
  aiImage: z.boolean(),
})

export type DishFormValues = z.infer<typeof dishSchema>

export interface DishSubmitData {
  name: string
  categoryId: number
  basePrice: number
  kitchenStationType: string
  soldByWeight: boolean
  description?: string
  imageUrl?: string
  aiImage: boolean
  /** ID chi nhánh nếu tạo món riêng cho chi nhánh. Undefined = toàn nhà hàng */
  branchId?: number
  /** Danh sách ID nhóm tùy chọn áp dụng cho món (Requirement 5) */
  optionGroupIds?: number[]
}

interface DishModalProps {
  isOpen: boolean
  onClose: () => void
  onSave: (data: DishSubmitData) => Promise<void>
  categories: Category[]
  /** Có giá trị = sửa; bỏ trống = tạo mới. */
  initialData?: Dish | null
  isSaving?: boolean
  /** ID chi nhánh hiện tại - bắt buộc khi BRANCH_MANAGER tạo món (GĐ3) */
  currentBranchId?: number
  branchName?: string
  saleStatus?: { isSelling: boolean; isUpdating: boolean; onChange: () => void }
}

/** Modal tạo / sửa món cấp NHÀ HÀNG hoặc RIÊNG CHI NHÁNH (FR-MNU-02, GĐ3). */
export function DishModal({
  isOpen,
  onClose,
  onSave,
  categories,
  initialData,
  isSaving = false,
  currentBranchId,
  branchName,
  saleStatus,
}: DishModalProps) {
  const isEdit = Boolean(initialData)

  const branchId = initialData ? (initialData.branchId ?? undefined) : currentBranchId

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && !isSaving && onClose()}>
      {/* <md: gần như toàn màn hình, cuộn được — form này khá dài */}
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-[560px]">
        <DialogHeader>
          <DialogTitle>{isEdit ? "Sửa món" : branchId ? "Thêm món riêng" : "Thêm món"}</DialogTitle>
          <DialogDescription>
            {branchId
              ? `Phạm vi áp dụng · ${branchName ?? "Chi nhánh này"}`
              : "Phạm vi áp dụng · Toàn nhà hàng"}
          </DialogDescription>
        </DialogHeader>

        {isOpen ? (
          <DishForm
            key={initialData?.id ?? "new"}
            categories={categories}
            initialData={initialData}
            onSave={onSave}
            onClose={onClose}
            isSaving={isSaving}
            currentBranchId={branchId}
            saleStatus={saleStatus}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

function DishForm({
  categories,
  initialData,
  onSave,
  onClose,
  isSaving,
  currentBranchId,
  saleStatus,
}: Omit<DishModalProps, "isOpen"> & { isSaving: boolean }) {
  const { toast } = useToast()
  const uploadImage = useUploadDishImage()
  const fileInputRef = React.useRef<HTMLInputElement | null>(null)

  const {
    register,
    control,
    handleSubmit,
    setValue,
    getValues,
    formState: { errors, isSubmitting },
  } = useForm<DishFormValues>({
    resolver: zodResolver(dishSchema),
    defaultValues: {
      name: initialData?.name ?? "",
      categoryId: initialData?.categoryId != null ? String(initialData.categoryId) : "",
      basePrice: initialData?.basePrice != null ? String(initialData.basePrice) : "",
      kitchenStationType: initialData?.kitchenStationType ?? "",
      soldByWeight: initialData?.soldByWeight ?? false,
      description: initialData?.description ?? "",
      imageUrl: initialData?.imageUrl ?? "",
      aiImage: initialData?.aiImage ?? false,
    },
  })

  // Dùng `useWatch` thay cho `watch()`: `watch` trả về hàm mà React Compiler không memo
  // hoá được (cảnh báo react(incompatible-library)), `useWatch` là hook đăng ký theo tên.
  const soldByWeight = useWatch({ control, name: "soldByWeight" })
  const imageUrl = useWatch({ control, name: "imageUrl" })
  const aiImage = useWatch({ control, name: "aiImage" })
  const [imageToolsOpen, setImageToolsOpen] = React.useState(false)
  const [imageStyle, setImageStyle] = React.useState("")
  const [preview, setPreview] = React.useState<string>()
  const [selectedPreview, setSelectedPreview] = React.useState<string>()
  const [generating, setGenerating] = React.useState(false)
  const [generationError, setGenerationError] = React.useState("")
  const stationValue = useWatch({ control, name: "kitchenStationType" })

  /**
   * Khu chế biến đang lưu nhưng không nằm trong danh sách chuẩn (dữ liệu cũ, hoặc ghi
   * thẳng qua API). Chèn mục tạm mang đúng giá trị gốc để ô không trống và người dùng
   * không vô tình ghi đè — cùng cách xử lý với dropdown ngân hàng.
   */
  const loadedStation = initialData?.kitchenStationType ?? ""
  const legacyStation =
    loadedStation && !KITCHEN_STATION_OPTIONS.some((s) => s.code === loadedStation)
      ? loadedStation
      : ""

  const restaurantId = useAppSelector(({ auth: s }) => s.account?.restaurantId)
  const isBranchManager = useAppSelector(({ auth: s }) => s.role === APP_ROLE.BRANCH_MANAGER)
  const availableGroupsQuery = useOptionGroupsByRestaurant(restaurantId)
  const linkedGroupsQuery = useDishOptionGroups(initialData?.id)
  const [draftGroupIds, setDraftGroupIds] = React.useState<number[] | null>(null)
  const linkedGroupIds = linkedGroupsQuery.data?.map((link) => link.optionGroupId) ?? []
  const selectedOptionGroupIds = draftGroupIds ?? linkedGroupIds
  const availableOptionGroups = availableGroupsQuery.data ?? []
  const optionGroupsLoading =
    availableGroupsQuery.isPending || (Boolean(initialData) && linkedGroupsQuery.isPending)
  const optionGroupsError = availableGroupsQuery.isError || linkedGroupsQuery.isError

  function toggleOptionGroup(groupId: number) {
    setDraftGroupIds((previous) => {
      const selected = previous ?? linkedGroupIds
      return selected.includes(groupId)
        ? selected.filter((id) => id !== groupId)
        : [...selected, groupId]
    })
  }

  const busy = isSaving || isSubmitting || uploadImage.isPending

  async function createPreview() {
    const name = getValues("name").trim()
    const description = getValues("description").trim()
    if (!restaurantId || generating) return
    if (!name || name.length > 200 || description.length > 1000) {
      setGenerationError("Vui lòng nhập tên món và mô tả hợp lệ trước khi tạo ảnh.")
      return
    }
    setGenerationError("")
    setGenerating(true)
    try {
      setPreview(
        await generateDishImage({
          restaurantId,
          branchId: currentBranchId,
          dishId: initialData?.id,
          name,
          description,
          style: imageStyle.trim(),
        }),
      )
    } catch (error) {
      setGenerationError(getErrorMessage(error))
    } finally {
      setGenerating(false)
    }
  }

  async function handlePickImage(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    // Cho chọn lại cùng một file sau khi lỗi
    event.target.value = ""
    if (!file) return

    if (!ACCEPTED_IMAGE_TYPES.includes(file.type)) {
      toast({
        title: "Ảnh không hợp lệ",
        description: "Chỉ chấp nhận file ảnh JPEG, PNG, WebP hoặc GIF.",
        variant: "danger",
      })
      return
    }
    if (file.size > MAX_IMAGE_BYTES) {
      toast({
        title: "Ảnh quá lớn",
        description: "Ảnh không được vượt quá 5MB.",
        variant: "danger",
      })
      return
    }

    try {
      const url = await uploadImage.mutateAsync(file)
      setValue("imageUrl", url, { shouldDirty: true })
      setValue("aiImage", false, { shouldDirty: true })
      setSelectedPreview(undefined)
      toast({ title: "Đã tải ảnh lên", variant: "success" })
    } catch (error) {
      toast({
        title: "Không tải được ảnh",
        description: getErrorMessage(error),
        variant: "danger",
      })
    }
  }

  const submit = handleSubmit(async (values) => {
    if (optionGroupsLoading || optionGroupsError || isSaving) return
    let savedImage = values.imageUrl.trim()
    if (selectedPreview) {
      try {
        const blob = await (await fetch(selectedPreview)).blob()
        savedImage = await uploadImage.mutateAsync(
          new File([blob], "anh-minh-hoa." + (blob.type.split("/")[1] || "png"), {
            type: blob.type,
          }),
        )
        setValue("imageUrl", savedImage, { shouldDirty: true })
        setSelectedPreview(undefined)
      } catch (error) {
        toast({
          title: "Không lưu được ảnh minh họa",
          description: getErrorMessage(error),
          variant: "danger",
        })
        return
      }
    }
    await onSave({
      name: values.name.trim(),
      categoryId: Number(values.categoryId),
      basePrice: Number(values.basePrice),
      kitchenStationType: values.kitchenStationType,
      soldByWeight: values.soldByWeight,
      description: values.description.trim() || undefined,
      imageUrl: savedImage || (initialData?.imageUrl ? "" : undefined),
      aiImage: Boolean(savedImage && values.aiImage),
      branchId: currentBranchId,
      optionGroupIds: draftGroupIds ?? undefined,
    })
  })

  return (
    <form onSubmit={submit} className="space-y-4 py-2">
      <FormField label="Tên món" htmlFor="dish-name" required error={errors.name?.message}>
        <Input id="dish-name" {...register("name")} placeholder="VD: Phở bò tái nạm" autoFocus />
      </FormField>

      {saleStatus ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-surface-muted px-3 py-2">
          <div>
            <p className="text-xs text-text-tertiary">
              {currentBranchId ? "Trạng thái tại chi nhánh" : "Trạng thái toàn nhà hàng"}
            </p>
            <p className="text-sm font-medium">{saleStatus.isSelling ? "Đang bán" : "Ngừng bán"}</p>
          </div>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={saleStatus.onChange}
            disabled={busy || saleStatus.isUpdating}
          >
            {saleStatus.isSelling ? "Ngừng bán món" : "Bán lại món"}
          </Button>
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <FormField
          label="Danh mục"
          htmlFor="dish-category"
          required
          error={errors.categoryId?.message}
        >
          <Controller
            control={control}
            name="categoryId"
            render={({ field }) => (
              <Select value={field.value} onValueChange={field.onChange}>
                <SelectTrigger id="dish-category" className="w-full">
                  <SelectValue placeholder="Chọn danh mục" />
                </SelectTrigger>
                <SelectContent>
                  {categories.map((c) => (
                    <SelectItem key={c.id} value={String(c.id)} className="cursor-pointer">
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          />
        </FormField>

        {/* Bắt buộc chọn, KHÔNG có giá trị mặc định — xem chú thích ở dishSchema */}
        <FormField
          label="Khu chế biến"
          htmlFor="dish-station"
          required
          error={errors.kitchenStationType?.message}
        >
          <Controller
            control={control}
            name="kitchenStationType"
            render={({ field }) => (
              <Select value={field.value} onValueChange={field.onChange}>
                <SelectTrigger id="dish-station" className="w-full">
                  <SelectValue placeholder="Chưa chọn" />
                </SelectTrigger>
                <SelectContent>
                  {legacyStation ? (
                    <SelectItem value={legacyStation} className="cursor-pointer">
                      {legacyStation} (giá trị cũ)
                    </SelectItem>
                  ) : null}
                  {KITCHEN_STATION_OPTIONS.map((s) => (
                    <SelectItem key={s.code} value={s.code} className="cursor-pointer">
                      {s.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          />
          {legacyStation && stationValue === legacyStation ? (
            <p className="mt-1.5 text-xs text-status-warning">
              Giá trị này chưa theo danh sách chuẩn. Nên chọn lại khu chế biến tương ứng rồi Lưu.
            </p>
          ) : null}
        </FormField>
      </div>

      <FormField
        label={soldByWeight ? "Giá gốc (đ/kg)" : "Giá gốc (đ)"}
        htmlFor="dish-base-price"
        required
        error={errors.basePrice?.message}
      >
        <Input
          id="dish-base-price"
          {...register("basePrice")}
          inputMode="numeric"
          placeholder="65000"
        />
        {soldByWeight ? (
          <p className="mt-1.5 text-xs text-text-tertiary">
            Đơn giá/kg được chốt ngay khi gửi order; thành tiền chỉ tính sau khi có số cân thật.
          </p>
        ) : null}
      </FormField>

      <div className="flex items-center justify-between rounded-card border border-border-default px-4 py-3">
        <div className="min-w-0 pr-3">
          <p className="text-sm font-semibold text-text-primary">Bán theo cân</p>
          <p className="mt-0.5 text-xs text-text-tertiary">
            Món tính tiền theo số cân thật, phải cân trước khi chế biến.
          </p>
        </div>
        <Controller
          control={control}
          name="soldByWeight"
          render={({ field }) => (
            <Switch
              checked={field.value}
              onCheckedChange={field.onChange}
              aria-label="Bán theo cân"
            />
          )}
        />
      </div>

      {/* Mục "Tùy chọn" trong DishModal (Requirement 5) */}
      <div className="space-y-2 rounded-2xl border border-border-default/80 bg-surface-page/50 p-3.5">
        <div className="flex items-center justify-between">
          <label className="text-xs font-bold uppercase tracking-wider text-text-secondary flex items-center gap-1.5">
            <Layers className="size-4 text-brand-primary" />
            <span>
              {isBranchManager ? "Topping dùng chung" : "Nhóm tùy chọn / Topping áp dụng"} (
              {selectedOptionGroupIds.length})
            </span>
          </label>
        </div>

        {optionGroupsError ? (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-2 text-sm text-text-secondary"
          >
            <span>Không tải được nhóm tùy chọn của món.</span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                if (availableGroupsQuery.isError) void availableGroupsQuery.refetch()
                if (linkedGroupsQuery.isError) void linkedGroupsQuery.refetch()
              }}
            >
              Thử lại
            </Button>
          </div>
        ) : optionGroupsLoading ? (
          <p role="status" className="text-sm text-text-secondary">
            Đang tải nhóm tùy chọn…
          </p>
        ) : availableOptionGroups.length === 0 ? (
          <p className="text-xs text-text-tertiary italic">
            {isBranchManager
              ? "Chưa có nhóm topping dùng chung. Quản trị nhà hàng có thể tạo nhóm."
              : 'Chưa có nhóm tùy chọn nào trong nhà hàng. Bạn có thể tạo thêm ở tab "Tùy chọn món".'}
          </p>
        ) : (
          <div className="grid grid-cols-1 items-start gap-2.5 sm:grid-cols-2">
            {availableOptionGroups.map((group) => (
              <DishOptionGroupCard
                key={group.id}
                group={group}
                checked={selectedOptionGroupIds.includes(group.id)}
                disabled={busy}
                onToggle={() => toggleOptionGroup(group.id)}
              />
            ))}
          </div>
        )}
      </div>

      <FormField label="Mô tả" htmlFor="dish-description" error={errors.description?.message}>
        <Input
          id="dish-description"
          {...register("description")}
          placeholder="VD: Nước dùng ninh 12 tiếng"
        />
      </FormField>

      <FormField label="Ảnh món" error={errors.imageUrl?.message}>
        <div className="flex items-center gap-3">
          <div className="flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-card border border-border-default bg-surface-muted">
            {selectedPreview || imageUrl ? (
              <img
                src={selectedPreview || imageUrl}
                alt="Ảnh món"
                className="size-full object-cover"
              />
            ) : (
              <ImagePlus className="size-6 text-text-tertiary" />
            )}
          </div>

          <div className="flex flex-col gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept={ACCEPTED_IMAGE_TYPES.join(",")}
              onChange={handlePickImage}
              className="hidden"
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={uploadImage.isPending}
              onClick={() => fileInputRef.current?.click()}
              className="gap-2"
            >
              {uploadImage.isPending ? (
                <>
                  <Loader2 className="size-4 animate-spin" /> Đang tải...
                </>
              ) : (
                <>{selectedPreview || imageUrl ? "Đổi ảnh" : "Tải ảnh lên"}</>
              )}
            </Button>
            {selectedPreview || imageUrl ? (
              <Button
                type="button"
                variant="link"
                size="sm"
                className="h-auto justify-start p-0 text-xs text-status-danger"
                onClick={() => {
                  setSelectedPreview(undefined)
                  setValue("imageUrl", "", { shouldDirty: true })
                  setValue("aiImage", false, { shouldDirty: true })
                }}
              >
                <X className="size-3.5" /> Gỡ ảnh
              </Button>
            ) : null}
            <p className="text-xs text-text-tertiary">JPEG · PNG · WebP · GIF, tối đa 5MB</p>
          </div>
        </div>
      </FormField>

      {(selectedPreview || imageUrl) && aiImage && (
        <p className="text-sm text-text-secondary">Ảnh minh họa</p>
      )}
      <Button
        type="button"
        variant="outline"
        disabled={!restaurantId || busy}
        aria-expanded={imageToolsOpen}
        onClick={() => setImageToolsOpen((open) => !open)}
      >
        <Sparkles aria-hidden="true" />
        Tạo ảnh minh họa
      </Button>
      {imageToolsOpen && (
        <section className="space-y-3 rounded-card border border-border-default p-4">
          <p className="text-sm text-text-secondary">
            AI dùng tên và mô tả món để minh họa phần ăn tiêu chuẩn. Kiểm tra ảnh trước khi chọn.
          </p>
          <label className="block space-y-1 text-sm">
            <span>Cách trình bày (tùy chọn)</span>
            <Input
              maxLength={250}
              value={imageStyle}
              onChange={(event) => setImageStyle(event.target.value)}
              placeholder="Ví dụ: đĩa trắng, góc chụp 45°"
              disabled={generating || busy}
            />
          </label>
          {generating && (
            <p role="status" className="text-sm">
              Đang tạo ảnh minh họa…
            </p>
          )}
          {generationError && (
            <p role="alert" className="text-sm text-status-danger">
              {generationError}
            </p>
          )}
          {preview && (
            <img
              src={preview}
              alt="Ảnh minh họa xem trước"
              className="aspect-square w-full max-w-64 rounded-lg object-cover"
            />
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={generating || busy}
              onClick={() => void createPreview()}
            >
              {preview ? "Tạo lại" : "Tạo ảnh"}
            </Button>
            {preview && (
              <Button
                type="button"
                disabled={generating || busy}
                onClick={() => {
                  setSelectedPreview(preview)
                  setValue("aiImage", true, { shouldDirty: true })
                  setImageToolsOpen(false)
                }}
              >
                Dùng ảnh này
              </Button>
            )}
            <Button
              type="button"
              variant="ghost"
              disabled={generating || busy}
              onClick={() => {
                setPreview(undefined)
                setGenerationError("")
                setImageToolsOpen(false)
              }}
            >
              Hủy
            </Button>
          </div>
        </section>
      )}

      <DialogFooter className="gap-2 sm:gap-2">
        <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
          Huỷ
        </Button>
        <Button
          type="submit"
          disabled={busy || generating || optionGroupsLoading || optionGroupsError}
        >
          {busy
            ? "Đang lưu..."
            : initialData
              ? "Lưu thay đổi"
              : currentBranchId
                ? "Thêm món riêng"
                : "Thêm món"}
        </Button>
      </DialogFooter>
    </form>
  )
}

function DishOptionGroupCard({
  group,
  checked,
  disabled,
  onToggle,
}: {
  group: OptionGroup
  checked: boolean
  disabled: boolean
  onToggle: () => void
}) {
  const options = useOptionItemsByGroup(group.id)

  return (
    <div
      className={cn(
        "min-w-0 rounded-xl border bg-surface-card transition-colors",
        checked ? "border-brand-primary/55" : "border-border-default",
      )}
    >
      <label
        className={cn(
          "flex min-h-12 items-center gap-2.5 rounded-t-xl px-3 py-2.5",
          checked && "bg-brand-primary-subtle",
          !disabled && "cursor-pointer hover:bg-brand-primary-subtle/60",
        )}
      >
        <Checkbox
          aria-label={group.name}
          checked={checked}
          disabled={disabled}
          onCheckedChange={onToggle}
        />
        <div className="min-w-0 flex-1">
          <p className="break-words text-sm font-bold text-text-primary">{group.name}</p>
          <p className="mt-0.5 text-xs text-text-secondary">
            {group.selectionType === "REQUIRED" ? "Bắt buộc" : "Tùy chọn"} · Tối đa{" "}
            {group.maxSelect}
          </p>
        </div>
      </label>

      <div className="border-t border-border-default/70 px-3 py-2.5">
        {options.isLoading ? (
          <p className="text-xs text-text-secondary">Đang tải lựa chọn…</p>
        ) : options.isError ? (
          <Button
            type="button"
            variant="link"
            size="sm"
            className="h-auto whitespace-normal p-0 text-left text-xs"
            onClick={() => void options.refetch()}
          >
            Không tải được lựa chọn · Thử lại
          </Button>
        ) : options.data?.length ? (
          <ul aria-label={`Lựa chọn của ${group.name}`} className="flex flex-wrap gap-1.5">
            {options.data.map((item) => (
              <li
                key={item.id}
                className="inline-flex min-w-0 max-w-full flex-wrap items-baseline gap-x-1 rounded-lg bg-surface-muted px-2 py-1 text-xs text-text-primary"
              >
                <span className="min-w-0 wrap-anywhere">{item.name}</span>
                {Number(item.extraPrice) > 0 && (
                  <span className="whitespace-nowrap font-semibold text-brand-primary">
                    +{Number(item.extraPrice).toLocaleString("vi-VN")}đ
                  </span>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-xs text-text-secondary">Chưa có lựa chọn</p>
        )}
      </div>
    </div>
  )
}
