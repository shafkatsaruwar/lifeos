import { addDays, monthOf } from "./days";
import { isOwedKind, spentIn } from "./engine";
import { categoryIcon, type FinanceIcon } from "./look";
import { formatMoney, parseMoney } from "./money";
import { newId, shownBalance } from "./records";
import type { Account, FinanceData, Transaction } from "./types";

/** Logging money by tapping: an amount, who or what, and one button that says what will happen. */
export type TapKind = "spent" | "paid" | "moved" | "got";
export type Tap = { kind: TapKind; amount: string; accountId?: string; toId?: string; categoryId?: string; day: string };
export type TapChoice = { id: string; label: string; note?: string; icon?: FinanceIcon };

export const TAP_KINDS: { kind: TapKind; label: string }[] = [
  { kind: "spent", label: "Spent" }, { kind: "paid", label: "Paid back" }, { kind: "moved", label: "Moved" }, { kind: "got", label: "Got paid" },
];

/** One press of the number pad. */
export function pressKey(amount: string, key: string): string {
  if (key === "back") return amount.slice(0, -1);
  if (key === ".") return amount.includes(".") ? amount : `${amount || "0"}.`;
  const next = amount === "0" ? key : amount + key;
  return /^\d{0,6}(\.\d{0,2})?$/.test(next) ? next : amount;
}

/** "1234.5" → "$1,234.5", so it reads right while it's being typed. */
export function typedMoney(amount: string): string {
  const [whole, rest] = (amount || "0").split(".");
  return `$${whole.replace(/\B(?=(\d{3})+$)/g, ",") || "0"}${rest === undefined ? "" : `.${rest}`}`;
}

export function readTap(data: FinanceData, tap: Tap, today: string) {
  const { kind, day } = tap;
  const cents = Math.max(0, parseMoney(tap.amount) ?? 0);
  const open = data.accounts.filter((account) => !account.archived);
  const owed = (account: Account) => shownBalance(data, account, today);
  const mine = open.filter((account) => !isOwedKind(account.kind) && account.kind !== "asset");
  const sources = kind === "spent" ? open.filter((account) => account.kind !== "debt" && account.kind !== "asset") : mine;
  const from = sources.find((account) => account.id === tap.accountId) ?? sources.find((account) => account.kind === "checking" || account.kind === "cash") ?? sources[0];

  const targets = kind === "paid" ? open.filter((account) => isOwedKind(account.kind) && owed(account).owed && owed(account).cents > 0) : kind === "moved" ? mine.filter((account) => account.id !== from?.id) : [];
  const to = targets.find((account) => account.id === tap.toId) ?? (targets.length === 1 ? targets[0] : undefined);
  const category = kind === "spent" ? data.categories.find((item) => item.id === tap.categoryId && !item.archived) : undefined;
  const choices: TapChoice[] =
    kind === "spent"
      ? data.categories.filter((item) => !item.archived).map((item) => ({ id: item.id, label: item.name, icon: categoryIcon(item.name) }))
      : targets.map((account) => ({ id: account.id, label: account.name, note: kind === "paid" ? `${formatMoney(owed(account).cents, true)} left` : formatMoney(owed(account).cents, true) }));

  const owes = kind === "paid" && to ? owed(to).cents : 0;
  const money = formatMoney(cents, true);
  const needsWho = (kind === "paid" || kind === "moved") && !to;
  const button = !from
    ? "Add an account first"
    : needsWho
      ? targets.length ? (kind === "paid" ? "Pick who you paid" : "Pick where it went") : kind === "paid" ? "Add who you owe first" : "Add another account first"
      : !cents
        ? "Enter an amount"
        : { spent: `Spent ${money}${category ? ` on ${category.name}` : ""}`, paid: `Paid ${to?.name} ${money}`, moved: `Moved ${money} to ${to?.name}`, got: `Got ${money}` }[kind];
  const left = category?.budget && cents && monthOf(day) === monthOf(today) ? category.budget - spentIn(data, monthOf(day), category.id) - cents : null;
  const after = left !== null ? `${left < 0 ? `${formatMoney(-left)} over` : `Leaves ${formatMoney(left)} of`} your ${category!.name} budget` : !owes || !cents ? "" : cents === owes ? "That pays it all off" : cents < owes ? `Leaves ${formatMoney(owes - cents)}` : `${formatMoney(cents - owes)} more than you owe`;

  const base = { date: day, accountId: from?.id, status: "posted" as const, source: "manual" as const };
  const draft: Omit<Transaction, "id" | "postedAt"> | null =
    !from || needsWho || !cents
      ? null
      : kind === "spent"
        ? { ...base, type: "expense", cents: -cents, categoryId: category?.id, description: category?.name ?? "Spending" }
        : kind === "got"
          ? { ...base, type: "income", cents, description: "Money in" }
          : { ...base, type: "transfer", cents, toAccountId: to!.id, description: kind === "paid" ? `Payment to ${to!.name}` : `${from.name} to ${to!.name}` };
  return {
    cents, sources, from, to, category, choices, owes, after, button,
    /** The finished entry. Null until there's enough to save. */
    make: draft && ((): Transaction => ({ ...draft, id: newId(), postedAt: new Date().toISOString() })),
  };
}

export const tapDays = (today: string) => [{ day: today, label: "Today" }, { day: addDays(today, -1), label: "Yesterday" }];
