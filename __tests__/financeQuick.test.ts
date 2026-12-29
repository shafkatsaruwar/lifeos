import { emptyFinance, parseQuick, type Account, type FinanceData } from "../lib/finance";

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
