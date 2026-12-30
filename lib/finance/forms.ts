import { isDay } from "./days";
import { balanceOf, carriedDebt, isOwedKind } from "./engine";
import { notEnough } from "./enough";
import { USUAL_CATEGORIES } from "./look";
import { formatMoney, moneyInput, parseMoney } from "./money";
import { dropRecord, markBillRecorded, newId, payBill, putRecord, removeAccount, setBalance } from "./records";
import { overBudget, type Warning } from "./warn";
import type { Account, AccountKind, Bill, Category, FinanceData, FinancePatch, FinanceSettings, Repeat, Reserve, Transaction } from "./types";

/**
 * Every Finance form, described once. The website and the phone each draw these their own way,
 * so the questions and the checks are the same on both.
 */
export type Values = Record<string, string | boolean>;
export type Field = {
  key: string;
  label: string;
  type: "text" | "money" | "date" | "choice" | "toggle";
  options?: { value: string; label: string }[];
  placeholder?: string;
  hint?: string | ((values: Values) => string);
  show?: (values: Values) => boolean;
};
export const hintOf = (field: Field, values: Values) => (typeof field.hint === "function" ? field.hint(values) : field.hint);
export type Form = {
  title: string;
  fields: Field[];
  initial: Values;
  submitLabel: string;
  submit: (values: Values) => { patch: FinancePatch; /** Say this first, and save only if they press again. */ warning?: Warning } | { error: string; /** Not enough money, so it gets the shake. */ short?: true };
  remove?: { label: string; confirm: string; patch: FinancePatch };
};

export const KIND_LABELS: Record<AccountKind, string> = {
  checking: "Checking",
  cash: "Cash",
  savings: "Savings",
  credit: "Credit card",
  debt: "Loan or money owed",
  business: "Business",
  asset: "Something else I own",
};
export const REPEAT_LABELS: Record<Repeat, string> = { once: "Just once", weekly: "Every week", biweekly: "Every 2 weeks", monthly: "Every month", yearly: "Every year" };

const text = (values: Values, key: string) => String(values[key] ?? "").trim().slice(0, 140);
const stamp = () => new Date().toISOString();
const MAX = "Enter an amount, like 24.50.";

const tooShort = (data: FinanceData, tx: Transaction, today: string) => {
  const short = notEnough(data, tx, today);
  return short && { error: `${short.title}. ${short.detail} Balance off? Update ${short.account.name} first.`, short: true as const };
};

function positive(values: Values, key: string): number | null {
  const cents = parseMoney(text(values, key));
  return cents && cents > 0 ? cents : null;
}

const accountOptions = (data: FinanceData, keep: (string | undefined)[], test: (account: Account) => boolean = () => true) =>
  data.accounts.filter((account) => (!account.archived && test(account)) || keep.includes(account.id)).map((account) => ({ value: account.id, label: account.name }));
const categoryOptions = (data: FinanceData, keep?: string) => [
  { value: "", label: "No category" },
  ...data.categories.filter((category) => !category.archived || category.id === keep).map((category) => ({ value: category.id, label: category.name })),
];
const firstSpendable = (data: FinanceData) => data.accounts.find((account) => !account.archived && (account.kind === "checking" || account.kind === "cash"))?.id;

