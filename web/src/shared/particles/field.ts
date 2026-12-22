export type FieldOptions = {
  gap: number;
  dash: number;
  radius: number;
  strength: number;
  home: { x: number; y: number };
};

export type Rgb = readonly [number, number, number];
export type Colors = readonly [Rgb, Rgb, Rgb];

type Point = { x: number; y: number };
type Dot = Point & { size: number };

const SEED = 20261222;

function smooth(from: number, to: number, x: number) {
  const k = Math.min(1, Math.max(0, (x - from) / (to - from)));
  return k * k * (3 - 2 * k);
}

function wave(x: number, y: number, t: number) {
  return (
    (Math.sin(x + t) +
      Math.sin(y * 1.3 - t * 0.8) +
      Math.sin((x + y) * 0.7 + t * 0.5)) /
    3
  );
}

function tint([first, second, third]: Colors, k: number) {
  const [from, to, part] =
    k < 0.7 ? [first, second, k / 0.7] : [second, third, (k - 0.7) / 0.3];
  const channels = from.map((c, i) =>
    Math.round(c + ((to[i] ?? c) - c) * part),
  );
  return `#${channels.map((c) => c.toString(16).padStart(2, "0")).join("")}`;
}

export class ParticleField {
  pointer: Point | null = null;
  private readonly options: FieldOptions;
  private time = 4;
  private width = 0;
  private height = 0;
  private ratio = 1;
  private dots: Dot[] = [];
  private ring: Point = { x: 0, y: 0 };

  constructor(options: FieldOptions) {
    this.options = options;
  }

  resize(width: number, height: number, ratio: number) {
    this.width = width;
    this.height = height;
    this.ratio = ratio;
    let n = SEED;
    const random = () => {
      n = (n * 48271) % 2147483647;
      return n / 2147483647;
    };
    const { gap } = this.options;
    this.dots = [];
    for (let y = -gap / 2; y < height + gap; y += gap)
      for (let x = -gap / 2; x < width + gap; x += gap)
        this.dots.push({
          x: x + (random() - 0.5) * gap * 0.9,
          y: y + (random() - 0.5) * gap * 0.9,
          size: 0,
        });
    this.ring = this.rest();
  }

  advance(seconds: number) {
    const dt = Math.min(0.05, Math.max(0, seconds));
    this.time += dt;
    const goal = this.pointer ?? this.rest();
    const pull = 1 - Math.exp(-dt * (this.pointer ? 2.2 : 0.7));
    this.ring.x += (goal.x - this.ring.x) * pull;
    this.ring.y += (goal.y - this.ring.y) * pull;
    return 1 - Math.exp(-dt * 13);
  }

  draw(context: CanvasRenderingContext2D, colors: Colors, ease: number) {
    const { ring, time: t, options } = this;
    const radius =
      Math.min(this.height, 900) *
      options.radius *
      (1 + Math.sin(t) * 0.16 + Math.cos(t * 3) * 0.08);
    context.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);
    context.clearRect(0, 0, this.width, this.height);
    context.lineCap = "round";
    for (const dot of this.dots) {
      const x = dot.x + wave(dot.x * 0.012, dot.y * 0.012, t * 0.7) * 9;
      const y = dot.y + wave(dot.y * 0.011, dot.x * 0.013, t * 0.6 + 5) * 9;
      const dx = x - ring.x;
      const dy = y - ring.y;
      const far = Math.hypot(dx, dy) || 1;
      const band =
        far < radius
          ? smooth(radius * 0.1, radius, far)
          : 1 - smooth(radius, radius * 1.7, far);
      const near = band * band;
      const ambient =
        0.12 + (0.16 * (wave(dot.x * 0.006, dot.y * 0.007, t * 0.4) + 1)) / 2;
      dot.size += (ambient + near * 0.9 - dot.size) * ease;
      const push = 1 + near * 0.16;
      const px = ring.x + dx * push;
      const py = ring.y + dy * push;
      const angle =
        Math.atan2(dy, dx) + wave(dot.x * 0.03, dot.y * 0.03, t * 0.8) * 0.5;
      const length = dot.size * options.dash;
      const hue = (wave(dot.x * 0.0045 + 1, dot.y * 0.005, t * 0.35) + 1) / 2;
      context.strokeStyle = tint(colors, smooth(0.25, 0.9, hue));
      context.globalAlpha =
        options.strength * (0.25 + 0.75 * Math.min(1, dot.size));
      context.lineWidth = 0.8 + dot.size * 1.9;
      context.beginPath();
      context.moveTo(
        px - Math.cos(angle) * length,
        py - Math.sin(angle) * length,
      );
      context.lineTo(
        px + Math.cos(angle) * length,
        py + Math.sin(angle) * length,
      );
      context.stroke();
    }
  }

  private rest(): Point {
    const { x, y } = this.options.home;
    return {
      x: this.width * x + Math.sin(this.time * 0.5) * this.width * 0.05,
      y: Math.min(this.height, 900) * y + Math.cos(this.time * 0.37) * 24,
    };
  }
}
