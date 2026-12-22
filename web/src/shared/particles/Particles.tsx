import { useEffect, useRef } from "react";
import { useLook } from "@/shared/theme";
import {
  type Colors,
  type FieldOptions,
  ParticleField,
  type Rgb,
} from "./field";
import styles from "./Particles.module.css";

export type ParticlesVariant = "sky" | "page" | "verdict";

const FIELDS: Record<ParticlesVariant, FieldOptions & { tokenPrefix: string }> =
  {
    sky: {
      gap: 32,
      dash: 3.6,
      radius: 0.36,
      strength: 0.95,
      home: { x: 0.5, y: 0.42 },
      tokenPrefix: "--color-particle-",
    },
    page: {
      gap: 32,
      dash: 3.4,
      radius: 0.24,
      strength: 0.6,
      home: { x: 0.8, y: 0.2 },
      tokenPrefix: "--color-particle-",
    },
    verdict: {
      gap: 17,
      dash: 3,
      radius: 0.34,
      strength: 1,
      home: { x: 0.66, y: 0.5 },
      tokenPrefix: "--color-verdict-particle-",
    },
  };

function readColors(root: Element, prefix: string): Colors {
  const style = getComputedStyle(root);
  const read = (index: number): Rgb => {
    const hex = style.getPropertyValue(`${prefix}${index}`).trim();
    const channel = (at: number) => Number.parseInt(hex.slice(at, at + 2), 16);
    return [channel(1), channel(3), channel(5)];
  };
  return [read(1), read(2), read(3)];
}

export function Particles({
  variant,
  className = "",
}: {
  variant: ParticlesVariant;
  className?: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const colorsRef = useRef<Colors | null>(null);
  const repaintRef = useRef<() => void>(null);
  const { look } = useLook();

  // Declared before the effect that draws, so that the first frame has colors.
  useEffect(() => {
    const root = document.querySelector(`:root[data-look="${look}"]`);
    if (!root) return;
    colorsRef.current = readColors(root, FIELDS[variant].tokenPrefix);
    repaintRef.current?.();
  }, [look, variant]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;

    const calm = matchMedia("(prefers-reduced-motion: reduce)");
    const field = new ParticleField(FIELDS[variant]);
    let width = 0;
    let height = 0;
    let frame = 0;
    let last = 0;
    let onScreen = true;

    const paint = (ease: number) => {
      const colors = colorsRef.current;
      if (width && colors) field.draw(context, colors, ease);
    };
    const halt = () => {
      cancelAnimationFrame(frame);
      frame = 0;
    };
    const step = (now: number) => {
      const ease = field.advance((now - last) / 1000);
      last = now;
      paint(ease);
      frame = requestAnimationFrame(step);
    };
    const wake = () => {
      if (frame || !width || !onScreen || document.hidden || calm.matches)
        return;
      last = performance.now();
      frame = requestAnimationFrame(step);
    };
    const layout = () => {
      const { offsetWidth, offsetHeight } = canvas;
      if (!offsetWidth || !offsetHeight) return;
      if (offsetWidth === width && offsetHeight === height) return;
      width = offsetWidth;
      height = offsetHeight;
      const ratio = Math.min(devicePixelRatio || 1, 2);
      canvas.width = width * ratio;
      canvas.height = height * ratio;
      field.resize(width, height, ratio);
      paint(1);
      wake();
    };
    const follow = (event: PointerEvent) => {
      const box = canvas.getBoundingClientRect();
      const inside =
        event.clientX >= box.left &&
        event.clientX <= box.right &&
        event.clientY >= box.top &&
        event.clientY <= box.bottom;
      field.pointer = inside
        ? {
            x: ((event.clientX - box.left) * width) / box.width,
            y: ((event.clientY - box.top) * height) / box.height,
          }
        : null;
      wake();
    };
    const leave = () => {
      field.pointer = null;
    };
    const motionChanged = () => {
      field.pointer = null;
      halt();
      paint(1);
      wake();
    };
    const tabChanged = () => {
      if (document.hidden) halt();
      else wake();
    };

    window.addEventListener("pointermove", follow, { passive: true });
    document.documentElement.addEventListener("pointerleave", leave);
    document.addEventListener("visibilitychange", tabChanged);
    calm.addEventListener("change", motionChanged);
    const sizes = new ResizeObserver(layout);
    sizes.observe(canvas);
    const sight = new IntersectionObserver((entries) => {
      onScreen = entries.at(-1)?.isIntersecting ?? onScreen;
      if (onScreen) wake();
      else halt();
    });
    sight.observe(canvas);
    repaintRef.current = () => paint(1);
    layout();

    return () => {
      halt();
      window.removeEventListener("pointermove", follow);
      document.documentElement.removeEventListener("pointerleave", leave);
      document.removeEventListener("visibilitychange", tabChanged);
      calm.removeEventListener("change", motionChanged);
      sizes.disconnect();
      sight.disconnect();
      repaintRef.current = null;
    };
  }, [variant]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      tabIndex={-1}
      className={`${styles[variant]} ${className}`}
    />
  );
}