export function transactionForm(data: FinanceData, today: string, tx?: Transaction, type: Transaction["type"] = "expense"): Form {
  const elsewhere = { value: "", label: "Somewhere not listed" };
  const accounts = accountOptions(data, [tx?.accountId, tx?.toAccountId]);
  const payable = accountOptions(data, [tx?.accountId], (account) => account.kind !== "debt");
  const is = (...types: string[]) => (values: Values) => types.includes(String(values.type));
  return {
    title: tx ? "Edit transaction" : "Add transaction",
    submitLabel: tx ? "Save" : "Add",
    initial: {
      type: !tx ? type : tx.type === "expense" && tx.cents > 0 ? "refund" : tx.type,
      amount: tx ? moneyInput(tx.cents) : "",
      description: tx?.description ?? "",
      date: tx?.date ?? today,
      accountId: tx ? (tx.accountId ?? "") : (firstSpendable(data) ?? payable[0]?.value ?? ""),
      toAccountId: tx?.toAccountId ?? "",
      categoryId: tx?.categoryId ?? "",
      pending: tx?.status === "pending",
    },
    fields: [
      { key: "type", label: "What happened?", type: "choice", options: [{ value: "expense", label: "Spent" }, { value: "income", label: "Got paid" }, { value: "transfer", label: "Moved" }, { value: "refund", label: "Refund" }] },
      { key: "amount", label: "How much?", type: "money" },
      { key: "description", label: "What for?", type: "text", placeholder: "Groceries, Macy’s paycheck…", show: is("expense", "income", "refund") },
      { key: "accountId", label: "Account", type: "choice", options: payable, show: is("expense", "income", "refund") },
      { key: "accountId", label: "From", type: "choice", options: [...accounts, elsewhere], show: is("transfer") },
      { key: "toAccountId", label: "To", type: "choice", options: [...accounts, elsewhere], show: is("transfer"), hint: "Moving your own money never counts as income or spending." },
      { key: "categoryId", label: "Category", type: "choice", options: categoryOptions(data, tx?.categoryId), show: (values) => is("expense", "refund")(values) && data.categories.length > 0 },
      { key: "date", label: "Date", type: "date", hint: "Dates before an account's last balance update don't change its balance." },
      { key: "pending", label: "Still pending", type: "toggle", hint: "It hasn't left or reached the account yet." },
    ],
    submit: (values) => {
      const cents = positive(values, "amount");
      if (!cents) return { error: MAX };
      const type = String(values.type);
      const accountId = text(values, "accountId") || undefined;
      const toAccountId = type === "transfer" ? text(values, "toAccountId") || undefined : undefined;
      let date = text(values, "date");
      if (!isDay(date)) return { error: "Pick a date." };
      if (type === "transfer" && !accountId && !toAccountId) return { error: "Pick at least one of your accounts." };
      if (type === "transfer" && accountId === toAccountId) return { error: "Pick two different accounts." };
      if (type !== "transfer" && !accountId) return { error: "Pick an account." };
      const status = values.pending ? "pending" : "posted";
      const cleared = tx?.status === "pending" && status === "posted";
      // It went through today, unless you picked another day.
      if (cleared && date === tx.date && date < today) date = today;
      const name = (id?: string) => data.accounts.find((account) => account.id === id)?.name ?? "elsewhere";
      const record: Transaction = {
        id: tx?.id ?? newId(),
        type: type === "refund" ? "expense" : (type as Transaction["type"]),
        cents: type === "expense" ? -cents : cents,
        accountId,
        toAccountId,
        categoryId: type === "expense" || type === "refund" ? text(values, "categoryId") || undefined : undefined,
        date,
        description: (type !== "transfer" && text(values, "description")) || (type === "transfer" ? `${name(accountId)} to ${name(toAccountId)}` : type === "income" ? "Money in" : type === "refund" ? "Refund" : "Spending"),
        status,
        postedAt: tx && !cleared ? tx.postedAt : stamp(),
        source: tx && !cleared ? tx.source : "manual",
      };
      return tooShort(data, record, today) ?? { patch: putRecord("transactions", record), warning: overBudget(data, record, today) ?? undefined };
    },
    remove: tx && { label: "Delete", confirm: `Delete “${tx.description}”? This can't be undone.`, patch: dropRecord("transactions", tx.id) },
  };
}

