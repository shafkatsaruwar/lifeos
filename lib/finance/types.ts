/**
 * Finance data, stored at users/{uid}/finance as one record per item.
 * All money is whole cents. All days are local "YYYY-MM-DD" keys.
 */

import type { Pay } from "./paycheck";

export type AccountKind = "checking" | "cash" | "savings" | "business" | "asset" | "credit" | "debt";

export type Account = {
  id: string;
  name: string;
  kind: AccountKind;
  /** What the account held when the balance was last typed in. Money owed is negative. */
  balance: number;
  balanceDate: string;
  /** Exact time of that update, to order things that happened the same day. */
  balanceAt: string;
  /** Credit cards: old debt being paid down over time. Only charges above it are set aside. */
  carried?: number;
  /** Yearly interest on money owed, as a percent. Only used to estimate. */
  rate?: number;
  /** Counts toward emergency savings. */
  emergency?: boolean;
  archived?: boolean;
};

export type TransactionType = "income" | "expense" | "transfer";

export type Transaction = {
  id: string;
  type: TransactionType;
  /**
   * Income and expense: signed, so a refund is a positive expense.
   * Transfer: always positive, moving from accountId to toAccountId. One side may be missing.
   */
  cents: number;
  accountId?: string;
  toAccountId?: string;
  date: string;
  description: string;
  categoryId?: string;
  status: "posted" | "pending";
  /** When it was entered as posted. */
  postedAt: string;
  source: "manual" | "csv";
};

export type Repeat = "once" | "weekly" | "biweekly" | "monthly" | "yearly";

export type Bill = {
  id: string;
  name: string;
  cents: number;
  due: string;
  repeat: Repeat;
  /** Account it's usually paid from. */
  accountId?: string;
  /** Set for a debt or card payment: the account it pays down. */
  toAccountId?: string;
  categoryId?: string;
  /** Due day → transaction id, or "recorded" when the payment was already in the list. */
  paid?: Record<string, string>;
  /** A payoff plan: what was owed when it was set, the most ever owed on it, and when. It stops by itself at zero. */
  plan?: { owed: number; total: number; at: string; day: string };
  archived?: boolean;
};

export type Category = {
  id: string;
  name: string;
  /** Essentials are held back from safe-to-spend. */
  essential: boolean;
  /** Monthly budget. */
  budget: number;
  archived?: boolean;
};

/** Money inside checking or cash that is spoken for. */
export type Reserve = { id: string; name: string; cents: number; emergency?: boolean };

/** Salted hash of the PIN. */
export type FinanceLock = { salt: string; hash: string };

export type FinanceSettings = {
  lock?: FinanceLock;
  payday?: { date: string; repeat: Exclude<Repeat, "once" | "yearly"> };
  /** For working out the next paycheck. See paycheck.ts */
  pay?: Pay;
  /** Old Treasury categories were brought in, or the offer was turned down. */
  treasuryHandled?: boolean;
  /** Show spending as a list. Bubbles otherwise. */
  spendingList?: boolean;
};

export type FinanceData = {
  accounts: Account[];
  transactions: Transaction[];
  bills: Bill[];
  categories: Category[];
  reserves: Reserve[];
  settings: FinanceSettings;
};

export type FinanceKind = Exclude<keyof FinanceData, "settings">;

/** Path under users/{uid}/finance → new value, or null to delete. Written in one go. */
export type FinancePatch = Record<string, unknown>;
