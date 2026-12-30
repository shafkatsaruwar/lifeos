import { clearPending, normalizeFinance, notEnough, payBillForm, transactionForm, type FinanceData, type Transaction } from "@/lib/finance";

const today = "2026-12-29";
const at = "2026-12-29T12:00:00.000Z";
const account = (name: string, kind: string, balance: number) => ({ name, kind, balance, balanceDate: "2026-12-20", balanceAt: "2026-12-20T12:00:00.000Z" });
const make = (transactions: Record<string, unknown> = {}) =>
  normalizeFinance({
    accounts: { chk: account("Checking", "checking", 32000), sav: account("Savings", "savings", 90000), visa: account("Visa", "credit", -10000), sam: account("Sam", "debt", -50000) },
    bills: { rent: { name: "Rent", cents: 50000, due: "2027-01-01", repeat: "monthly" } },
    transactions,
  });
const tx = (more: Partial<Transaction> = {}): Transaction => ({ id: "new", type: "expense", cents: -50000, accountId: "chk", date: today, description: "x", status: "posted", postedAt: at, source: "manual", ...more });
const pay = (data: FinanceData, more: Partial<Transaction> = {}) => notEnough(data, tx({ type: "transfer", cents: 50000, toAccountId: "sam", ...more }), today);

test("paying 500 with 320 is a drat, and says how short", () => {
  expect(pay(make())).toMatchObject({ title: "Drat, not enough", detail: "Checking has $320.00. $180.00 short." });
  expect(pay(make(), { accountId: "sav" })).toBeNull();
});
test("spending the very last cent is fine", () => {
  expect(notEnough(make(), tx({ cents: -32000 }), today)).toBeNull();
  expect(notEnough(make(), tx({ cents: -32001 }), today)?.detail).toContain("$0.01 short");
});
test("cards can go further into debt, and money coming in is never blocked", () => {
  expect(notEnough(make(), tx({ accountId: "visa" }), today)).toBeNull();
  expect(notEnough(make(), tx({ type: "income", cents: 100 }), today)).toBeNull();
  expect(notEnough(make(), tx({ cents: 50000 }), today)).toBeNull();
  expect(pay(make(), { accountId: undefined })).toBeNull();
});
test("pending charges are already spoken for, and clearing one isn't a new hit", () => {
  const held = tx({ id: "p", cents: -30000, status: "pending" });
  const data = make({ p: held });
  expect(notEnough(data, tx({ cents: -2500 }), today)?.detail).toBe("Checking has $20.00 after pending charges. $5.00 short.");
  expect(notEnough(data, Object.values(clearPending(data.transactions[0], today))[0] as Transaction, today)).toBeNull();
});
test("something from before the balance was typed in doesn't touch it", () => {
  expect(notEnough(make(), tx({ date: "2026-12-10" }), today)).toBeNull();
});
test("an account already under still lets you fix or shrink an entry", () => {
  const data = make({ old: tx({ id: "old" }) });
  expect(notEnough(data, tx({ cents: -100 }), today)?.detail).toBe("Checking is already $180.00 under.");
  expect(notEnough(data, tx({ id: "old", description: "Renamed" }), today)).toBeNull();
  expect(notEnough(data, tx({ id: "old", cents: -40000 }), today)).toBeNull();
  expect(notEnough(data, tx({ id: "old", cents: -60000 }), today)).not.toBeNull();
});
test("a scheduled payment counts a paycheck that lands first", () => {
  const data = make({ pay: tx({ id: "pay", type: "income", cents: 40000, date: "2027-01-02" }) });
  expect(pay(data, { date: "2027-01-03" })).toBeNull();
  expect(pay(data, { date: "2027-01-01" })).not.toBeNull();
});
test("the forms and the bill button refuse too, and nothing is saved", () => {
  const data = make();
  const form = transactionForm(data, today);
  expect(form.submit({ ...form.initial, amount: "500", accountId: "chk" })).toMatchObject({ short: true, error: expect.stringContaining("Drat, not enough.") });
  const bill = payBillForm(data, today, data.bills[0], "2027-01-01");
  expect(bill.submit(bill.initial)).toMatchObject({ short: true });
  expect(bill.submit({ ...bill.initial, how: "recorded" })).toHaveProperty("patch");
  expect(bill.submit({ ...bill.initial, accountId: "sav" })).toMatchObject({ patch: { "bills/rent/accountId": "sav" } });
});
