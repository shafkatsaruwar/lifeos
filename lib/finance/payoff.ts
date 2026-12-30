import { addDays, addMonths, daysBetween, monthOf, nextMonthStart, occurrences } from "./days";
import { balanceOf, billsDue } from "./engine";
import { formatMoney } from "./money";
import { newId, putRecord } from "./records";
import type { Account, Bill, FinanceData, FinancePatch, Repeat } from "./types";

/** Paying off something you owe, a little at a time. A plan is a bill that knows when to stop. */
export type PlanRepeat = Exclude<Repeat, "once" | "yearly">;
export type Payoff = { finish: string; count: number; last: number; interest: number };

/** Longer than this isn't a plan. */
const MOST = 1200;
const FAR = "9999-12-31";

/** Plays the payments forward. Null when they never catch up with the interest. */
export function payoff(owed: number, cents: number, days: string[], today: string, rate = 0): Payoff | null {
  if (owed <= 0 || cents <= 0) return null;
  let left = owed;
  let interest = 0;
  let from = today;
  for (const [index, day] of days.entries()) {
    const grown = Math.round((left * (rate / 100) * Math.max(0, daysBetween(from, day))) / 365);
    // Behind the interest, and it only gets worse from here.
    if (rate && index && grown >= cents) return null;
    left += grown;
    interest += grown;
    from = day;
    if (left <= cents) return { finish: day, count: index + 1, last: left, interest };
    left -= cents;
  }
  return null;
}

/** The smallest whole-dollar payment that's done by a day. Null when no payment falls before it. */
export function paymentFor(owed: number, days: string[], today: string, rate = 0): number | null {
  if (!days.length || owed <= 0) return null;
  let [low, high] = [1, Math.ceil((owed * (1 + (rate / 100) * 60)) / 100)];
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (payoff(owed, middle * 100, days, today, rate)) high = middle;
    else low = middle + 1;
  }
  return low * 100;
}

export const owedOn = (data: FinanceData, account: Account, today: string) => Math.max(0, -balanceOf(data, account, today));
export const planFor = (data: FinanceData, accountId: string) => data.bills.find((bill) => bill.plan && !bill.archived && bill.toAccountId === accountId);

/** What a plan is being set up with. Everything has a sensible start, so there's one question left: how much, or by when. */
export type PlanDraft = { by: "amount" | "date"; amount: number; month: string; repeat: PlanRepeat; first: string; rate: number };
const HOW_OFTEN: Record<PlanRepeat, string> = { weekly: "a week", biweekly: "every 2 weeks", monthly: "a month" };

/** The next few days a first payment could land on. Your paydays, when it's as often as you're paid. */
export function firstDays(data: FinanceData, repeat: PlanRepeat, today: string): string[] {
  const payday = data.settings.payday;
  if (payday) return occurrences(payday.date, payday.repeat, addMonths(today, 6)).filter((day) => day >= today).slice(0, 4);
  return Array.from({ length: 4 }, (_, index) => (repeat === "monthly" ? addMonths(today, index + 1) : addDays(today, (index + 1) * 7)));
}

export function startPlan(data: FinanceData, account: Account, today: string): PlanDraft {
  const plan = planFor(data, account.id);
  const repeat = (plan?.repeat ?? data.settings.payday?.repeat ?? "monthly") as PlanRepeat;
  const first = plan ? (billsDue(data, addMonths(today, 13), today).find((due) => due.bill.id === plan.id)?.date ?? "") : "";
  return { by: "amount", amount: plan?.cents ?? 0, month: monthOf(addMonths(today, 6)), repeat, first: first >= today ? first : firstDays(data, repeat, today)[0], rate: account.rate ?? 0 };
}

export function readPlan(data: FinanceData, account: Account, draft: PlanDraft, today: string) {
  const owed = owedOn(data, account, today);
  const days = (before: string) => occurrences(draft.first, draft.repeat, before).slice(0, MOST);
  const cents = draft.by === "amount" ? draft.amount : paymentFor(owed, days(nextMonthStart(`${draft.month}-01`)), today, draft.rate) ?? 0;
  const result = cents ? payoff(owed, cents, days(FAR), today, draft.rate) : null;
  const pay = usualPay(data, today);
  const share = pay && data.settings.payday?.repeat === draft.repeat ? cents / pay : 0;
  const stuck = !cents ? (draft.by === "date" ? "No payment lands before then. Pick a later month." : "") : result ? "" : draft.rate ? "That doesn't even cover the interest. Go higher." : "That would take forever. Go higher.";
  return {
    owed, cents, result, stuck,
    often: HOW_OFTEN[draft.repeat],
    /** A straight answer on whether it'll last. */
    honest: share > 1 ? "That's more than you usually get paid." : share > 0.5 ? "That's over half your usual pay. Go smaller so it sticks." : share > 0 ? `About ${Math.max(1, Math.round(share * 100))}% of your usual pay.` : "",
    /** Bills already paying this down. The plan takes over. */
    replaces: data.bills.filter((bill) => !bill.archived && !bill.plan && bill.toAccountId === account.id),
  };
}

