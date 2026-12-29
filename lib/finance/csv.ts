import { addDays, daysBetween, isDay } from "./days";
import { billsDue, isOwedKind } from "./engine";
import { parseMoney } from "./money";
import { newId, putRecord } from "./records";
import type { Account, FinanceData, FinancePatch, Transaction, TransactionType } from "./types";

export const MAX_ROWS = 2000;

export type StatementRow = { date: string; description: string; cents: number };
export type Statement = { ok: true; rows: StatementRow[]; skipped: number } | { ok: false; error: string };

/** Splits CSV text into cells, minding quotes, commas and line breaks inside them. */
function cells(text: string): string[][] {
  const first = text.slice(0, text.search(/\r?\n|$/));
  const separator = [",", ";", "\t"].reduce((best, mark) => (first.split(mark).length > first.split(best).length ? mark : best), ",");
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') cell += text[(i += 1)];
      else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"') quoted = true;
    else if (char === separator) {
      row.push(cell.trim());
      cell = "";
    } else if (char === "\n") {
      rows.push([...row, cell.trim()]);
      row = [];
      cell = "";
    } else if (char !== "\r") cell += char;
  }
  rows.push([...row, cell.trim()]);
  return rows.filter((items) => items.some(Boolean));
}

/** Bank dates: 12/31/2026, 12/31/26, 12-31-2026 or 2026-12-31, with or without a time. */
function parseDate(raw: string): string | null {
  const text = raw.split(/[T ]/)[0];
  if (isDay(text)) return text;
  const match = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4}|\d{2})$/.exec(text);
  if (!match) return null;
  const day = `${match[3].length === 2 ? `20${match[3]}` : match[3]}-${match[1].padStart(2, "0")}-${match[2].padStart(2, "0")}`;
  return isDay(day) ? day : null;
}

const find = (header: string[], ...tests: RegExp[]) => {
  for (const test of tests) {
    const index = header.findIndex((name) => test.test(name));
    if (index >= 0) return index;
  }
  return -1;
};

/** Finds the date, description and amount columns by name, or by what's in them when there's no header. */
export function parseStatement(text: string): Statement {
  const table = cells(text.replace(/^\uFEFF/, ""));
  // Some banks put a few summary lines first.
  const headerAt = table.slice(0, 15).findIndex((row) => row.some((name) => /date/i.test(name)) && row.some((name) => /amount|debit|credit|withdraw/i.test(name)) && !row.some(parseDate));
  let date: number, description: number, amount: number, debit = -1, credit = -1;
  let body = table;
  if (headerAt >= 0) {
    const header = table[headerAt];
    body = table.slice(headerAt + 1);
    date = find(header, /^(transaction|trans\.?|trans) date$/i, /^date$/i, /date/i);
    description = find(header, /^description$/i, /description|payee|merchant|details|name|memo/i);
    amount = find(header, /^amount$/i, /^(transaction )?amount/i);
    if (amount < 0) {
      debit = find(header, /debit|withdraw/i);
      credit = find(header, /credit|deposit/i);
    }
  } else {
    const sample = body.slice(0, 10);
    const width = Math.max(0, ...sample.map((row) => row.length));
    const columns = Array.from({ length: width }, (_, index) => index);
    const every = (index: number, test: (cell: string) => boolean) => sample.every((row) => test(row[index] ?? ""));
    date = columns.find((index) => every(index, (cell) => parseDate(cell) !== null)) ?? -1;
    amount = columns.find((index) => every(index, (cell) => parseMoney(cell) !== null && /\d\.\d{2}\b/.test(cell))) ?? -1;
    const length = (index: number) => sample.reduce((total, row) => total + (/[a-z]/i.test(row[index] ?? "") ? row[index].length : 0), 0);
    description = columns.filter((index) => index !== date && index !== amount).sort((a, b) => length(b) - length(a))[0] ?? -1;
  }
  if (date < 0 || (amount < 0 && debit < 0 && credit < 0)) {
    return { ok: false, error: "Couldn't find a date and an amount in that file. Download it from your bank as CSV and try again." };
  }

  let skipped = 0;
  const rows: StatementRow[] = [];
  for (const row of body) {
    const day = parseDate(row[date] ?? "");
    let cents = amount >= 0 ? parseMoney(row[amount] ?? "") : null;
    if (amount < 0) {
      const out = parseMoney(row[debit] ?? "");
      const into = parseMoney(row[credit] ?? "");
      if (out !== null || into !== null) cents = Math.abs(into ?? 0) - Math.abs(out ?? 0);
    }
    if (!day || !cents) skipped += 1;
    else rows.push({ date: day, cents, description: (row[description] || "No description").replace(/\s+/g, " ").slice(0, 140) });
  }
  if (!rows.length) return { ok: false, error: "No transactions found in that file." };
  if (rows.length > MAX_ROWS) return { ok: false, error: `That file has ${rows.length} rows. Export a shorter time range, up to ${MAX_ROWS}.` };
  return { ok: true, rows, skipped };
}

