import { describe, expect, test } from "bun:test";
import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ADDRESSES, Link, useAddress } from "@/shared/routing";

function Page() {
  return (
    <>
      <h1>{useAddress()}</h1>
      <Link to="week">Week</Link>
      <Link to="gifts">Gifts</Link>
      <Link to="month">Month</Link>
    </>
  );
}

const view = () => screen.getByRole("heading").textContent;
const link = (name: string) => screen.getByRole("link", { name });

describe("routing", () => {
  test("each view opens at its own address", () => {
    expect(ADDRESSES).toEqual({
      week: "/",
      gifts: "/gifts",
      month: "/month",
      devices: "/devices",
    });
    history.replaceState(null, "", "/devices");
    render(<Page />);
    expect(view()).toBe("devices");
  });

  test("a link changes the view and the address, and is marked as current", async () => {
    render(<Page />);
    expect(link("Week").getAttribute("aria-current")).toBe("page");

    await userEvent.click(link("Month"));

    expect(view()).toBe("month");
    expect(location.pathname).toBe("/month");
    expect(link("Month").getAttribute("aria-current")).toBe("page");
    expect(link("Week").getAttribute("aria-current")).toBeNull();
  });

  test("Going back", async () => {
    render(<Page />);
    await userEvent.click(link("Gifts"));
    await userEvent.click(link("Month"));

    await act(async () => {
      const arrived = new Promise((resolve) =>
        addEventListener("popstate", resolve, { once: true }),
      );
      history.back();
      await arrived;
    });

    expect(view()).toBe("gifts");
    expect(location.pathname).toBe("/gifts");
  });

  test("An address that doesn't exist", () => {
    history.replaceState(null, "", "/nothing-here");
    const entries = history.length;
    render(<Page />);

    expect(view()).toBe("week");
    expect(location.pathname).toBe("/");
    expect(history.length).toBe(entries);
  });

  test("choosing the current view adds nothing to the history", async () => {
    render(<Page />);
    await userEvent.click(link("Gifts"));
    const entries = history.length;
    await userEvent.click(link("Gifts"));
    expect(history.length).toBe(entries);
  });

  test("a click with a modifier is left to the browser", () => {
    render(<Page />);
    for (const key of ["ctrlKey", "metaKey", "shiftKey", "altKey"]) {
      let handled: boolean | undefined;
      const stop = (event: Event) => {
        handled = event.defaultPrevented;
        event.preventDefault();
      };
      addEventListener("click", stop, { once: true });
      fireEvent.click(link("Gifts"), { [key]: true });
      expect(handled).toBe(false);
    }
    expect(link("Gifts").getAttribute("href")).toBe("/gifts");
    expect(view()).toBe("week");
  });
});