export function accountForm(data: FinanceData, today: string, account?: Account): Form {
  const now = account && balanceOf(data, account, today);
  const wasOwed = account && isOwedKind(account.kind);
  const carried = account?.kind === "credit" ? carriedDebt(data, account, today) : 0;
  const owes = (values: Values) => isOwedKind(values.kind as AccountKind);
  /** Money the balance says is gone but nobody logged. */
  const missing = (values: Values) => {
    const typed = parseMoney(text(values, "balance"));
    if (!account || now === undefined || typed === null || values.kind !== account.kind || !["checking", "cash", "savings", "credit"].includes(account.kind)) return 0;
    return Math.max(0, now - (owes(values) ? -typed : typed));
  };
  const initial: Values = {
    forgot: true,
    name: account?.name ?? "",
    kind: account?.kind ?? "checking",
    balance: now === undefined ? "" : ((wasOwed ? now > 0 : now < 0) ? "-" : "") + (now ? moneyInput(now) : "0.00"),
    carried: carried ? moneyInput(carried) : account ? "0.00" : "",
    emergency: Boolean(account?.emergency),
  };
  return {
    title: account ? account.name : "Add an account",
    submitLabel: account ? "Save" : "Add account",
    initial,
    fields: [
      { key: "kind", label: "What kind?", type: "choice", options: Object.entries(KIND_LABELS).map(([value, label]) => ({ value, label })) },
      { key: "name", label: "Name", type: "text", placeholder: "Everyday checking" },
      { key: "balance", label: "What's in it right now?", type: "money", show: (values) => !owes(values), hint: "Your bank's current balance, without pending charges." },
      { key: "balance", label: "How much do you owe right now?", type: "money", show: owes },
      { key: "forgot", label: "Log it as money I forgot", type: "toggle", show: (values) => missing(values) > 0, hint: (values) => `That's ${formatMoney(missing(values))} less than LifeOS expected. This counts it as spending.` },
      { key: "carried", label: "How much of that is old debt?", type: "money", show: (values) => values.kind === "credit", hint: "The part you're paying off over time. Newer charges get held back so you can pay them in full. Leave blank if it's all old debt." },
      { key: "emergency", label: "This is my emergency savings", type: "toggle", show: (values) => values.kind === "savings" },
    ],
    submit: (values) => {
      const name = text(values, "name");
      const kind = values.kind as AccountKind;
      if (!name) return { error: "Give it a name." };
      const typed = parseMoney(text(values, "balance") || "0");
      if (typed === null) return { error: MAX };
      const balance = typed && owes(values) ? -typed : typed;
      const old = text(values, "carried") ? parseMoney(text(values, "carried")) : Math.max(0, -balance);
      if (kind === "credit" && (old === null || old < 0 || old > Math.max(0, -balance))) return { error: `Old debt can't be more than the ${formatMoney(Math.max(0, -balance))} you owe.` };
      const at = stamp();
      const base: Account = account ?? { id: newId(), name, kind, balance, balanceDate: today, balanceAt: at };
      const changed = !account || kind !== account.kind || balance !== now || (kind === "credit" && old !== carried);
      const record = changed ? setBalance(data, { ...base, kind }, balance, today, at) : base;
      const gone = values.forgot ? missing(values) : 0;
      // Dated with the balance, so the new balance already has it and it isn't taken off twice.
      const forgotten = gone ? putRecord("transactions", { id: newId(), type: "expense", cents: -gone, accountId: base.id, date: today, description: "Forgot this one", status: "posted", postedAt: at, source: "manual" }) : {};
      return {
        patch: { ...forgotten, ...putRecord("accounts", {
          ...record,
          name,
          kind,
          carried: kind === "credit" ? (changed ? (old as number) : base.carried) : undefined,
          emergency: (kind === "savings" && Boolean(values.emergency)) || undefined,
          archived: undefined,
        }) },
      };
    },
    remove: account && !account.archived ? { label: "Remove", confirm: `Remove ${account.name}? If it has history, it's hidden and nothing is erased.`, patch: removeAccount(data, account) } : undefined,
  };
}

/** Someone you owe, in two answers. */
export function debtForm(data: FinanceData, today: string): Form {
  const form = accountForm(data, today);
  return {
    ...form,
    title: "Who do you owe?",
    submitLabel: "Add them",
    initial: { ...form.initial, kind: "debt" },
    fields: [
      { key: "name", label: "Name", type: "text", placeholder: "Sam" },
      { key: "balance", label: "How much is left to pay?", type: "money" },
    ],
  };
}

