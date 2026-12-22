import styles from "./AntigravityIcon.module.css";
import icon from "./antigravity-icon.svg";
import { BrandImage, type BrandImageProps } from "./BrandImage";

export function AntigravityIcon({ className = "", ...props }: BrandImageProps) {
  return (
    <BrandImage
      {...props}
      src={icon}
      className={`${styles.icon} ${className}`}
    />
  );
}
