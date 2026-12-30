import { BubbleField } from "../lib/finance";

const shares = [0.36, 0.22, 0.14, 0.1, 0.08, 0.06, 0.04];
const items = (list = shares) => list.map((share, index) => ({ id: `b${index}`, share }));
const run = (field: BubbleField, seconds: number) => { for (let frame = 0; frame < seconds * 60; frame += 1) field.step(1 / 60); };
const overlap = (field: BubbleField) => Math.max(...field.bodies.flatMap((a, i) => field.bodies.slice(i + 1).map((b) => a.r + b.r - Math.hypot(a.x - b.x, a.y - b.y))));
const inside = (field: BubbleField) => field.bodies.every((body) => body.x - body.r >= -0.5 && body.y - body.r >= -0.5 && body.x + body.r <= field.width + 0.5 && body.y + body.r <= field.height + 0.5);

it.each([[313, shares], [240, shares], [560, shares], [313, Array(6).fill(1 / 6)], [313, [1]]])("floats without piling up or leaving (%s wide)", (width, list) => {
  const field = new BubbleField();
  field.set(items(list), width);
  run(field, 6);
  let worst = -Infinity;
  for (let second = 0; second < 20; second += 1) { run(field, 1); worst = Math.max(worst, overlap(field)); expect(inside(field)).toBe(true); }
  if (list.length > 1) expect(worst).toBeLessThan(4);
});

it("never stops moving, but stays lazy", () => {
  const field = new BubbleField();
  field.set(items(), 313);
  run(field, 10);
  const before = field.bodies.map(({ x, y }) => ({ x, y }));
  run(field, 3);
  const moved = field.bodies.map((body, index) => Math.hypot(body.x - before[index].x, body.y - before[index].y));
  expect(Math.max(...moved)).toBeGreaterThan(2);
  expect(Math.max(...field.bodies.map((body) => Math.hypot(body.vx, body.vy)))).toBeLessThan(80);
});

it("follows your finger, shoves the rest and can be flung", () => {
  const field = new BubbleField();
  field.set(items(), 313);
  run(field, 6);
  field.hold("b6");
  field.drag(field.width / 2, field.height / 2);
  run(field, 2);
  expect(field.bodies[6]).toMatchObject({ x: field.width / 2, y: field.height / 2 });
  expect(overlap(field)).toBeLessThan(6);
  field.release(900, 0);
  run(field, 0.3);
  expect(field.bodies[6].x).toBeGreaterThan(field.width / 2 + 5);
  run(field, 8);
  expect(inside(field)).toBe(true);
});

it("grows the one you tap, and keeps places when sizes change", () => {
  const field = new BubbleField();
  field.set(items(), 313);
  run(field, 6);
  const small = field.bodies[4];
  expect(field.at(small.x, small.y)?.id).toBe("b4");
  field.tap("b4");
  run(field, 3);
  expect(field.bodies[4].r).toBeGreaterThan(small.base * 1.3);
  expect(overlap(field)).toBeLessThan(6);
  const { x, y } = field.bodies[0];
  field.set(items([0.5, ...shares.slice(1)]), 313);
  expect(field.bodies[0]).toMatchObject({ x, y });
  field.set([{ id: "b0", share: 1 }], 313, true);
  expect(field.grown).toBeNull();
  expect(field.bodies[0].r).toBe(field.bodies[0].base);
});
