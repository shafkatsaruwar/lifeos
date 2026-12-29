import {
  accountForm, applyPatch, balanceOf, billForm, clearPending, emptyFinance, normalizeFinance, overview, payBillForm, safeToSpend, starterCategories, transactionForm, transactionView,
  type FinanceData, type FinancePatch, type Form, type Values,
} from "../lib/finance";

const TODAY = "2026-12-29";
let raw: unknown = {};
const data = () => normalizeFinance(raw);
const save = (patch: FinancePatch) => { raw = applyPatch(raw, patch); };
const fill = (form: Form, values: Values = {}) => {
  const result = form.submit({ ...form.initial, ...values });
  if ("error" in result) return result.error;
  save(result.patch);
  return "ok";
};
const by = <T extends { name?: string }>(items: T[], name: string) => items.find((item) => item.name === name)!;

beforeEach(() => {
  jest.useFakeTimers({ now: new Date("2026-12-29T15:00:00Z") });
  raw = {};
  fill(accountForm(data(), TODAY), { name: "Checking", balance: "1,000" });
  jest.advanceTimersByTime(60_000);
});
afterEach(() => jest.useRealTimers());

it("walks through a real start: card, spending, a debt payment and a new balance", () => {
  expect(fill(accountForm(data(), TODAY), { name: "Visa", kind: "credit", balance: "500", carried: "600" })).toMatch(/can't be more than the \$500.00/);
  expect(fill(accountForm(data(), TODAY), { name: "Visa", kind: "credit", balance: "500" })).toBe("ok");
  jest.advanceTimersByTime(60_000);
  const visa = by(data().accounts, "Visa");
  expect(visa).toMatchObject({ balance: -50000, carried: 50000 });
  expect(fill(transactionForm(data(), TODAY), { amount: "20", accountId: visa.id, description: "Lunch" })).toBe("ok");
  expect(safeToSpend(data(), TODAY)).toMatchObject({ available: 100000, safe: 98000 });
  expect(fill(billForm(data(), TODAY), { name: "Visa payment", amount: "35", due: TODAY, toAccountId: visa.id })).toBe("ok");
  // $35 due covers the $20 of new charges.
  expect(safeToSpend(data(), TODAY).safe).toBe(96500);
  expect(fill(payBillForm(data(), TODAY, data().bills[0], TODAY))).toBe("ok");
  expect(safeToSpend(data(), TODAY).lines.map((line) => line.cents)).toEqual([]);
  expect(overview(data(), TODAY)).toMatchObject({ debt: 48500, spent: 2000, income: 0 });
  // Renaming keeps the balance and its history.
  expect(fill(accountForm(data(), TODAY, visa), { name: "Visa card" })).toBe("ok");
  expect(by(data().accounts, "Visa card").balance).toBe(-50000);
  jest.advanceTimersByTime(60_000);
  const checking = by(data().accounts, "Checking");
  expect(accountForm(data(), TODAY, checking).initial.balance).toBe("965.00");
  expect(fill(accountForm(data(), TODAY, checking), { balance: "950" })).toBe("ok");
  expect(balanceOf(data(), by(data().accounts, "Checking"), TODAY)).toBe(95000);
});

it("logs what went missing, once", () => {
  const form = () => accountForm(data(), TODAY, by(data().accounts, "Checking"));
  const shown = (balance: string) => form().fields.some((field) => field.key === "forgot" && field.show!({ ...form().initial, balance }));
  expect(["1000", "1010", "977", ""].map(shown)).toEqual([false, false, true, false]);
  expect(fill(form(), { balance: "977" })).toBe("ok");
  expect(data().transactions).toMatchObject([{ description: "Forgot this one", cents: -2300 }]);
  expect(balanceOf(data(), by(data().accounts, "Checking"), TODAY)).toBe(97700);
  expect(overview(data(), TODAY).spent).toBe(2300);
  // Naming it later doesn't take it off again.
  jest.advanceTimersByTime(60_000);
  expect(fill(transactionForm(data(), TODAY, data().transactions[0]), { description: "Haircut" })).toBe("ok");
  expect(balanceOf(data(), by(data().accounts, "Checking"), TODAY)).toBe(97700);
  expect(fill(form(), { balance: "970", forgot: false })).toBe("ok");
  expect(data().transactions).toHaveLength(1);
});

it("handles pending money, moves and refunds", () => {
  fill(accountForm(data(), TODAY), { name: "Savings", kind: "savings", balance: "", emergency: true });
  jest.advanceTimersByTime(60_000);
  const [checking, savings] = ["Checking", "Savings"].map((name) => by(data().accounts, name).id);
  fill(transactionForm(data(), TODAY), { type: "income", amount: "300", accountId: checking, pending: true });
  expect(safeToSpend(data(), TODAY).safe).toBe(100000);
  save(clearPending(data().transactions[0], TODAY));
  expect(safeToSpend(data(), TODAY).safe).toBe(130000);
  expect(fill(transactionForm(data(), TODAY), { type: "transfer", amount: "100", accountId: checking, toAccountId: checking })).toMatch(/two different/);
  expect(fill(transactionForm(data(), TODAY), { type: "transfer", amount: "100", accountId: checking, toAccountId: savings })).toBe("ok");
  const move = data().transactions.find((tx) => tx.type === "transfer")!;
  expect(transactionView(data(), move)).toMatchObject({ title: "Checking to Savings", amount: "$100.00", good: false });
  expect(transactionView(data(), move, checking).amount).toBe("-$100.00");
  fill(transactionForm(data(), TODAY), { type: "refund", amount: "15", accountId: checking });
  expect(overview(data(), TODAY)).toMatchObject({ income: 30000, spent: -1500, emergency: 10000, safe: { available: 121500 } });
  // Opening an entry and saving it changes nothing.
  for (const tx of data().transactions) {
    fill(transactionForm(data(), TODAY, tx));
    expect(data().transactions.find((item) => item.id === tx.id)).toEqual(tx);
  }
});

it("asks again instead of saving something broken", () => {
  const empty: FinanceData = emptyFinance();
  expect(fill(transactionForm(data(), TODAY), { amount: "-5" })).toMatch(/amount/);
  expect(fill(transactionForm(empty, TODAY), { amount: "5" })).toBe("Pick an account.");
  expect(fill(transactionForm(data(), TODAY), { amount: "5", date: "" })).toBe("Pick a date.");
  expect(fill(billForm(empty, TODAY), { amount: "5" })).toMatch(/name/);
  save(starterCategories());
  expect(data().categories).toHaveLength(6);
});
