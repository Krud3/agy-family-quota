import { describe, expect, test } from "bun:test";
import { render, screen } from "@testing-library/react";
import { AntigravityIcon, GoogleIcon } from "@/shared/brand";

describe.each([
  ["AntigravityIcon", AntigravityIcon, "antigravity-icon.svg"],
  ["GoogleIcon", GoogleIcon, "google-g.svg"],
])("%s", (_, Icon, file) => {
  test("is decorative without a label", () => {
    const { container } = render(<Icon />);

    expect(screen.queryByRole("img")).toBeNull();
    expect(container.querySelector("img")?.getAttribute("alt")).toBe("");
  });

  test("is named by its label", () => {
    render(<Icon label="Google Antigravity" />);

    const image = screen.getByRole("img", { name: "Google Antigravity" });
    expect(image.getAttribute("src")?.endsWith(file)).toBe(true);
  });
});
