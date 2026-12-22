import { describe, expect, mock, test } from "bun:test";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Button } from "@/shared/ui";

const button = () => screen.getByRole<HTMLButtonElement>("button");

describe("Button", () => {
  test("is disabled while its action runs, so it runs once", async () => {
    const running = Promise.withResolvers<void>();
    const action = mock(() => running.promise);
    render(<Button onClick={action}>Give 5 points</Button>);

    await userEvent.click(button());
    expect(button().disabled).toBe(true);
    await userEvent.click(button());
    expect(action).toHaveBeenCalledTimes(1);

    await act(async () => running.resolve());
    expect(button().disabled).toBe(false);
  });

  test("an action that answers at once leaves it enabled", async () => {
    const action = mock(() => {});
    render(<Button onClick={action}>Keep it</Button>);

    await userEvent.click(button());

    expect(action).toHaveBeenCalledTimes(1);
    expect(button().disabled).toBe(false);
  });

  test("can be disabled by its caller", async () => {
    const action = mock(() => {});
    render(
      <Button disabled onClick={action}>
        Previous
      </Button>,
    );

    await userEvent.click(button());

    expect(action).not.toHaveBeenCalled();
  });

  test("submits a form only when asked to", async () => {
    const submit = mock((event: { preventDefault: () => void }) =>
      event.preventDefault(),
    );
    render(
      <form onSubmit={submit}>
        <Button>Cancel</Button>
        <Button type="submit">Send the request</Button>
      </form>,
    );

    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(submit).not.toHaveBeenCalled();

    await userEvent.click(
      screen.getByRole("button", { name: "Send the request" }),
    );
    expect(submit).toHaveBeenCalledTimes(1);
  });
});
