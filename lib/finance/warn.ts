import { monthOf } from "./days";
import { isOwedKind, safeToSpend, spentIn } from "./engine";
import { formatMoney } from "./money";
import { isPrivateName } from "./trends";
import type { FinanceData, Transaction } from "./types";

/** A speed bump, not a wall: you may have bought it already, and it still has to be logged. */
export type Warning = { level: "gentle" | "firm" | "severe"; title: string; detail: string };
export const LOG_ANYWAY = "Log it anyway";
/** Both parts on one line, without "?." when the title is a question. */
export const oneLine = ({ title, detail }: { title: string; detail: string }) => `${title}${/[.?!]$/.test(title) ? "" : "."} ${detail}`;

/** Like Focus Enforcer, it gets firmer each time. The words take turns so they don't fade into the wallpaper. */
const LINES: Record<Warning["level"], string[]> = {
  gentle: ["Hold up", "Budget says no", "Wait. Look at this", "Do you want it, or is it just new?"],
  firm: ["Again?", "This is the moment. Don't negotiate", "We talked about this", "Will you care about it on Friday?"],
  severe: ["Stop negotiating with yourself", "The budget is waving a white flag", "Okay, who's in charge here?", "Put. It. Down."],
};
const TIMES = ["", "", "Second", "Third", "Fourth", "Fifth"];
const byTime = (a: Transaction, b: Transaction) => a.date.localeCompare(b.date) || a.postedAt.localeCompare(b.postedAt);

/** What to say before logging something the budget can't take. Null when it fits, or when an edit doesn't make it worse. */
export function overBudget(data: FinanceData, tx: Transaction, today: string): Warning | null {
  const spends = tx.type === "expense" && tx.cents < 0;
  const paysDebt = tx.type === "transfer" && data.accounts.some((account) => account.id === tx.toAccountId && isOwedKind(account.kind));
  const month = monthOf(tx.date);
  if ((!spends && !paysDebt) || month < monthOf(today)) return null;
  const others = data.transactions.filter((item) => item.id !== tx.id);
  const after = { ...data, transactions: [...others, tx] };

  const before = safeToSpend(data, today);
  const then = safeToSpend(after, today);
  const short = then.accounts.length && then.safe < 0 && then.safe < before.safe ? -then.safe : 0;
  const pick = (level: Warning["level"]) => LINES[level][others.length % LINES[level].length];

  const category = spends ? data.categories.find((item) => item.id === tx.categoryId && !item.archived) : undefined;
  const spent = category ? spentIn(after, month, category.id) : 0;
  if (category && category.budget > 0 && spent > category.budget && spent > spentIn(data, month, category.id)) {
    let run = 0;
    const times = 1 + others
      .filter((item) => item.type === "expense" && item.categoryId === category.id && monthOf(item.date) === month)
      .sort(byTime)
      .filter((item) => (run -= item.cents) > category.budget && item.cents < 0).length;
    // Nobody gets teased over medicine or groceries.
    const kind = category.essential || isPrivateName(category.name);
    const level = kind || times === 1 ? "gentle" : times === 2 ? "firm" : "severe";
    return {
      level,
      title: kind ? "Heads up, over budget" : pick(level),
      detail: [
        `That puts ${category.name} ${formatMoney(spent - category.budget)} over its ${formatMoney(category.budget, true)} budget.`,
        times > 1 && !kind ? `${TIMES[times] || `${times}th`} time this month.` : "",
        short ? `It also cuts into money for ${purpose(then)}.` : "",
      ].filter(Boolean).join(" "),
    };
  }
  if (!short) return null;
  return before.safe < 0
    ? { level: "firm", title: "You're already short", detail: `This makes it ${formatMoney(short)} short of what you need for ${purpose(then)}.` }
    : { level: "gentle", title: "You can, but that money has a job", detail: `It takes ${formatMoney(short)} out of money for ${purpose(then)}.` };
}

/** What the money was for: the next bill if there is one. */
function purpose({ lines, hasPayday }: ReturnType<typeof safeToSpend>): string {
  const bill = lines.find((line) => line.key === "bills")?.items[0];
  if (bill) return bill.label;
  const line = lines[0];
  if (line) return { pending: "pending payments", bills: "bills", cards: "your card bill", essentials: "essentials", reserves: "what you set aside" }[line.key];
  return hasPayday ? "getting to payday" : "the month";
}
