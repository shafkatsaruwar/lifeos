import { addDays, daysBetween, daysInMonth, monthOf, nextAfter, nextMonthStart, occurrences } from "./days";
import type { Account, AccountKind, Bill, Category, FinanceData, Transaction } from "./types";

/** Money you can spend today. Savings and business money are yours, but not for groceries. */
const SPENDABLE: AccountKind[] = ["checking", "cash"];
export const isOwedKind = (kind: AccountKind) => kind === "credit" || kind === "debt";
const isSpendable = (account?: Account) => Boolean(account && !account.archived && SPENDABLE.includes(account.kind));
const sum = <T>(items: T[], value: (item: T) => number) => items.reduce((total, item) => total + value(item), 0);

/** Posted, and its day has come. */
const isSettled = (tx: Transaction, today: string) => tx.status === "posted" && tx.date <= today;

/** What a transaction does to one account's balance. A transfer is one record, so it can't be counted twice. */
export function effectOn(tx: Transaction, accountId: string): number {
  if (tx.type !== "transfer") return tx.accountId === accountId ? tx.cents : 0;
  return (tx.toAccountId === accountId ? tx.cents : 0) - (tx.accountId === accountId ? tx.cents : 0);
}

/**
 * Whether it happened after the balance was typed in. On the same day, only things entered
 * by hand afterwards count: a bank statement's rows are already in the bank's own balance.
 */
export function isAfterBalance(tx: Transaction, account: Account): boolean {
  if (tx.date !== account.balanceDate) return tx.date > account.balanceDate;
  return tx.source === "manual" && tx.postedAt > account.balanceAt;
}

function settledSince(data: FinanceData, account: Account, today: string) {
  return data.transactions.filter(
    (tx) => (tx.accountId === account.id || tx.toAccountId === account.id) && isSettled(tx, today) && isAfterBalance(tx, account),
  );
}

export function balanceOf(data: FinanceData, account: Account, today: string): number {
  return account.balance + sum(settledSince(data, account, today), (tx) => effectOn(tx, account.id));
}

/** Old card debt still being paid down. It only ever goes down, never up with new charges. */
export function carriedDebt(data: FinanceData, card: Account, today: string): number {
  let owed = -card.balance;
  let carried = Math.max(0, Math.min(card.carried ?? owed, owed));
  const since = settledSince(data, card, today).sort((a, b) => a.date.localeCompare(b.date) || a.postedAt.localeCompare(b.postedAt));
  for (const tx of since) {
    owed -= effectOn(tx, card.id);
    carried = Math.max(0, Math.min(carried, owed));
  }
  return carried;
}

export type BillDue = { bill: Bill; date: string; overdue: boolean };

export function isPaid(data: FinanceData, bill: Bill, date: string): boolean {
  const paid = bill.paid?.[date];
  // Deleting the payment makes the bill unpaid again.
  return paid === "recorded" || Boolean(paid && data.transactions.some((tx) => tx.id === paid));
}

/**
 * What's left of a payoff plan's payments. Anything paid toward the debt covers them in order, however it
 * was logged, and so does typing in a lower balance. The last one is only what's left.
 */
function planDue(data: FinanceData, bill: Bill, before: string, today: string): BillDue[] {
  const plan = bill.plan!;
  const account = data.accounts.find((item) => item.id === bill.toAccountId && !item.archived);
  if (!account) return [];
  const sent = data.transactions.filter((tx) => tx.type === "transfer" && tx.toAccountId === account.id && (tx.date > plan.day || (tx.date === plan.day && tx.source === "manual" && tx.postedAt > plan.at)) && (tx.status === "pending" || tx.date <= today));
  const waiting = sum(sent.filter((tx) => tx.status === "pending"), (tx) => tx.cents);
  let left = Math.max(0, -balanceOf(data, account, today) - waiting);
  let covered = Math.max(sum(sent, (tx) => tx.cents), plan.owed - left);
  const due: BillDue[] = [];
  for (const date of occurrences(bill.due, bill.repeat, before)) {
    const cents = Math.min(left, Math.max(0, bill.cents - covered));
    covered = Math.max(0, covered - bill.cents);
    if (cents > 0) due.push({ bill: { ...bill, cents }, date, overdue: date < today });
    left -= cents;
    if (left <= 0) break;
  }
  return due;
}

