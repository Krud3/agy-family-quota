import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { join } from "node:path";
import { act, render } from "@testing-library/react";
import { Particles } from "@/shared/particles";
import { LookProvider, useLook } from "@/shared/theme";

const tokens = await Bun.file(
  join(import.meta.dir, "../theme/tokens.css"),
).text();

const WIDTH = 800;
const HEIGHT = 600;
const CALM = "(prefers-reduced-motion: reduce)";

type Stroke = {
  color: string;
  alpha: number;
  width: number;
  from: [number, number];
  to: [number, number];
};

let frames: Stroke[][] = [];
const context = {
  strokeStyle: "",
  globalAlpha: 1,
  lineWidth: 1,
  lineCap: "butt",
  from: [0, 0] as [number, number],
  to: [0, 0] as [number, number],
  setTransform() {},
  clearRect() {
    frames.push([]);
  },
  beginPath() {},
  moveTo(x: number, y: number) {
    this.from = [x, y];
  },
  lineTo(x: number, y: number) {
    this.to = [x, y];
  },
  stroke() {
    frames.at(-1)?.push({
      color: this.strokeStyle,
      alpha: this.globalAlpha,
      width: this.lineWidth,
      from: this.from,
      to: this.to,
    });
  },
};

const queued = new Map<number, FrameRequestCallback>();
let handle = 0;
let clock = 0;

function runFrames(count: number) {
  for (let i = 0; i < count; i++) {
    clock = Math.max(clock, performance.now()) + 50;
    const due = [...queued.values()];
    queued.clear();
    for (const callback of due) callback(clock);
  }
}

const matching = new Set<string>();
const mediaListeners = new Map<string, Set<() => void>>();
const listenersOf = (query: string) => {
  const found = mediaListeners.get(query) ?? new Set();
  mediaListeners.set(query, found);
  return found;
};

function report(isIntersecting: boolean) {
  act(() => {
    for (const observer of onScreen) observer(isIntersecting);
  });
}

function prefer(query: string, matches: boolean) {
  if (matches) matching.add(query);
  else matching.delete(query);
  act(() => {
    for (const listener of listenersOf(query)) listener();
  });
}

let onScreen: ((isIntersecting: boolean) => void)[] = [];
let observers = 0;
let resized: (() => void)[] = [];
let size = { width: WIDTH, height: HEIGHT };

function resize(width: number, height: number) {
  size = { width, height };
  act(() => {
    for (const observer of resized) observer();
  });
}

class FakeIntersectionObserver {
  constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
    this.report = (isIntersecting) => callback([{ isIntersecting }]);
  }
  report: (isIntersecting: boolean) => void;
  observe() {
    observers++;
    onScreen.push(this.report);
  }
  disconnect() {
    observers--;
    onScreen = onScreen.filter((observer) => observer !== this.report);
  }
}

class FakeResizeObserver {
  constructor(private callback: () => void) {}
  observe() {
    observers++;
    resized.push(this.callback);
  }
  disconnect() {
    observers--;
  }
}

const original = {
  matchMedia: globalThis.matchMedia,
  requestAnimationFrame: globalThis.requestAnimationFrame,
  cancelAnimationFrame: globalThis.cancelAnimationFrame,
  IntersectionObserver: globalThis.IntersectionObserver,
  ResizeObserver: globalThis.ResizeObserver,
  getContext: HTMLCanvasElement.prototype.getContext,
};
let hidden = false;