export function billForm(data: FinanceData, today: string, bill?: Bill): Form {
  const owed = accountOptions(data, [bill?.toAccountId], (account) => isOwedKind(account.kind));
  return {
    title: bill ? bill.name : "Add a bill",
    submitLabel: bill ? "Save" : "Add bill",
    initial: { name: bill?.name ?? "", amount: bill ? moneyInput(bill.cents) : "", due: bill?.due ?? today, repeat: bill?.repeat ?? "monthly", toAccountId: bill?.toAccountId ?? "", categoryId: bill?.categoryId ?? "" },
    fields: [
      { key: "name", label: "What is it?", type: "text", placeholder: "Rent, phone, card payment…" },
      { key: "amount", label: "How much?", type: "money" },
      { key: "due", label: bill ? "First due" : "Next due", type: "date" },
      { key: "repeat", label: "How often?", type: "choice", options: Object.entries(REPEAT_LABELS).map(([value, label]) => ({ value, label })) },
      { key: "toAccountId", label: "Does it pay down something you owe?", type: "choice", options: [{ value: "", label: "No" }, ...owed], show: () => owed.length > 0 },
      { key: "categoryId", label: "Category", type: "choice", options: categoryOptions(data, bill?.categoryId), show: (values) => !values.toAccountId && data.categories.length > 0 },
    ],
    submit: (values) => {
      const cents = positive(values, "amount");
      const due = text(values, "due");
      if (!text(values, "name")) return { error: "Give the bill a name." };
      if (!cents) return { error: MAX };
      if (!isDay(due)) return { error: "Pick a due date." };
      const toAccountId = text(values, "toAccountId") || undefined;
      const record: Bill = { ...bill, id: bill?.id ?? newId(), name: text(values, "name"), cents, due, repeat: values.repeat as Repeat, toAccountId, categoryId: toAccountId ? undefined : text(values, "categoryId") || undefined };
      return { patch: putRecord("bills", record) };
    },
    remove: bill && {
      label: "Remove",
      confirm: `Stop tracking ${bill.name}? Payments you've already made stay in your transactions.`,
      patch: bill.paid ? { [`bills/${bill.id}/archived`]: true } : dropRecord("bills", bill.id),
    },
  };
}

export function payBillForm(data: FinanceData, today: string, bill: Bill, due: string): Form {
  const adding = (values: Values) => values.how !== "recorded";
  return {
    title: `Pay ${bill.name}`,
    submitLabel: "Mark paid",
    initial: { how: "new", amount: moneyInput(bill.cents), accountId: bill.accountId ?? firstSpendable(data) ?? "", date: today },
    fields: [
      { key: "how", label: "Did LifeOS already count it?", type: "choice", options: [{ value: "new", label: "No, add the payment" }, { value: "recorded", label: "Yes, it's already in" }], hint: "Pick yes if it's in your transactions, or the balance you typed in was after you paid.", show: () => !bill.plan },
      { key: "amount", label: "Amount paid", type: "money", show: adding },
      { key: "accountId", label: "Paid from", type: "choice", options: accountOptions(data, [bill.accountId], (account) => account.id !== bill.toAccountId && account.kind !== "debt"), show: adding },
      { key: "date", label: "Date paid", type: "date", show: adding },
    ],
    submit: (values) => {
      if (!adding(values)) return { patch: markBillRecorded(bill, due) };
      const cents = positive(values, "amount");
      const date = text(values, "date");
      const accountId = text(values, "accountId");
      if (!cents) return { error: MAX };
      if (!accountId) return { error: "Pick the account you paid from." };
      if (!isDay(date) || date > today) return { error: "Pick the day you paid it." };
      const patch = payBill(bill, due, { accountId, cents, date }, stamp());
      const [tx] = Object.values(patch) as [Transaction];
      return tooShort(data, tx, today) ?? { patch: { ...patch, [`bills/${bill.id}/accountId`]: accountId } };
    },
  };
}

export function categoryForm(category?: Category): Form {
  return {
    title: category ? category.name : "Add a category",
    submitLabel: category ? "Save" : "Add category",
    initial: { name: category?.name ?? "", budget: category ? moneyInput(category.budget) : "", essential: category?.essential ?? false },
    fields: [
      { key: "name", label: "Name", type: "text", placeholder: "Food, rides, fun…" },
      { key: "budget", label: "Monthly budget", type: "money", hint: "Leave blank to only track it." },
      { key: "essential", label: "I can't skip this", type: "toggle", hint: "Its budget is held back from safe to spend." },
    ],
    submit: (values) => {
      const budget = parseMoney(text(values, "budget") || "0");
      if (!text(values, "name")) return { error: "Give the category a name." };
      if (budget === null || budget < 0) return { error: MAX };
      return { patch: putRecord("categories", { ...category, id: category?.id ?? newId(), name: text(values, "name"), budget, essential: Boolean(values.essential) }) };
    },
    remove: category && { label: "Remove", confirm: `Remove ${category.name}? Past spending keeps its place in your history.`, patch: { [`categories/${category.id}/archived`]: true } },
  };
}

