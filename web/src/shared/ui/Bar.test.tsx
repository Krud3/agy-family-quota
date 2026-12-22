import { describe, expect, test } from "bun:test";
import { render, screen } from "@testing-library/react";
import { Bar, StatusMark } from "@/shared/ui";

const parts = () =>
  [...screen.getByRole("img").children].map((part) => {
    const { width, left } = (part as HTMLElement).style;
    return { width, left };
  });

describe("Bar", () => {
  test("says what it shows to whoever can't see it", () => {
    render(
      <Bar
        value={24}
        mark={25}
        scale={40}
        label="Ana: used 24% of a 25% share"
      />,
    );

    const bar = screen.getByRole("img", {
      name: "Ana: used 24% of a 25% share",
    });
    expect(bar.title).toBe("Ana: used 24% of a 25% share");
  });

  test("measures its fill and its mark against the scale", () => {
    render(<Bar value={24} mark={25} scale={40} label="24 of 25" />);

    expect(parts()).toEqual([
      { width: "62.5%", left: "" },
      { width: "60%", left: "" },
      { width: "", left: "62.5%" },
    ]);
  });

  test("has only its fill without a mark, and never runs past its end", () => {
    render(<Bar value={120} scale={100} label="120%" />);

    expect(parts()).toEqual([{ width: "100%", left: "" }]);
  });
});

describe("StatusMark", () => {
  const shape = (state: "near" | "reached") => {
    const { container, unmount } = render(
      <StatusMark state={state}>Share used up</StatusMark>,
    );
    const icon = container.querySelector("svg");
    const found = {
      path: icon?.querySelector("path")?.getAttribute("d"),
      hidden: icon?.getAttribute("aria-hidden"),
      text: container.textContent,
    };
    unmount();
    return found;
  };

  test("tells its states apart by shape and words, not only color", () => {
    const near = shape("near");
    const reached = shape("reached");

    expect(near).toEqual({
      path: "M6 0 12 12H0Z",
      hidden: "true",
      text: "Share used up",
    });
    expect(reached.path).toBe("M6 0A6 6 0 1 0 6 12 6 6 0 1 0 6 0Z");
  });
});
