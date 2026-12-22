import { describe, expect, test } from "bun:test";
import { render, screen } from "@testing-library/react";
import { PageTitle, Panel, PanelTitle, Row } from "@/shared/ui";

describe("page building blocks", () => {
  test("PageTitle is the page's main heading, with its introduction", () => {
    const { container } = render(
      <PageTitle intro="Ask someone for part of their share.">Gifts</PageTitle>,
    );

    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Gifts");
    expect(container.textContent).toBe(
      "GiftsAsk someone for part of their share.",
    );
  });

  test("Panel is a section headed by its titles", () => {
    const { container } = render(
      <Panel aria-label="Gemini">
        <PanelTitle aside="29% left for everyone">Gemini</PanelTitle>
        <PanelTitle divided={false}>Ask for points</PanelTitle>
      </Panel>,
    );

    expect(screen.getByRole("region", { name: "Gemini" })).toBeTruthy();
    expect(
      screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent),
    ).toEqual(["Gemini", "Ask for points"]);
    expect(container.textContent).toContain("29% left for everyone");
  });

  test("Row reads in order: title, mark, detail, end, actions, then what is below", () => {
    const { container } = render(
      <Row
        title="Ana (you)"
        mark="Near your share"
        detail="No answer yet."
        end="24% of 25%"
        actions={<button type="button">Cancel</button>}
        note="Received 5 points"
      >
        <span>bar</span>
      </Row>,
    );

    expect(container.textContent).toBe(
      "Ana (you)Near your shareNo answer yet.24% of 25%CancelbarReceived 5 points",
    );
  });
});
