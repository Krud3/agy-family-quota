import { describe, expect, test } from "bun:test";
import { render, screen } from "@testing-library/react";
import { ErrorMessage, Field } from "@/shared/ui";

const described = (element: HTMLElement) =>
  (element.getAttribute("aria-describedby") ?? "")
    .split(" ")
    .filter(Boolean)
    .map((id) => document.getElementById(id)?.textContent);

describe("Field", () => {
  test("names its control with the label", () => {
    render(<Field label="Name">{(control) => <input {...control} />}</Field>);

    const input = screen.getByRole("textbox", { name: "Name" });
    expect(input.getAttribute("aria-invalid")).toBeNull();
    expect(described(input)).toEqual([]);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  test("describes its control with the hint and the error", () => {
    render(
      <Field label="Points" hint="From 1 to 25" error="Ask for 1 to 25 points.">
        {(control) => <input {...control} />}
      </Field>,
    );

    const input = screen.getByRole("textbox", { name: "Points" });
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(described(input)).toEqual([
      "From 1 to 25",
      "Ask for 1 to 25 points.",
    ]);
    expect(screen.getByRole("alert").textContent).toBe(
      "Ask for 1 to 25 points.",
    );
  });

  test("gives each field its own control", () => {
    render(
      <>
        <Field label="From">
          {(control) => (
            <select {...control}>
              <option>Carla</option>
            </select>
          )}
        </Field>
        <Field label="Out of">
          {(control) => (
            <select {...control}>
              <option>Gemini</option>
            </select>
          )}
        </Field>
      </>,
    );

    expect(screen.getByRole("combobox", { name: "From" }).textContent).toBe(
      "Carla",
    );
    expect(screen.getByRole("combobox", { name: "Out of" }).textContent).toBe(
      "Gemini",
    );
  });

  test("an error message is announced, with a shape besides its color", () => {
    render(<ErrorMessage>It couldn't be sent. Try again.</ErrorMessage>);

    const alert = screen.getByRole("alert");
    expect(alert.textContent).toBe("It couldn't be sent. Try again.");
    expect(alert.querySelector("svg")?.getAttribute("aria-hidden")).toBe(
      "true",
    );
  });
});