beforeEach(() => {
  frames = [];
  queued.clear();
  matching.clear();
  mediaListeners.clear();
  onScreen = [];
  observers = 0;
  resized = [];
  size = { width: WIDTH, height: HEIGHT };
  hidden = false;

  globalThis.matchMedia = ((query: string) => ({
    media: query,
    get matches() {
      return matching.has(query);
    },
    addEventListener: (_: string, listener: () => void) =>
      listenersOf(query).add(listener),
    removeEventListener: (_: string, listener: () => void) =>
      listenersOf(query).delete(listener),
  })) as unknown as typeof matchMedia;
  globalThis.requestAnimationFrame = (callback) => {
    queued.set(++handle, callback);
    return handle;
  };
  globalThis.cancelAnimationFrame = (frame) => {
    queued.delete(frame);
  };
  globalThis.IntersectionObserver =
    FakeIntersectionObserver as unknown as typeof IntersectionObserver;
  globalThis.ResizeObserver =
    FakeResizeObserver as unknown as typeof ResizeObserver;
  HTMLCanvasElement.prototype.getContext = (() =>
    context) as unknown as HTMLCanvasElement["getContext"];
  Object.defineProperties(HTMLCanvasElement.prototype, {
    offsetWidth: { configurable: true, get: () => size.width },
    offsetHeight: { configurable: true, get: () => size.height },
    getBoundingClientRect: {
      configurable: true,
      value: () => new DOMRect(0, 0, WIDTH, HEIGHT),
    },
  });
  Object.defineProperty(document, "hidden", {
    configurable: true,
    get: () => hidden,
  });

  const style = document.createElement("style");
  style.textContent = tokens;
  document.head.append(style);
});

afterEach(() => {
  const { getContext, ...globals } = original;
  Object.assign(globalThis, globals);
  HTMLCanvasElement.prototype.getContext = getContext;
  for (const name of [
    "offsetWidth",
    "offsetHeight",
    "getBoundingClientRect",
  ] as const)
    delete (HTMLCanvasElement.prototype as Partial<HTMLCanvasElement>)[name];
  delete (document as { hidden?: boolean }).hidden;
  document.head.innerHTML = "";
  document.documentElement.removeAttribute("data-look");
});

let switchLook: (look: "light" | "dark") => void;
function Switch() {
  switchLook = useLook().setLook;
  return null;
}

const open = (variant: "sky" | "page" | "verdict" = "page") =>
  render(
    <LookProvider>
      <Switch />
      <Particles variant={variant} />
    </LookProvider>,
  );

const pointerAt = (x: number, y: number) =>
  window.dispatchEvent(
    new PointerEvent("pointermove", { clientX: x, clientY: y }),
  );

const lastFrame = () => frames.at(-1) ?? [];

function reddish({ color }: Stroke) {
  const red = Number.parseInt(color.slice(1, 3), 16);
  const blue = Number.parseInt(color.slice(5, 7), 16);
  return red > blue;
}

function ringCenter() {
  const near = lastFrame().filter((stroke) => stroke.width > 1.9);
  const mean = (axis: 0 | 1) =>
    near.reduce((sum, { from, to }) => sum + (from[axis] + to[axis]) / 2, 0) /
    near.length;
  return { x: mean(0), y: mean(1) };
}

