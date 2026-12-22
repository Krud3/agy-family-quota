import type { ComponentProps } from "react";

export type BrandImageProps = { label?: string; className?: string };

export function BrandImage({
  label = "",
  className = "",
  ...image
}: BrandImageProps & ComponentProps<"img">) {
  return <img {...image} alt={label} className={className} />;
}
