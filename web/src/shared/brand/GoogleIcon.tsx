import { BrandImage, type BrandImageProps } from "./BrandImage";
import google from "./google-g.svg";

export function GoogleIcon(props: BrandImageProps) {
  // The file's own size: Google's guidelines don't allow another size for the "G".
  return <BrandImage {...props} src={google} width={40} height={40} />;
}
