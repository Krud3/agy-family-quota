import type { ComponentProps, MouseEvent } from "react";
import { ADDRESSES, goTo, useAddress, type View } from "./address";

type LinkProps = Omit<
  ComponentProps<"a">,
  "href" | "target" | "onClick" | "aria-current"
> & { to: View };

export function Link({ to, ...props }: LinkProps) {
  const current = useAddress() === to;

  function follow(event: MouseEvent) {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)
      return;
    event.preventDefault();
    goTo(to);
  }

  return (
    <a
      {...props}
      href={ADDRESSES[to]}
      aria-current={current ? "page" : undefined}
      onClick={follow}
    />
  );
}
