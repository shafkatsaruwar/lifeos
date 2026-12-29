import { spentIn } from "./engine";
import { formatMoney } from "./money";
import type { FinanceData, Transaction } from "./types";

/** "$1,240" and ".55", so the cents can sit back. */
export function splitMoney(cents: number): [string, string] {
  const text = formatMoney(cents);
  return [text.slice(0, -3), text.slice(-3)];
}

/** Icon names both apps have. */
export type FinanceIcon = "cart" | "coffee" | "ride" | "phone" | "health" | "fun" | "home" | "family" | "school" | "clothes" | "income" | "move" | "other";
const ICONS: [FinanceIcon, RegExp][] = [
  ["coffee", /\beat|coffee|caf|restaurant|dining|takeout|breakfast|lunch|dinner|thai|pizza|burger|taco|boba|dunkin|starbucks|mcdonald/i],
  ["cart", /food|grocer|market|shopping|walmart|target\b/i],
  ["ride", /ride|getting around|transit|transport|\bgas\b|\bcar\b|\bbus\b|train|uber|lyft|mbta|parking/i],
  ["phone", /phone|internet|wifi|subscription|stream/i],
  ["health", /health|medic|doctor|pharmac|gym|fitness/i],
  ["fun", /fun|misc|game|movie|hobb/i],
  ["home", /home|rent|hous|util|electric/i],
  ["family", /family|parent|gift|zaka|charit|donat/i],
  ["school", /school|educat|tuition|book|class/i],
  ["clothes", /cloth|shoe/i],
];
export const categoryIcon = (name = ""): FinanceIcon => ICONS.find(([, test]) => test.test(name))?.[0] ?? "other";
export function transactionIcon(data: FinanceData, tx: Transaction): FinanceIcon {
  if (tx.type !== "expense") return tx.type === "income" ? "income" : "move";
  return categoryIcon(data.categories.find((category) => category.id === tx.categoryId)?.name ?? tx.description);
}

export type Slice = { id: string; name: string; cents: number; share: number; icon: FinanceIcon; /** Part of the budget used, 0 to 1. Missing without a budget. */ used?: number };

/** [name, essential] */
export const USUAL_CATEGORIES: [string, boolean][] = [["Food", true], ["Getting around", true], ["Phone and internet", true], ["Health", true], ["Eating out", false], ["Fun", false]];

/** Empty bubbles, all the same size, for a month with no spending in it yet. */
export function waitingSlices(data: FinanceData, max = 6): Slice[] {
  const open = data.categories.filter((category) => !category.archived).map(({ id, name }) => ({ id, name }));
  const shown = (open.length ? open : USUAL_CATEGORIES.map(([name]) => ({ id: name, name }))).slice(0, max);
  return shown.map((slice) => ({ ...slice, cents: 0, share: 1 / shown.length, icon: categoryIcon(slice.name), used: undefined }));
}

/** Where this month's spending went, biggest first. */
export function spendingSlices(data: FinanceData, month: string, max = 7): Slice[] {
  const all = [
    ...data.categories.map((category) => ({ id: category.id, name: category.name, cents: spentIn(data, month, category.id), budget: category.budget })),
    { id: "", name: "No category", cents: spentIn(data, month, null), budget: 0 },
  ].filter((slice) => slice.cents > 0).sort((a, b) => b.cents - a.cents);
  const top = all.length > max ? all.slice(0, max - 1) : all;
  const rest = all.slice(top.length).reduce((total, slice) => total + slice.cents, 0);
  const total = all.reduce((sum, slice) => sum + slice.cents, 0);
  return [...top, ...(rest ? [{ id: "rest", name: "The rest", cents: rest, budget: 0 }] : [])].map(({ budget, ...slice }) => ({
    ...slice,
    share: slice.cents / total,
    icon: categoryIcon(slice.name),
    used: budget ? Math.min(1, slice.cents / budget) : undefined,
  }));
}

export type Bubble = { x: number; y: number; size: number };

/** Circles sized by share, tucked around the biggest without touching, inside `width`. */
export function packBubbles(shares: number[], width: number): { bubbles: Bubble[]; height: number } {
  if (!shares.length) return { bubbles: [], height: 0 };
  const top = Math.sqrt(Math.max(...shares));
  const biggest = Math.max(100, Math.min(168, width * 0.42));
  const place = (scale: number) => {
    const spots: { cx: number; cy: number; r: number }[] = [];
    for (const share of shares) {
      const r = (scale * Math.max(88, biggest * (Math.sqrt(share) / top))) / 2;
      for (let step = 0; ; step += 1) {
        const angle = step * 0.4;
        const reach = spots.length ? step * 0.7 : 0;
        // Wider than tall, like the screen it sits on.
        const cx = Math.cos(angle) * reach * 1.7;
        const cy = Math.sin(angle) * reach;
        if (spots.every((spot) => Math.hypot(spot.cx - cx, spot.cy - cy) >= spot.r + r + 5)) {
          spots.push({ cx, cy, r });
          break;
        }
      }
    }
    return spots;
  };
  const edges = (spots: ReturnType<typeof place>) => ({
    left: Math.min(...spots.map((spot) => spot.cx - spot.r)),
    right: Math.max(...spots.map((spot) => spot.cx + spot.r)),
    top: Math.min(...spots.map((spot) => spot.cy - spot.r)),
    bottom: Math.max(...spots.map((spot) => spot.cy + spot.r)),
  });
  let spots = place(1);
  let box = edges(spots);
  for (let scale = 0.95; box.right - box.left > width && scale > 0.4; scale -= 0.05) {
    spots = place(scale);
    box = edges(spots);
  }
  const shift = (width - (box.right - box.left)) / 2 - box.left;
  return {
    bubbles: spots.map(({ cx, cy, r }) => ({ x: cx - r + shift, y: cy - r - box.top, size: r * 2 })),
    height: box.bottom - box.top,
  };
}
