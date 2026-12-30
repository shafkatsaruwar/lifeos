import { packBubbles } from "./look";

/**
 * Bubbles that drift toward the middle, bump into each other, and can be flung or tapped to grow.
 * Only the motion lives here; each app draws the bodies its own way.
 */
export type Body = { id: string; x: number; y: number; r: number; /** Size before any growing. */ base: number; vx: number; vy: number };

const GAP = 5;
const GROWN = 1.45;
/** How much the others give way when one is grown. */
const SMALLER = 0.9;

export class BubbleField {
  bodies: Body[] = [];
  width = 0;
  height = 0;
  grown: string | null = null;
  private held: string | null = null;
  private time = 0;

  /** Same bubble, same place: only sizes change, and new ones float in from outside. */
  set(items: { id: string; share: number }[], width: number, still = false) {
    const { bubbles, height } = packBubbles(items.map((item) => item.share), width);
    this.width = width;
    this.height = items.length ? Math.max(260, height + 44) : 0;
    const top = (this.height - height) / 2;
    this.bodies = items.map((item, index) => {
      const { x, y, size } = bubbles[index];
      const base = size / 2;
      const old = this.bodies.find((body) => body.id === item.id);
      if (old && !still) return { ...old, base };
      const [homeX, homeY] = [x + base, top + y + base];
      if (still) return { id: item.id, x: homeX, y: homeY, r: base, base, vx: 0, vy: 0 };
      const away = 1.5;
      return { id: item.id, x: width / 2 + (homeX - width / 2) * away, y: this.height / 2 + (homeY - this.height / 2) * away, r: base * 0.2, base, vx: 0, vy: 0 };
    });
    if (!this.bodies.some((body) => body.id === this.grown)) this.grown = null;
    if (!this.bodies.some((body) => body.id === this.held)) this.held = null;
  }

  private goal(body: Body) {
    if (this.grown === body.id) return Math.min(body.base * GROWN, this.width * 0.31, this.height * 0.38);
    return this.grown ? body.base * SMALLER : body.base;
  }

  /** Topmost is the grown one, like it's drawn. */
  at(x: number, y: number): Body | undefined {
    return [...this.bodies].sort((a, b) => Number(b.id === this.grown) - Number(a.id === this.grown)).find((body) => Math.hypot(body.x - x, body.y - y) <= body.r + 4);
  }
  tap(id: string) {
    this.grown = this.grown === id ? null : id;
  }
  /** Without motion, growing happens in place. */
  settle() {
    for (const body of this.bodies) body.r = this.goal(body);
  }
  hold(id: string) {
    this.held = id;
  }
  drag(x: number, y: number) {
    const body = this.bodies.find((item) => item.id === this.held);
    if (!body) return;
    body.x = clamp(x, body.r, this.width - body.r);
    body.y = clamp(y, body.r, this.height - body.r);
    body.vx = body.vy = 0;
  }
  release(vx = 0, vy = 0) {
    const body = this.bodies.find((item) => item.id === this.held);
    if (body) [body.vx, body.vy] = [clamp(vx, -1400, 1400), clamp(vy, -1400, 1400)];
    this.held = null;
  }

  step(seconds: number) {
    const dt = Math.min(1 / 30, Math.max(0, seconds));
    this.time += dt;
    const calm = Math.exp(-1.5 * dt);
    this.bodies.forEach((body, index) => {
      body.r += (this.goal(body) - body.r) * Math.min(1, dt * 7);
      if (body.id === this.held) return;
      // A slow pull home, plus a lazy drift that's different for each one.
      body.vx = (body.vx + ((this.width / 2 - body.x) * 0.9 + Math.sin(this.time * 0.7 + index * 2.4) * 26) * dt) * calm;
      body.vy = (body.vy + ((this.height / 2 - body.y) * 1.5 + Math.cos(this.time * 0.55 + index * 1.7) * 26) * dt) * calm;
      body.x += body.vx * dt;
      body.y += body.vy * dt;
    });
    for (let pass = 0; pass < 4; pass += 1) {
      for (let i = 0; i < this.bodies.length; i += 1) {
        for (let j = i + 1; j < this.bodies.length; j += 1) this.bump(this.bodies[i], this.bodies[j]);
      }
      for (const body of this.bodies) this.wall(body);
    }
  }

  private bump(a: Body, b: Body) {
    let [dx, dy] = [b.x - a.x, b.y - a.y];
    let gap = Math.hypot(dx, dy);
    if (gap < 0.01) [dx, dy, gap] = [0.01, 0.01, 0.0142];
    const over = a.r + b.r + GAP - gap;
    if (over <= 0) return;
    const [nx, ny] = [dx / gap, dy / gap];
    // Bigger ones move less. The one under your finger doesn't move at all.
    const [ma, mb] = [a.id === this.held ? 0 : 1 / (a.r * a.r), b.id === this.held ? 0 : 1 / (b.r * b.r)];
    if (!(ma + mb)) return;
    const [ga, gb] = [ma / (ma + mb), mb / (ma + mb)];
    const push = over * 0.45;
    a.x -= nx * push * ga; a.y -= ny * push * ga;
    b.x += nx * push * gb; b.y += ny * push * gb;
    const closing = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
    const kick = Math.max(0, -closing) * 1.35 + over * 1.2;
    a.vx -= nx * kick * ga; a.vy -= ny * kick * ga;
    b.vx += nx * kick * gb; b.vy += ny * kick * gb;
  }

  private wall(body: Body) {
    const [x, y] = [clamp(body.x, body.r, this.width - body.r), clamp(body.y, body.r, this.height - body.r)];
    if (x !== body.x) body.vx *= -0.5;
    if (y !== body.y) body.vy *= -0.5;
    body.x = x;
    body.y = y;
  }
}

const clamp = (value: number, low: number, high: number) => (high < low ? (low + high) / 2 : Math.min(high, Math.max(low, value)));