/** Card files often show charges as plus. Then most rows are plus, since people charge more often than they pay. */
export const looksFlipped = (account: Account, rows: StatementRow[]) =>
  account.kind === "credit" && rows.filter((row) => row.cents > 0).length * 2 > rows.length;

export type ReviewRow = StatementRow & {
  key: string;
  include: boolean;
  type: TransactionType;
  categoryId?: string;
  /** Why it's off, or what it will do instead of adding a new entry. */
  note?: string;
  /** An entry this row completes: a pending one that cleared, or the other side of a move between your accounts. */
  match?: { id: string; how: "clear" | "join" };
  /** A bill this row pays, so it stops being held back. */
  bill?: { id: string; due: string };
  /** The card or loan this row pays down. */
  paysId?: string;
};

const MOVE_WORDS = /transfer|xfer|payment|pymt|autopay|auto pay/i;
const words = (text: string) => text.toLowerCase().replace(/[^a-z]+/g, " ").trim();
const near = (a: string, b: string, days: number) => Math.abs(daysBetween(a, b)) <= days;

/** Compares a statement with what's already saved, so importing twice or from both accounts never counts money twice. */
export function reviewStatement(data: FinanceData, account: Account, rows: StatementRow[], flip: boolean): ReviewRow[] {
  const used = new Set<string>();
  const take = (test: (tx: Transaction) => boolean) => {
    const tx = data.transactions.find((item) => !used.has(item.id) && test(item));
    if (tx) used.add(tx.id);
    return tx;
  };
  const names = new Map(data.accounts.map((item) => [item.id, item.name]));
  // The last category you picked for the same place. Newest first already.
  const learned = new Map<string, string>();
  for (const tx of data.transactions) {
    if (tx.categoryId && !learned.has(words(tx.description))) learned.set(words(tx.description), tx.categoryId);
  }

  const review = rows.map((row, index): ReviewRow => {
    const cents = flip ? -row.cents : row.cents;
    const type: TransactionType = cents > 0 ? (account.kind === "credit" ? "expense" : "income") : "expense";
    return { ...row, cents, key: String(index), include: true, type, categoryId: cents < 0 ? learned.get(words(row.description)) : undefined };
  });
  const due = rows.length ? billsDue(data, addDays(rows.reduce((last, row) => (row.date > last ? row.date : last), rows[0].date), 8), rows[0].date) : [];
  const mine = (tx: Transaction, cents: number) =>
    tx.type === "transfer"
      ? tx.cents === Math.abs(cents) && (cents > 0 ? tx.toAccountId : tx.accountId) === account.id
      : tx.accountId === account.id && tx.cents === cents;

  // Exact repeats first, so a loose match can't take the entry that belongs to one.
  const open = review.filter((row) => {
    if (!take((tx) => tx.source === "csv" && mine(tx, row.cents) && tx.date === row.date && words(tx.description) === words(row.description))) return true;
    Object.assign(row, { include: false, note: "Already imported" });
    return false;
  });
  for (const row of open) {
    const pending = take((tx) => tx.status === "pending" && mine(tx, row.cents) && near(tx.date, row.date, 7));
    if (pending) {
      Object.assign(row, { type: pending.type, categoryId: pending.categoryId, match: { id: pending.id, how: "clear" }, note: "Clears your pending entry" });
      continue;
    }
    const same = take((tx) => mine(tx, row.cents) && near(tx.date, row.date, 4) && (tx.source === "manual" || tx.type === "transfer"));
    if (same) {
      Object.assign(row, { include: false, note: `Looks like “${same.description}”, already added` });
      continue;
    }
    const other = (tx: Transaction) => (row.cents > 0 ? tx.accountId : tx.toAccountId);
    const join = take((tx) => {
      if (!near(tx.date, row.date, 4)) return false;
      if (tx.type === "transfer") return tx.cents === Math.abs(row.cents) && Boolean(other(tx)) && !(row.cents > 0 ? tx.toAccountId : tx.accountId);
      return Boolean(tx.accountId) && tx.accountId !== account.id && tx.cents === -row.cents && (MOVE_WORDS.test(tx.description) || MOVE_WORDS.test(row.description));
    });
    if (join) {
      const name = names.get((join.type === "transfer" ? other(join) : join.accountId) ?? "") ?? "another account";
      Object.assign(row, { type: "transfer", categoryId: undefined, match: { id: join.id, how: "join" }, note: `Move ${row.cents > 0 ? "from" : "to"} ${name}, counted once` });
    } else if (account.kind === "credit" && row.cents > 0 && MOVE_WORDS.test(row.description)) {
      Object.assign(row, { type: "transfer", note: "Card payment, not income" });
    } else if (row.cents < 0 && MOVE_WORDS.test(row.description)) {
      // "PAYMENT TO VISA" when you have an account named Visa that you owe on.
      const owed = data.accounts.find((item) => !item.archived && item.id !== account.id && isOwedKind(item.kind) && words(item.name).length > 2 && ` ${words(row.description)} `.includes(` ${words(item.name)} `));
      if (owed) Object.assign(row, { type: "transfer", categoryId: undefined, paysId: owed.id, note: `Payment to ${owed.name}, not spending` });
    }
    const paid = row.match ? -1 : due.findIndex(({ bill, date }) => bill.cents === -row.cents && near(date, row.date, 7));
    if (paid >= 0) {
      const [{ bill, date }] = due.splice(paid, 1);
      Object.assign(row, {
        type: bill.toAccountId ? "transfer" : "expense",
        categoryId: bill.toAccountId ? undefined : bill.categoryId ?? row.categoryId,
        bill: { id: bill.id, due: date },
        paysId: bill.toAccountId,
        note: `Pays ${bill.name}`,
      });
    }
  }
  return review;
}