/** The middle one of your last few paychecks. */
function usualPay(data: FinanceData, today: string): number {
  const recent = data.transactions.filter((tx) => tx.type === "income" && tx.status === "posted" && tx.date <= today && tx.date >= addDays(today, -70)).slice(0, 5).map((tx) => tx.cents).sort((a, b) => a - b);
  return recent.length < 2 ? 0 : recent[Math.floor(recent.length / 2)];
}

export function savePlan(data: FinanceData, account: Account, draft: PlanDraft, today: string, now: string): FinancePatch {
  const { owed, cents, replaces } = readPlan(data, account, draft, today);
  const old = planFor(data, account.id);
  const plan: Bill = {
    id: old?.id ?? newId(),
    name: `${account.name} payoff`,
    cents,
    due: draft.first,
    repeat: draft.repeat,
    accountId: old?.accountId,
    toAccountId: account.id,
    // Changing a plan counts from today, but remembers how far you've come.
    plan: { owed, total: Math.max(owed, old?.plan?.total ?? 0), at: now, day: today },
  };
  return {
    ...putRecord("bills", plan),
    ...Object.fromEntries(replaces.map((bill) => [`bills/${bill.id}/archived`, true])),
    [`accounts/${account.id}/rate`]: draft.rate || null,
  };
}

export const stopPlan = (bill: Bill): FinancePatch => ({ [`bills/${bill.id}/archived`]: true });

/** How a plan is going, from what you owe right now. */
export function planProgress(data: FinanceData, bill: Bill, today: string) {
  const account = data.accounts.find((item) => item.id === bill.toAccountId)!;
  const owed = owedOn(data, account, today);
  const total = Math.max(bill.plan!.total, owed, 1);
  const dues = billsDue(data, addMonths(today, 13), today).filter((due) => due.bill.id === bill.id);
  const next = dues[0];
  const late = dues.filter((due) => due.overdue).reduce((sum, due) => sum + due.bill.cents, 0);
  // From the next one on. What's late gets paid along with it.
  const ahead = next ? occurrences(bill.due, bill.repeat, FAR).filter((day) => day >= (next.date > today ? next.date : today)).slice(0, MOST) : [];
  const result = next ? payoff(Math.max(1, owed - late), bill.cents, ahead, today, account.rate) : null;
  return { account, owed, total, paid: total - owed, share: Math.min(1, (total - owed) / total), next, late, finish: result?.finish, count: result?.count ?? 0, done: owed === 0 };
}

/** The line under a debt. */
export function planLine(progress: ReturnType<typeof planProgress>, day: (day: string) => string): string {
  if (progress.done) return "Paid off. You did it.";
  if (progress.late) return `${formatMoney(progress.late)} behind. Pay what you can and keep going.`;
  if (!progress.finish) return "The interest is winning. Go higher.";
  return `Done ${day(progress.finish)} · ${progress.count} ${progress.count === 1 ? "payment" : "payments"} to go`;
}

export const PLAN_REPEATS: { repeat: PlanRepeat; label: string }[] = [
  { repeat: "weekly", label: "Weekly" },
  { repeat: "biweekly", label: "Every 2 weeks" },
  { repeat: "monthly", label: "Monthly" },
];
export const PLAN_MONTHS = [
  { months: 3, label: "3 months" },
  { months: 6, label: "6 months" },
  { months: 12, label: "1 year" },
  { months: 24, label: "2 years" },
];
/** Interest as typed: up to 99.99. */
export const isRate = (typed: string) => /^\d{0,2}(\.\d{0,2})?$/.test(typed);
export const monthsOut = (today: string, months: number) => monthOf(addMonths(`${monthOf(today)}-01`, months));
export const monthName = (month: string) => new Date(`${month}-15T12:00:00`).toLocaleDateString("en-US", { month: "long", year: "numeric" });
const dayName = (day: string) => new Date(`${day}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

/** What the plan sheet says while you're deciding. */
export function planWords(account: Account, draft: PlanDraft, read: ReturnType<typeof readPlan>) {
  const { result, cents, owed, often, replaces } = read;
  const each = `${formatMoney(cents, true)} ${often}`;
  const payments = result ? `${result.count} ${result.count === 1 ? "payment" : "payments"}` : "";
  const main = result
    ? draft.by === "amount" ? `Done ${dayName(result.finish)}` : each
    : read.stuck || `You owe ${formatMoney(owed, true)}. How much ${often}?`;
  const last = result && result.count > 1 && result.last < cents ? `, last one ${formatMoney(result.last, true)}` : "";
  return {
    main,
    more: [result && `${payments}${last}.`, result?.interest && `About ${formatMoney(Math.max(100, Math.round(result.interest / 100) * 100), true)} of it is interest.`, result && read.honest].filter(Boolean).join(" "),
    doneTitle: result ? `${account.name}, gone by ${dayName(result.finish)}` : "",
    doneText: [`${formatMoney(Math.min(cents, result?.count === 1 ? result.last : cents), true)} is due ${dayName(draft.first)}. It'll show in Coming up, and it's held back from safe to spend before it's due.`, replaces.length && `Your old “${replaces[0].name}” bill is off, so you don't pay twice.`].filter(Boolean).join(" "),
  };
}
