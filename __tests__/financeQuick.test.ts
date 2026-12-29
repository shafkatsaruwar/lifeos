import { emptyFinance, parseQuick, shownBalance, spendingSlices, type Account, type FinanceData, type Transaction } from "../lib/finance";

const TODAY = "2026-12-29"; // Tuesday
const account = (id: string, name: string, kind: Account["kind"]): Account => ({ id, name, kind, balance: 0, balanceDate: TODAY, balanceAt: "" });
const data: FinanceData = {
  ...emptyFinance(),
  accounts: [account("c", "Everyday checking", "checking"), account("v", "Visa", "credit"), account("s", "Rainy day", "savings"), account("l", "Family loan", "debt")],
  categories: [["f", "Food"], ["e", "Eating out"], ["g", "Getting around"], ["u", "Fun"]].map(([id, name]) => ({ id, name, essential: false, budget: 0 })),
  transactions: [{ id: "x", type: "expense", cents: -100, accountId: "c", date: "2026-12-01", description: "CVS", categoryId: "u", status: "posted", postedAt: "", source: "manual" }],
};
const read = (text: string) => {
  const result = parseQuick(data, text, TODAY);
  return result && ("error" in result ? result.error : result.summary);
};

it.each([
  ["12.50 coffee", "Spent $12.50 · Coffee · Eating out · Everyday checking"],
  ["coffee 12.50", "Spent $12.50 · Coffee · Eating out · Everyday checking"],
  ["spent $43 on groceries yesterday on Visa", "Spent $43.00 · Groceries · Food · Visa · Yesterday"],
  ["2 coffees 9.50", "Spent $9.50 · 2 coffees · Eating out · Everyday checking"],
  ["thai food 24 with my card", "Spent $24.00 · Thai food · Eating out · Visa"],
  ["uber 18 saturday", "Spent $18.00 · Uber · Getting around · Everyday checking · Sat, Dec 26"],
  ["5 cvs", "Spent $5.00 · Cvs · Fun · Everyday checking"],
  ["1,200 rent", "Spent $1,200.00 · Rent · No category · Everyday checking"],
  ["20", "Spent $20.00 · Spending · No category · Everyday checking"],
  ["+512.30 Macy's paycheck", "Got $512.30 · Macy's paycheck · Everyday checking"],
  ["got paid 512.30", "Got $512.30 · Money in · Everyday checking"],
  ["moved 50 to savings", "Move $50.00 · Everyday checking to Rainy day"],
  ["transfer 60 to Visa yesterday", "Move $60.00 · Everyday checking to Visa · Yesterday"],
  ["sent 30 to mom", "Spent $30.00 · Sent to mom · No category · Everyday checking"],
  ["moved 50 to the moon", "Say which account it went to, like moved 50 to savings."],
  ["coffee", "Start with an amount, like 12.50 coffee."],
  ["0 coffee", "Start with an amount, like 12.50 coffee."],
  ["  ", null],
])("%s", (text, expected) => expect(read(text)).toBe(expected));

it("saves spending as money out and pay as money in", () => {
  expect(parseQuick(data, "12.50 coffee", TODAY)).toMatchObject({ tx: { type: "expense", cents: -1250, accountId: "c", categoryId: "e", date: TODAY, status: "posted" } });
  expect(parseQuick(data, "+20 refund from Target", TODAY)).toMatchObject({ tx: { type: "expense", cents: 2000 } });
  expect(parseQuick(data, "+20 from Sam", TODAY)).toMatchObject({ tx: { type: "income", cents: 2000, description: "Sam" } });
  expect(parseQuick(emptyFinance(), "5 tea", TODAY)).toEqual({ error: "Add an account first." });
});

describe("paying what you owe", () => {
  const at = "2026-12-29T17:00:00.000Z";
  const make = (id: string, name: string, kind: Account["kind"], balance: number): Account => ({ id, name, kind, balance, balanceDate: TODAY, balanceAt: at });
  const owing = { ...emptyFinance(), accounts: [make("check", "Main Checking", "checking", 36100), make("save", "Rainy day", "savings", 5000), make("sam", "Sam loan", "debt", -10000), make("visa", "Visa", "credit", -10000)] };
  it.each(["paid 10 to Sam", "paid Sam 10", "I paid 10 towards Sam loan", "10 payment to Sam", "paid 10 on my loan", "$10 toward Sam", "Sam payment 10"])("%s", (line) => {
    expect(parseQuick(owing, line, TODAY)).toMatchObject({ tx: { type: "transfer", cents: 1000, accountId: "check", toAccountId: "sam" }, summary: "Paid $10.00 to Sam loan · from Main Checking · $90.00 left" });
  });
  it("brings the debt down without counting as spending", () => {
    const paid = parseQuick(owing, "paid 10 to Sam", TODAY) as { tx: Transaction };
    const after = { ...owing, transactions: [{ ...paid.tx, postedAt: "2026-12-29T18:00:00.000Z" }] };
    expect(shownBalance(after, owing.accounts[2], TODAY)).toMatchObject({ cents: 9000, owed: true });
    expect(shownBalance(after, owing.accounts[0], TODAY).cents).toBe(35100);
    expect(spendingSlices(after, "2026-12")).toEqual([]);
  });
  it("pays a card, from anywhere", () => {
    expect(parseQuick(owing, "payment 10 to visa", TODAY)).toMatchObject({ tx: { type: "transfer", toAccountId: "visa" } });
    expect(parseQuick(owing, "paid off visa 100 from Rainy day", TODAY)).toMatchObject({ tx: { accountId: "save", toAccountId: "visa" }, summary: "Paid $100.00 to Visa · from Rainy day · all paid off" });
  });
  it("still spends when it's spending", () => {
    expect(parseQuick(owing, "paid 10 for lunch on visa", TODAY)).toMatchObject({ tx: { type: "expense", cents: -1000, accountId: "visa" } });
    expect(parseQuick(owing, "paid 10 to the barber", TODAY)).toMatchObject({ tx: { type: "expense", accountId: "check" } });
    expect(parseQuick(owing, "Sam paid me 10", TODAY)).toMatchObject({ tx: { type: "income", cents: 1000 } });
    expect(parseQuick(owing, "got paid 500", TODAY)).toMatchObject({ tx: { type: "income" } });
  });
});