describe("particles", () => {
  test("Less motion: asked before opening the page", () => {
    matching.add(CALM);
    open();

    expect(frames).toHaveLength(1);
    expect(lastFrame().length).toBeGreaterThan(100);

    pointerAt(200, 400);
    report(true);
    runFrames(5);

    expect(frames).toHaveLength(1);
    expect(queued.size).toBe(0);
  });

  test("Less motion: asked after opening the page", () => {
    open();
    runFrames(3);
    expect(frames).toHaveLength(4);

    prefer(CALM, true);
    const still = frames.length;
    pointerAt(200, 400);
    runFrames(5);

    expect(frames).toHaveLength(still);
    expect(queued.size).toBe(0);

    prefer(CALM, false);
    runFrames(2);
    expect(frames.length).toBeGreaterThan(still + 1);
  });

  test("Out of sight", () => {
    open();
    runFrames(2);
    const drawn = frames.length;

    report(false);
    pointerAt(200, 400);
    runFrames(5);
    expect(frames).toHaveLength(drawn);
    expect(queued.size).toBe(0);

    report(true);
    runFrames(2);
    expect(frames).toHaveLength(drawn + 2);
  });

  test("Out of sight: a hidden tab", () => {
    open();
    runFrames(2);
    const drawn = frames.length;

    hidden = true;
    document.dispatchEvent(new Event("visibilitychange"));
    pointerAt(200, 400);
    runFrames(5);
    expect(frames).toHaveLength(drawn);
    expect(queued.size).toBe(0);

    hidden = false;
    document.dispatchEvent(new Event("visibilitychange"));
    runFrames(2);
    expect(frames).toHaveLength(drawn + 2);
  });

  test("Assistive technology", () => {
    const { container } = open();

    const canvas = container.querySelector("canvas");
    expect(canvas?.getAttribute("aria-hidden")).toBe("true");
    expect(container.textContent).toBe("");
  });

  test("the particles gather around the pointer and go back when it leaves", () => {
    open();
    pointerAt(200, 400);
    runFrames(100);

    expect(Math.abs(ringCenter().x - 200)).toBeLessThan(60);
    expect(Math.abs(ringCenter().y - 400)).toBeLessThan(60);

    document.documentElement.dispatchEvent(new PointerEvent("pointerleave"));
    runFrames(200);

    expect(ringCenter().x).toBeGreaterThan(450);
  });

  test("the colors are the look's, read again when it changes", () => {
    open();
    expect(lastFrame().some(reddish)).toBe(true);

    act(() => switchLook("dark"));

    expect(lastFrame().length).toBeGreaterThan(100);
    expect(lastFrame().some(reddish)).toBe(false);
  });

  test("the verdict's particles keep their colors in both looks", () => {
    open("verdict");

    act(() => switchLook("dark"));

    expect(lastFrame().some(reddish)).toBe(true);
  });

  test("each variant draws its own field", () => {
    const drawn = (["sky", "page", "verdict"] as const).map((variant) => {
      const view = open(variant);
      const strokes = lastFrame();
      view.unmount();
      return {
        count: strokes.length,
        strongest: Math.max(...strokes.map((stroke) => stroke.alpha)),
      };
    });

    const [sky, page, verdict] = drawn;
    expect(sky?.count).toBe(page?.count);
    expect(verdict?.count).toBeGreaterThan(3 * (page?.count ?? 0));
    expect(page?.strongest).toBeLessThanOrEqual(0.6);
    expect(sky?.strongest).toBeGreaterThan(0.6);
    expect(verdict?.strongest).toBeGreaterThan(0.95);
  });

  test("a page that grows gets more particles", () => {
    open();
    const before = lastFrame().length;

    resize(WIDTH, 2 * HEIGHT);

    expect(lastFrame().length).toBeGreaterThan(1.5 * before);
  });

  test("a canvas with no size draws once it gets one", () => {
    size = { width: 0, height: 0 };
    open();
    runFrames(2);
    expect(frames).toHaveLength(0);

    resize(WIDTH, HEIGHT);

    expect(lastFrame().length).toBeGreaterThan(100);
  });

  test("unmounting leaves no frame, observer or listener behind", () => {
    const targets = [window, document.documentElement, document];
    const spies = targets.map((target) => ({
      added: spyOn(target, "addEventListener"),
      removed: spyOn(target, "removeEventListener"),
    }));
    const view = open();

    view.unmount();

    expect(queued.size).toBe(0);
    expect(observers).toBe(0);
    expect(listenersOf(CALM).size).toBe(0);
    const calls = spies.map(({ added, removed }) => ({
      // React listens to it once per document, and never stops.
      added: added.mock.calls.filter(([type]) => type !== "selectionchange"),
      removed: removed.mock.calls,
    }));
    for (const { added, removed } of spies) {
      added.mockRestore();
      removed.mockRestore();
    }
    for (const { added, removed } of calls) {
      expect(added.length).toBeGreaterThan(0);
      for (const [type, listener] of added)
        expect(
          removed.some(
            ([name, removing]) => name === type && removing === listener,
          ),
        ).toBe(true);
    }
  });

  test("with no canvas context nothing is drawn or scheduled", () => {
    HTMLCanvasElement.prototype.getContext = () => null;
    open();

    expect(frames).toHaveLength(0);
    expect(queued.size).toBe(0);
  });
});
