import { balanceOf, effectOn, isAfterBalance, isOwedKind } from "./engine";
import { formatMoney } from "./money";
import type { Account, FinanceData, Transaction } from "./types";

export type Short = { account: Account; title: string; detail: string };

/**
 * Whether an entry would take an account below zero. Pending charges count as already spent.
 * Cards and loans can go below, since owing is what they're for. Statement imports don't ask: the bank already decided.
 */
export function notEnough(data: FinanceData, tx: Transaction, today: string): Short | null {
  const account = data.accounts.find((item) => item.id === tx.accountId);
  if (!account || isOwedKind(account.kind)) return null;
  const takes = (item?: Transaction) => (item && (item.status === "pending" || isAfterBalance(item, account)) ? Math.max(0, -effectOn(item, account.id)) : 0);
  const old = data.transactions.find((item) => item.id === tx.id);
  // Fixing a typo or renaming something can't be what empties the account.
  if (takes(tx) <= takes(old)) return null;

  const others = data.transactions.filter((item) => item.id !== tx.id);
  const pending = others.filter((item) => item.status === "pending").reduce((total, item) => total + takes(item), 0);
  const have = balanceOf({ ...data, transactions: others }, account, tx.date > today ? tx.date : today) - pending;
  if (takes(tx) <= have) return null;
  const left = pending ? " after pending charges" : "";
  return {
    account,
    title: "Drat, not enough",
    detail: have > 0 ? `${account.name} has ${formatMoney(have)}${left}. ${formatMoney(takes(tx) - have)} short.` : have < 0 ? `${account.name} is already ${formatMoney(-have)} under${left}.` : `${account.name} has nothing${left || " in it"}.`,
  };
}
