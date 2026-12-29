import { addDays } from "./days";
import { isOwedKind } from "./engine";
import { shownBalance } from "./records";
import { categoryIcon } from "./look";
import { formatMoney, parseMoney } from "./money";
import { newId } from "./records";
import type { Account, AccountKind, FinanceData, Transaction } from "./types";

/**
 * One line to a transaction: "12.50 coffee", "+500 paycheck", "43 groceries yesterday on Visa",
 * "moved 50 to savings", "paid 10 to Sam". Plain rules, no AI. What it understood is shown before it's added.
 */
export type Quick = { tx: Transaction; summary: string } | { error: string };

const DAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const KIND_WORDS: [AccountKind, string][] = [["cash", "cash"], ["checking", "checking"], ["savings", "savings"], ["credit", "credit card"], ["credit", "card"], ["debt", "loan"], ["debt", "debt"]];
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const words = (text: string) => text.toLowerCase().replace(/[^a-z]+/g, " ").trim();

/** Takes "<word> my Visa" out of the text and gives the account. Longest names first, then "cash", "card" and the like. */
function takeAccount(text: string, link: string, accounts: Account[]): [string, Account | undefined] {
  const names = accounts
    .flatMap((account): [string, Account][] => {
      // "Sam" is enough for "Sam loan".
      const short = isOwedKind(account.kind) ? account.name.replace(/\b(credit|card|loan|debt)\b/gi, "").replace(/\s+/g, " ").trim() : "";
      return short.length > 1 ? [[account.name, account], [short, account]] : [[account.name, account]];
    })
    .sort((a, b) => b[0].length - a[0].length);
  const kinds = KIND_WORDS.flatMap(([kind, word]): [string, Account][] => {
    const found = accounts.find((account) => account.kind === kind);
    return found ? [[word, found]] : [];
  });
  for (const [name, account] of [...names, ...kinds]) {
    const match = new RegExp(`(?:^|\\s)(?:${link})\\s+(?:my\\s+)?${escape(name)}(?=\\s|$)`, "i").exec(text);
    if (match) return [`${text.slice(0, match.index)} ${text.slice(match.index + match[0].length)}`, account];
  }
  return [text, undefined];
}

/** An example that fits: paying off something you owe, if you owe something. */
export const quickExample = (data: FinanceData) => {
  const owed = data.accounts.find((account) => !account.archived && isOwedKind(account.kind));
  return owed ? `paid 10 to ${owed.name}` : "moved 50 to savings";
};

