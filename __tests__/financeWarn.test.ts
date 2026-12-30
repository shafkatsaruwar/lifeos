import { normalizeFinance, oneLine, overBudget, readTap, transactionForm, type FinanceData, type Transaction } from "@/lib/finance";

const today = "2026-12-30";
const at = `${today}T12:00:00.000Z`;
const tx = (id: string, cents: number, categoryId?: string, more: Partial<Transaction> = {}): Transaction => ({ id, type: "expense", cents: -cents, accountId: "chk", categoryId, date: today, description: "x", status: "posted", postedAt: at, source: "manual", ...more });
const make = (list: Transaction[] = [], balance = 500000, bills: Record<string, unknown> = {}): FinanceData =>
  normalizeFinance({
    accounts: { chk: { name: "Checking", kind: "checking", balance, balanceDate: "2026-12-01", balanceAt: "2026-12-01T12:00:00.000Z" }, sam: { name: "Sam", kind: "debt", balance: -90000, balanceDate: "2026-12-01", balanceAt: "2026-12-01T12:00:00.000Z" } },
    categories: { fun: { name: "Fun", budget: 10000, essential: false }, food: { name: "Groceries", budget: 10000, essential: true }, meds: { name: "Pharmacy", budget: 1000, essential: false }, free: { name: "Stuff", budget: 0, essential: false } },
    bills,
    transactions: Object.fromEntries(list.map((item) => [item.id, item])),
  });
const rent = { rent: { name: "Rent", cents: 50000, due: "2027-01-01", repeat: "monthly" } };

test("quiet up to the last cent of the budget, then speaks up", () => {
  expect(overBudget(make([tx("a", 9000, "fun")]), tx("b", 1000, "fun"), today)).toBeNull();
  expect(overBudget(make([tx("a", 9000, "fun")]), tx("b", 2800, "fun"), today)).toMatchObject({ level: "gentle", detail: "That puts Fun $18.00 over its $100 budget." });
});
test("gets firmer each time, and never says the same thing twice in a row", () => {
  const list: Transaction[] = [tx("a", 10000, "fun")];
  const said = [];
  for (const id of ["b", "c", "d", "e"]) {
    const next = tx(id, 100, "fun");
    said.push(overBudget(make(list), next, today)!);
    list.push(next);
  }
  expect(said.map((item) => item.level)).toEqual(["gentle", "firm", "severe", "severe"]);
  expect(said[1].detail).toContain("Second time this month.");
  expect(new Set(said.map((item) => item.title)).size).toBe(4);
});
test("no teasing over groceries or medicine, however often", () => {
  const list = ["1", "2", "3"].flatMap((id) => [tx(`f${id}`, 9000, "food"), tx(`m${id}`, 900, "meds")]);
  for (const id of ["food", "meds"]) expect(overBudget(make(list), tx("z", 500, id), today)).toMatchObject({ level: "gentle", title: "Heads up, over budget" });
});
test("no budget, no category, refunds and income stay quiet when there's plenty", () => {
  expect(overBudget(make(), tx("b", 20000, "free"), today)).toBeNull();
  expect(overBudget(make(), tx("b", 20000), today)).toBeNull();
  expect(overBudget(make([tx("a", 20000, "fun")]), tx("b", -500, "fun"), today)).toBeNull();
  expect(overBudget(make([tx("a", 20000, "fun")]), tx("b", 500, "fun", { date: "2026-11-30" }), today)).toBeNull();
});
test("without a budget it still guards the rent, for spending and for paying someone back", () => {
  const data = make([], 60000, rent);
  const groceries = 10000; // held back for essentials
  expect(overBudget(data, tx("b", 1000, "free"), today)?.detail).toMatch(/Rent\.$/);
  expect(overBudget(make([], 200000, rent), tx("b", groceries, "free"), today)).toBeNull();
  expect(overBudget(make([], 90000, rent), tx("b", -60000, undefined, { type: "transfer", toAccountId: "sam" }), today)).toMatchObject({ title: "You can, but that money has a job" });
});
test("renaming or shrinking an old entry isn't nagged, growing it is", () => {
  const data = make([tx("a", 20000, "fun")]);
  expect(overBudget(data, tx("a", 20000, "fun", { description: "Renamed" }), today)).toBeNull();
  expect(overBudget(data, tx("a", 15000, "fun"), today)).toBeNull();
  expect(overBudget(data, tx("a", 25000, "fun"), today)).not.toBeNull();
});
test("the form warns but still hands over the entry, and the pad shows what's left", () => {
  const data = make([tx("a", 9000, "fun")]);
  const form = transactionForm(data, today);
  expect(form.submit({ ...form.initial, amount: "50", categoryId: "fun" })).toMatchObject({ patch: expect.anything(), warning: { level: "gentle" } });
  expect(form.submit({ ...form.initial, amount: "5", categoryId: "fun" })).toMatchObject({ warning: undefined });
  const after = (amount: string) => readTap(data, { kind: "spent", amount, categoryId: "fun", day: today }, today).after;
  expect([after("4"), after("50")]).toEqual(["Leaves $6.00 of your Fun budget", "$40.00 over your Fun budget"]);
});
test("reads cleanly on one line, question or not", () => {
  expect(oneLine({ title: "Again?", detail: "x" })).toBe("Again? x");
  expect(oneLine({ title: "Hold up", detail: "x" })).toBe("Hold up. x");
});
