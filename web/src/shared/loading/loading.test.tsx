import { afterEach, beforeEach, describe, expect, jest, test } from "bun:test";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { LanguageProvider } from "@/shared/i18n";
import { Loading, LoadingFailed, useLoad } from "@/shared/loading";

type Request = ReturnType<typeof Promise.withResolvers<string>>;

function source() {
  const requests: Request[] = [];
  const load = () => {
    const request = Promise.withResolvers<string>();
    requests.push(request);
    return request.promise;
  };
  const settle = (how: (request: Request) => void) => (index: number) =>
    act(async () => {
      const request = requests[index];
      if (!request) throw new Error(`There is no request ${index}`);
      how(request);
    });
  return {
    load,
    requests,
    arrives: (index: number, data: string) =>
      settle((request) => request.resolve(data))(index),
    fails: settle((request) => request.reject(new Error("No connection"))),
  };
}

function View({ load }: { load: () => Promise<string> }) {
  const result = useLoad(load);
  if (result.status === "loading") return <Loading />;
  if (result.status === "failed")
    return <LoadingFailed onRetry={result.reload} />;
  return (
    <>
      <p>{result.data}</p>
      <button type="button" onClick={result.reload}>
        Reload
      </button>
    </>
  );
}

const open = (load: () => Promise<string>) =>
  render(<View load={load} />, { wrapper: LanguageProvider });

const press = (name: string) =>
  fireEvent.click(screen.getByRole("button", { name }));

const pass = (milliseconds: number) =>
  act(async () => {
    jest.advanceTimersByTime(milliseconds);
  });

function visibility(state: "visible" | "hidden") {
  Object.defineProperty(document, "visibilityState", {
    configurable: true,
    get: () => state,
  });
  fireEvent(document, new Event("visibilitychange"));
}

beforeEach(() => {
  localStorage.setItem("language", "en");
  jest.useFakeTimers();
});

afterEach(() => {
  jest.useRealTimers();
  Reflect.deleteProperty(document, "visibilityState");
});

describe("loading and failing", () => {
  test("Loading", async () => {
    const quota = source();
    open(quota.load);
    expect(screen.getByRole("status").textContent).toBe("Loading the quota");

    await quota.arrives(0, "24%");
    expect(screen.getByText("24%")).toBeTruthy();
    expect(screen.queryByRole("status")).toBeNull();
  });

  test("It can't be loaded", async () => {
    const quota = source();
    open(quota.load);
    await quota.fails(0);
    expect(screen.getByRole("alert").textContent).toContain(
      "The quota couldn’t be loaded",
    );

    press("Try again");
    expect(screen.getByRole("status")).toBeTruthy();
    await quota.fails(1);
    press("Try again");
    await quota.arrives(2, "24%");
    expect(screen.getByText("24%")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  test("in Spanish", async () => {
    localStorage.setItem("language", "es");
    const quota = source();
    open(quota.load);
    expect(screen.getByRole("status").textContent).toBe("Cargando la cuota");

    await quota.fails(0);
    expect(screen.getByRole("heading").textContent).toBe(
      "No se pudo cargar la cuota",
    );
    expect(
      screen.getByText("Revisa tu conexión e intenta de nuevo."),
    ).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Intentar de nuevo" }),
    ).toBeTruthy();
  });
});

describe("data stays current", () => {
  test("Coming back to the tab", async () => {
    const quota = source();
    open(quota.load);
    await quota.arrives(0, "24%");

    visibility("hidden");
    await pass(180_000);
    expect(quota.requests).toHaveLength(1);

    visibility("visible");
    expect(quota.requests).toHaveLength(2);
    expect(screen.getByText("24%")).toBeTruthy();
    expect(screen.queryByRole("status")).toBeNull();

    await quota.arrives(1, "31%");
    expect(screen.getByText("31%")).toBeTruthy();
  });

  test("refreshes each minute while visible, one refresh at a time", async () => {
    const quota = source();
    open(quota.load);
    await quota.arrives(0, "24%");

    await pass(59_000);
    expect(quota.requests).toHaveLength(1);
    await pass(1_000);
    expect(quota.requests).toHaveLength(2);
    await pass(120_000);
    expect(quota.requests).toHaveLength(2);

    await quota.arrives(1, "31%");
    await pass(60_000);
    expect(quota.requests).toHaveLength(3);
  });

  test("A refresh fails", async () => {
    const quota = source();
    open(quota.load);
    await quota.arrives(0, "24%");

    await pass(60_000);
    await quota.fails(1);

    expect(screen.getByText("24%")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  test("An old answer arrives late", async () => {
    const quota = source();
    open(quota.load);
    await quota.arrives(0, "24%");

    press("Reload");
    press("Reload");
    await quota.arrives(2, "40%");
    await quota.arrives(1, "31%");

    expect(screen.getByText("40%")).toBeTruthy();
    expect(screen.queryByText("31%")).toBeNull();
  });

  test("a view that asks for something else never shows the previous data", async () => {
    const december = source();
    const november = source();
    const { rerender } = open(december.load);
    await december.arrives(0, "December");
    press("Reload");

    rerender(<View load={november.load} />);
    expect(screen.getByRole("status")).toBeTruthy();
    expect(screen.queryByText("December")).toBeNull();

    await december.arrives(1, "December again");
    expect(screen.getByRole("status")).toBeTruthy();
    await november.arrives(0, "November");
    expect(screen.getByText("November")).toBeTruthy();
  });

  test("a view that is gone asks for nothing more", async () => {
    const quota = source();
    const { unmount } = open(quota.load);
    await quota.arrives(0, "24%");
    unmount();

    await pass(120_000);
    visibility("visible");
    expect(quota.requests).toHaveLength(1);
  });
});