/** Unpaid bills due before a day, overdue ones included, soonest first. */
export function billsDue(data: FinanceData, before: string, today: string): BillDue[] {
  return data.bills
    .filter((bill) => !bill.archived)
    .flatMap((bill) =>
      bill.plan ? planDue(data, bill, before, today) : occurrences(bill.due, bill.repeat, before)
        .filter((date) => !isPaid(data, bill, date))
        .map((date) => ({ bill, date, overdue: date < today })),
    )
    .sort((a, b) => a.date.localeCompare(b.date));
}

export function nextPayday(data: FinanceData, today: string): string | undefined {
  const payday = data.settings.payday;
  return payday && nextAfter(payday.date, payday.repeat, today);
}

/** Money spent in a month, pending included and refunds taken off. Moves between accounts don't count. */
export function spentIn(data: FinanceData, month: string, categoryId?: string | null): number {
  // From zero, so nothing spent isn't "-0".
  return 0 - sum(
    data.transactions.filter(
      (tx) => tx.type === "expense" && monthOf(tx.date) === month && (categoryId === undefined || (tx.categoryId ?? null) === categoryId),
    ),
    (tx) => tx.cents,
  );
}

/**
 * Essentials you'll still need from today until `until`: a normal day's share of the budget for each day,
 * and never more than what's left of it this month.
 */
function essentialNeed(data: FinanceData, category: Category, today: string, until: string): number {
  let need = 0;
  for (let from = today; from < until; from = nextMonthStart(from)) {
    const month = monthOf(from);
    const monthEnd = nextMonthStart(from);
    const first = from === today;
    // Unpaid bills in this category are held back on their own line.
    const billed = sum(
      billsDue(data, monthEnd, today).filter(({ bill, date }) => bill.categoryId === category.id && monthOf(date) === month),
      ({ bill }) => bill.cents,
    );
    const left = Math.max(0, category.budget - Math.max(0, spentIn(data, month, category.id)) - billed);
    const days = first ? daysBetween(today, monthEnd) : daysInMonth(month);
    const share = Math.min(left, (category.budget * days) / daysInMonth(month));
    need += Math.round((share * daysBetween(from, until < monthEnd ? until : monthEnd)) / days);
  }
  return need;
}

export type SafeLine = { key: "pending" | "bills" | "cards" | "essentials" | "reserves"; label: string; cents: number; items: { label: string; cents: number; date?: string }[] };
export type SafeToSpend = {
  available: number;
  accounts: { label: string; cents: number }[];
  lines: SafeLine[];
  committed: number;
  /** Can go below zero: that's how much you're short. */
  safe: number;
  until: string;
  hasPayday: boolean;
};

/** Without a payday, plan for this many days. */
const DEFAULT_DAYS = 30;