export function importRows(data: FinanceData, account: Account, review: ReviewRow[], now: string): FinancePatch {
  const byId = new Map(data.transactions.map((tx) => [tx.id, tx]));
  const patch: FinancePatch = {};
  for (const row of review) {
    if (!row.include) continue;
    const match = row.match && byId.get(row.match.id);
    const sides = row.cents > 0 ? { toAccountId: account.id } : { accountId: account.id };
    if (match && row.match?.how === "clear") {
      Object.assign(patch, putRecord("transactions", { ...match, status: "posted", date: row.date, postedAt: now, source: "csv" }));
    } else if (match && row.type === "transfer") {
      const from = match.type === "transfer" ? { accountId: match.accountId, toAccountId: match.toAccountId } : match.cents < 0 ? { accountId: match.accountId } : { toAccountId: match.accountId };
      Object.assign(patch, putRecord("transactions", { ...match, type: "transfer", cents: Math.abs(row.cents), categoryId: undefined, accountId: undefined, toAccountId: undefined, ...from, ...sides }));
    } else {
      const tx: Transaction = {
        id: newId(),
        type: row.type,
        cents: row.type === "transfer" ? Math.abs(row.cents) : row.cents,
        ...(row.type === "transfer" ? { ...sides, ...(row.paysId ? { toAccountId: row.paysId } : {}) } : { accountId: account.id }),
        date: row.date,
        description: row.description,
        categoryId: row.type === "transfer" ? undefined : row.categoryId,
        status: "posted",
        postedAt: now,
        source: "csv",
      };
      Object.assign(patch, putRecord("transactions", tx));
      if (row.bill) patch[`bills/${row.bill.id}/paid/${row.bill.due}`] = tx.id;
    }
  }
  return patch;
}
