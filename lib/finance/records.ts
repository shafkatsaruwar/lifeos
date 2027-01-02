import { isDay } from "./days";
import { balanceOf, carriedDebt, isOwedKind } from "./engine";
import { readPay } from "./paycheck";
import type { Account, Bill, FinanceData, FinanceKind, FinancePatch, Repeat, Transaction } from "./types";

export const emptyFinance = (): FinanceData => ({ accounts: [], transactions: [], bills: [], categories: [], reserves: [], settings: {} });
export const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

const KINDS = ["checking", "cash", "savings", "business", "asset", "credit", "debt"];
const REPEATS: Repeat[] = ["once", "weekly", "biweekly", "monthly", "yearly"];
const isCents = (value: unknown): value is number => Number.isInteger(value);
type Raw = Record<string, any>;

/** Skips anything unreadable. It stays in the cloud, because records are saved one by one. */
export function normalizeFinance(raw: unknown): FinanceData {
  const root = (raw && typeof raw === "object" ? raw : {}) as Raw;
  const list = <T>(kind: FinanceKind, valid: (item: Raw) => boolean) =>
    Object.entries((root[kind] ?? {}) as Raw)
      .filter(([, item]) => item && typeof item === "object" && valid(item))
      .map(([id, item]) => ({ ...item, id }) as T);
  const payday = root.settings?.payday;
  const pay = readPay(root.settings?.pay);
  const lock = root.settings?.lock;
  return {
    accounts: list<Account>("accounts", (item) => Boolean(item.name) && KINDS.includes(item.kind) && isCents(item.balance) && isDay(item.balanceDate) && typeof item.balanceAt === "string"),
    transactions: list<Transaction>("transactions", (item) =>
      ["income", "expense", "transfer"].includes(item.type) && isCents(item.cents) && isDay(item.date) &&
      typeof item.description === "string" && ["posted", "pending"].includes(item.status) && typeof item.postedAt === "string",
    ).sort((a, b) => b.date.localeCompare(a.date) || b.postedAt.localeCompare(a.postedAt)),
    bills: list<Bill>("bills", (item) => Boolean(item.name) && isCents(item.cents) && isDay(item.due) && REPEATS.includes(item.repeat)),
    categories: list("categories", (item) => Boolean(item.name) && isCents(item.budget)),
    reserves: list("reserves", (item) => Boolean(item.name) && isCents(item.cents)),
    settings: {
      ...(isDay(payday?.date) && ["weekly", "biweekly", "monthly"].includes(payday.repeat) ? { payday } : {}),
      ...(pay ? { pay } : {}),
      ...(typeof lock?.salt === "string" && lock.hash && typeof lock.hash === "string" ? { lock: { salt: lock.salt, hash: lock.hash } } : {}),
      ...(root.settings?.treasuryHandled ? { treasuryHandled: true } : {}),
      ...(root.settings?.spendingList === true ? { spendingList: true } : {}),
    },
  };
}

/** Firebase refuses undefined. */
const clean = <T extends object>(value: T) => Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined));

export const putRecord = <T extends { id: string }>(kind: FinanceKind, record: T): FinancePatch => ({ [`${kind}/${record.id}`]: clean(record) });
export const dropRecord = (kind: FinanceKind, id: string): FinancePatch => ({ [`${kind}/${id}`]: null });

/** Runs the same change on what's on screen, so it doesn't wait for the cloud. */
export function applyPatch(raw: unknown, patch: FinancePatch): Raw {
  const root = JSON.parse(JSON.stringify(raw ?? {})) as Raw;
  for (const [path, value] of Object.entries(patch)) {
    const keys = path.split("/");
    const last = keys.pop()!;
    let node = root;
    for (const key of keys) node = node[key] ??= {};
    if (value === null) delete node[last];
    else node[last] = value;
  }
  return root;
}

/** A new balance starts a fresh count from now. Card debt already being paid down stays separate from new charges. */
export function setBalance(data: FinanceData, account: Account, balance: number, today: string, now: string): Account {
  return {
    ...account,
    balance,
    balanceDate: today,
    balanceAt: now,
    carried: account.kind === "credit" ? Math.max(0, Math.min(carriedDebt(data, account, today), -balance)) : undefined,
  };
}

/** Used by anything? Then it's hidden instead of deleted, so history still adds up. */
export function removeAccount(data: FinanceData, account: Account): FinancePatch {
  const used =
    data.transactions.some((tx) => tx.accountId === account.id || tx.toAccountId === account.id) ||
    data.bills.some((bill) => bill.accountId === account.id || bill.toAccountId === account.id);
  return used ? { [`accounts/${account.id}/archived`]: true } : dropRecord("accounts", account.id);
}

/** Records the payment and marks that due date paid, together. */
export function payBill(bill: Bill, due: string, payment: { accountId?: string; cents: number; date: string }, now: string): FinancePatch {
  const id = newId();
  const tx: Transaction = {
    id,
    type: bill.toAccountId ? "transfer" : "expense",
    cents: bill.toAccountId ? payment.cents : -payment.cents,
    accountId: payment.accountId,
    toAccountId: bill.toAccountId,
    categoryId: bill.toAccountId ? undefined : bill.categoryId,
    date: payment.date,
    description: bill.name,
    status: "posted",
    postedAt: now,
    source: "manual",
  };
  return { ...putRecord("transactions", tx), [`bills/${bill.id}/paid/${due}`]: id };
}

/** The payment is already in the list, from a statement or by hand. */
export const markBillRecorded = (bill: Bill, due: string): FinancePatch => ({ [`bills/${bill.id}/paid/${due}`]: "recorded" });

/** Spending categories from the old Treasury budget, as monthly budgets. */
export function treasuryCategories(raw: unknown): { name: string; budget: number }[] {
  const settings = (raw as Raw)?.settings;
  const categories = settings?.data?.categories ?? settings?.categories;
  return Object.values((categories ?? {}) as Raw)
    .filter((item: Raw) => item?.kind === "expense" && item.name)
    .map((item: Raw) => ({ name: String(item.name), budget: Math.max(0, Math.round((Number(item.target) || 0) * 100)) }));
}

export const shownBalance = (data: FinanceData, account: Account, today: string) => {
  const cents = balanceOf(data, account, today);
  return isOwedKind(account.kind) ? { cents: Math.abs(cents), owed: cents < 0 } : { cents, owed: false };
};
