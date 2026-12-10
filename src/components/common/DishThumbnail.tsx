import { useState } from "react"
import { Utensils } from "lucide-react"
import { cn } from "@/lib/utils"

export function DishThumbnail({
  imageUrl,
  alt = "",
  className,
}: {
  imageUrl?: string | null
  alt?: string
  className?: string
}) {
  const src = imageUrl?.trim()
  const [failedSrc, setFailedSrc] = useState<string>()

  return (
    <span
      className={cn(
        "flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-surface-muted text-text-tertiary md:size-10",
        className,
      )}
    >
      {src && failedSrc !== src ? (
        <img
          src={src}
          alt={alt}
          loading="lazy"
          decoding="async"
          className="size-full object-cover"
          onError={() => setFailedSrc(src)}
        />
      ) : (
        <Utensils aria-hidden="true" className="size-4 md:size-5" />
      )}
    </span>
  )
}