/** Only money that's already here, minus everything it has to cover before the next payday. Each dollar comes off once. */
export function safeToSpend(data: FinanceData, today: string): SafeToSpend {
  const payday = nextPayday(data, today);
  const until = payday && payday > today ? payday : addDays(today, DEFAULT_DAYS);
  const byId = new Map(data.accounts.map((account) => [account.id, account]));
  const accounts = data.accounts.filter(isSpendable).map((account) => ({ label: account.name, cents: balanceOf(data, account, today) }));
  const available = sum(accounts, (item) => item.cents);

  const waiting = data.transactions.filter((tx) => !isSettled(tx, today) && tx.date < until);
  const pending = waiting
    .map((tx) => ({ label: tx.description, date: tx.date, cents: -sum(data.accounts.filter(isSpendable), (account) => effectOn(tx, account.id)) }))
    // Money that hasn't arrived isn't here yet.
    .filter((item) => item.cents > 0);

  const due = billsDue(data, until, today);
  const bills = due.map(({ bill, date }) => ({ label: bill.name, cents: bill.cents, date }));

  const cards = data.accounts
    .filter((account) => account.kind === "credit" && !account.archived)
    .map((card) => {
      const pendingCharges = -sum(waiting.filter((tx) => tx.type === "expense" && tx.accountId === card.id), (tx) => tx.cents);
      const charges = -balanceOf(data, card, today) - carriedDebt(data, card, today) + pendingCharges;
      // A payment that's already held back as a bill or pending covers these charges too.
      const covered =
        sum(due.filter(({ bill }) => bill.toAccountId === card.id), ({ bill }) => bill.cents) +
        sum(waiting.filter((tx) => tx.type === "transfer" && tx.toAccountId === card.id && isSpendable(byId.get(tx.accountId ?? ""))), (tx) => tx.cents);
      return { label: card.name, cents: charges - covered };
    })
    .filter((item) => item.cents > 0);

  const essentials = data.categories
    .filter((category) => category.essential && !category.archived)
    .map((category) => ({ label: category.name, cents: essentialNeed(data, category, today, until) }))
    .filter((item) => item.cents > 0);
  const reserves = data.reserves.filter((reserve) => reserve.cents > 0).map((reserve) => ({ label: reserve.name, cents: reserve.cents }));

  const line = (key: SafeLine["key"], label: string, items: SafeLine["items"]) => ({ key, label, items, cents: sum(items, (item) => item.cents) });
  const lines = [
    line("pending", "Pending payments", pending),
    line("bills", "Bills and debt payments", bills),
    line("cards", "New card charges to pay off", cards),
    line("essentials", "Everyday essentials", essentials),
    line("reserves", "Money you set aside", reserves),
  ].filter((item) => item.cents > 0);
  const committed = sum(lines, (item) => item.cents);
  return { available, accounts, lines, committed, safe: available - committed, until, hasPayday: Boolean(payday) };
}

export type Health = "setup" | "short" | "tight" | "covered";

export type Overview = {
  safe: SafeToSpend;
  health: Health;
  savings: number;
  emergency: number;
  other: number;
  debt: number;
  income: number;
  spent: number;
  upcoming: BillDue[];
  budget: { limit: number; spent: number };
};

export function overview(data: FinanceData, today: string): Overview {
  const month = monthOf(today);
  const safe = safeToSpend(data, today);
  const open = data.accounts.filter((account) => !account.archived).map((account) => ({ account, cents: balanceOf(data, account, today) }));
  const total = (test: (account: Account) => boolean) => sum(open.filter(({ account }) => test(account)), ({ cents }) => cents);
  const budgeted = data.categories.filter((category) => !category.archived && category.budget > 0);
  return {
    safe,
    health: !safe.accounts.length ? "setup" : safe.safe < 0 ? "short" : safe.safe * 10 < safe.available ? "tight" : "covered",
    savings: total((account) => account.kind === "savings"),
    emergency: total((account) => Boolean(account.emergency)) + sum(data.reserves.filter((reserve) => reserve.emergency), (reserve) => reserve.cents),
    other: total((account) => account.kind === "business" || account.kind === "asset"),
    debt: sum(open.filter(({ account }) => isOwedKind(account.kind)), ({ cents }) => Math.max(0, -cents)),
    // Only money that has arrived.
    income: sum(data.transactions.filter((tx) => tx.type === "income" && monthOf(tx.date) === month && isSettled(tx, today)), (tx) => tx.cents),
    spent: spentIn(data, month),
    upcoming: billsDue(data, addDays(today, DEFAULT_DAYS + 1), today),
    budget: { limit: sum(budgeted, (category) => category.budget), spent: sum(budgeted, (category) => Math.max(0, spentIn(data, month, category.id))) },
  };
}

export const HEALTH_TEXT: Record<Health, { label: string; text: string }> = {
  setup: { label: "Getting started", text: "Add a checking or cash account to see what's safe to spend." },
  covered: { label: "Covered", text: "Your bills and essentials are covered until payday." },
  tight: { label: "Tight", text: "Everything is covered, with little left over. Hold off on extras if you can." },
  short: { label: "Short", text: "What you have doesn't cover everything due before payday yet. Start with the bills listed first." },
};