export function reserveForm(reserve?: Reserve): Form {
  return {
    title: reserve ? reserve.name : "Set money aside",
    submitLabel: "Save",
    initial: { name: reserve?.name ?? "", amount: reserve ? moneyInput(reserve.cents) : "", emergency: Boolean(reserve?.emergency) },
    fields: [
      { key: "name", label: "What's it for?", type: "text", placeholder: "Emergency, gift, moving…" },
      { key: "amount", label: "How much?", type: "money", hint: "It stays in your checking or cash, but stops counting as safe to spend." },
      { key: "emergency", label: "This is emergency money", type: "toggle" },
    ],
    submit: (values) => {
      const cents = positive(values, "amount");
      if (!text(values, "name")) return { error: "Say what it's for." };
      if (!cents) return { error: MAX };
      return { patch: putRecord("reserves", { id: reserve?.id ?? newId(), name: text(values, "name"), cents, emergency: Boolean(values.emergency) || undefined }) };
    },
    remove: reserve && { label: "Let it go", confirm: `Stop holding ${formatMoney(reserve.cents)} for ${reserve.name}? It goes back to safe to spend.`, patch: dropRecord("reserves", reserve.id) },
  };
}

export function paydayForm(today: string, payday?: FinanceSettings["payday"]): Form {
  return {
    title: "Payday",
    submitLabel: "Save",
    initial: { date: payday?.date ?? today, repeat: payday?.repeat ?? "weekly" },
    fields: [
      { key: "date", label: "When's your next payday?", type: "date", hint: "Two jobs? Use whichever pays first." },
      { key: "repeat", label: "How often?", type: "choice", options: (["weekly", "biweekly", "monthly"] as const).map((value) => ({ value, label: REPEAT_LABELS[value] })) },
    ],
    submit: (values) => (isDay(values.date) ? { patch: { "settings/payday": { date: values.date, repeat: values.repeat } } } : { error: "Pick a date." }),
    remove: payday && { label: "Remove", confirm: "Remove your payday? Safe to spend will plan for the next 30 days.", patch: { "settings/payday": null } },
  };
}

/** A few usual categories, so nobody starts with a blank page. Budgets stay empty for you to fill in. */
export const starterCategories = (): FinancePatch =>
  Object.assign({}, ...USUAL_CATEGORIES.map(([name, essential]) =>
    putRecord("categories", { id: newId(), name, essential, budget: 0 }),
  ));

/** The one tap for a pending entry. */
export const clearPending = (tx: Transaction, today: string): FinancePatch =>
  putRecord("transactions", { ...tx, status: "posted", date: today, postedAt: stamp(), source: "manual" });

/** How a transaction reads in a list. Seen from one account, a move is in or out; seen from all of them, it's neither. */
export function transactionView(data: FinanceData, tx: Transaction, accountId?: string) {
  const name = (id?: string) => data.accounts.find((account) => account.id === id)?.name;
  const category = data.categories.find((item) => item.id === tx.categoryId)?.name;
  const move = tx.type === "transfer";
  const signed = move ? (accountId ? (tx.toAccountId === accountId ? tx.cents : -tx.cents) : 0) : tx.cents;
  return {
    title: tx.description,
    detail: [move ? `Moved: ${name(tx.accountId) ?? "elsewhere"} to ${name(tx.toAccountId) ?? "elsewhere"}` : name(tx.accountId), category, tx.status === "pending" && "Pending"].filter(Boolean).join(" · "),
    amount: `${signed > 0 ? "+" : signed < 0 ? "-" : ""}${formatMoney(Math.abs(tx.cents))}`,
    good: signed > 0,
  };
}