export function parseQuick(data: FinanceData, raw: string, today: string): Quick | null {
  let text = ` ${raw.replace(/\s+/g, " ").trim()} `;
  if (!text.trim()) return null;
  const accounts = data.accounts.filter((account) => !account.archived);
  const spendable = accounts.filter((account) => account.kind !== "debt");
  const home = accounts.find((account) => account.kind === "checking" || account.kind === "cash") ?? spendable[0];
  if (!home) return { error: "Add an account first." };

  // "$5" beats "5.00" beats a plain "5", so "2 coffees 9.50" is 9.50.
  const tokens = text.trim().split(" ");
  const amounts = tokens.map((token, at) => ({ at, match: /^([+-]?)(\$?)(\d[\d,]*(?:\.\d{1,2})?)$/.exec(token) })).filter((item) => item.match);
  const found = amounts.find(({ match }) => match![2]) ?? amounts.find(({ match }) => match![3].includes(".")) ?? amounts[0];
  const cents = found && parseMoney(found.match![3]);
  if (!found || !cents) return { error: "Start with an amount, like 12.50 coffee." };
  text = ` ${tokens.filter((_, at) => at !== found.at).join(" ")} `;

  let date = today;
  text = text.replace(/\s(?:on )?(today|yesterday|(?:last )?(?:sun|mon|tues|wednes|thurs|fri|satur)day)(?=\s)/i, (_, word: string) => {
    const name = word.toLowerCase().replace("last ", "");
    if (name === "yesterday") date = addDays(today, -1);
    else if (name !== "today") {
      const back = (new Date(`${today}T12:00:00Z`).getUTCDay() - DAYS.indexOf(name) + 7) % 7;
      date = addDays(today, -(back || 7));
    }
    return " ";
  });

  const base = { id: newId(), date, status: "posted" as const, postedAt: new Date().toISOString(), source: "manual" as const };
  const day = date === today ? "" : date === addDays(today, -1) ? " · Yesterday" : ` · ${new Date(`${date}T12:00:00`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })}`;

  if (/\s(moved?|transfer(red)?|sent)\s/i.test(text) && /\s(to|into)\s/i.test(text)) {
    const [left, to] = takeAccount(text, "to|into", accounts);
    const from = takeAccount(left, "from", accounts)[1] ?? home;
    if (to && to.id !== from.id) {
      return { tx: { ...base, type: "transfer", cents, accountId: from.id, toAccountId: to.id, description: `${from.name} to ${to.name}` }, summary: `Move ${formatMoney(cents)} · ${from.name} to ${to.name}${day}` };
    }
    if (/\s(moved?|transfer(red)?)\s/i.test(text)) return { error: "Say which account it went to, like moved 50 to savings." };
  }

  // Paying down what you owe moves money. It isn't new spending.
  const paying = /\s(paid|pay|paying|repaid|payments?|towards?)\s/i.test(text) && found.match![1] !== "+";
  if (paying) {
    const owed = accounts.filter((account) => isOwedKind(account.kind));
    // "Paid on Visa" means with the Visa, but nobody pays with a loan.
    let [left, to] = takeAccount(text, "to|towards?|off|paid|pay|repaid", owed);
    if (!to) [left, to] = takeAccount(text, "on", owed.filter((account) => account.kind === "debt"));
    if (!to && /\spayment\s/i.test(text)) [left, to] = takeAccount(text.replace(/\spayment\s/i, " "), "", owed);
    const from = takeAccount(left, "from|with|using", accounts)[1] ?? home;
    if (to && to.id !== from.id) {
      const rest = date === today && shownBalance(data, to, today).owed ? shownBalance(data, to, today).cents - cents : -1;
      return {
        tx: { ...base, type: "transfer", cents, accountId: from.id, toAccountId: to.id, description: `Payment to ${to.name}` },
        summary: `Paid ${formatMoney(cents)} to ${to.name} · from ${from.name}${rest >= 0 ? ` · ${rest ? `${formatMoney(rest)} left` : "all paid off"}` : ""}${day}`,
      };
    }
  }

  const refund = /\srefund(ed)?\s/i.test(text);
  const income = !refund && (found.match![1] === "+" || /\s(got paid|paid me|paycheck|payday|payroll|salary|earned|received|deposit(ed)?|got|income)\s/i.test(text));
  let account: Account | undefined;
  [text, account] = takeAccount(text, "on|with|from|using|in|into|to", spendable);
  account ??= home;
  const name = text.trim().replace(/^(i )?(just )?(spent|paid|bought|got paid|got|received|earned|deposited)\b/i, "").trim().replace(/^(for|on|from|at)\b/i, "").trim().replace(/\s+/g, " ").slice(0, 140);
  const description = name ? name[0].toUpperCase() + name.slice(1) : income ? "Money in" : "Spending";
  const summary = (middle?: string) => `${refund ? "Refund" : income ? "Got" : "Spent"} ${formatMoney(cents)} · ${description}${middle ? ` · ${middle}` : ""} · ${account.name}${day}`;
  if (income) return { tx: { ...base, type: "income", cents, accountId: account.id, description }, summary: summary() };

  const open = data.categories.filter((category) => !category.archived);
  const same = data.transactions.find((tx) => tx.categoryId && words(tx.description) === words(description));
  const icon = categoryIcon(description);
  const category =
    open.find((item) => item.id === same?.categoryId) ??
    open.find((item) => words(item.name) === words(description)) ??
    (icon === "other" ? undefined : open.find((item) => categoryIcon(item.name) === icon)) ??
    open.find((item) => ` ${words(description)} `.includes(` ${words(item.name)} `));
  return { tx: { ...base, type: "expense", cents: refund ? cents : -cents, accountId: account.id, categoryId: category?.id, description }, summary: summary(category?.name ?? "No category") };
}
