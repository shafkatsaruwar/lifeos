import { addDays, emptyFinance, quietReason, readTrends, type FinanceData, type Transaction } from "../lib/finance";

const TODAY = "2026-12-20";
let next = 0;
const spend = (date: string, dollars: number, description: string, categoryId?: string): Transaction => ({ id: `t${(next += 1)}`, type: "expense", cents: -dollars * 100, date, description, categoryId, accountId: "c", status: "posted", postedAt: `${date}T12:00:00.000Z`, source: "manual" });
const cat = (id: string, name: string, essential = false, budget = 0) => ({ id, name, essential, budget });
const make = (transactions: Transaction[], more: Partial<FinanceData> = {}): FinanceData => ({ ...emptyFinance(), transactions, categories: [cat("eat", "Eating out"), cat("food", "Food", true), cat("fun", "Fun")], ...more });
const lines = (data: FinanceData, today = TODAY) => readTrends(data, today).talk.map((line) => line.text);
const old = spend("2026-11-01", 5, "Old thing", "food");

it("compares with the same stretch of last month, and only when it was logged", () => {
  const now = [spend("2026-12-05", 84, "Thai place", "eat")];
  const then = [spend("2026-11-10", 34, "Pizza", "eat"), spend("2026-11-25", 500, "After the 20th", "eat")];
  expect(lines(make([old, ...then, ...now]))).toContain("Eating out: $84 already. That's $50 more than this time last month.");
  // Started mid November: not a fair fight.
  expect(lines(make([...then, ...now])).join()).not.toMatch(/last month/);
  expect(lines(make([old, spend("2026-11-10", 90, "Pizza", "eat"), spend("2026-12-05", 40, "Pizza", "eat")]))).toContain("Eating out is down $50 from this time last month. Keep it there.");
});

it("counts how often the same place gets you", () => {
  const names = ["DUNKIN #3412 MALDEN MA", "Dunkin", "SQ *DUNKIN 88", "dunkin'", "Dunkin"];
  const data = make([old, ...names.map((name, index) => spend(addDays(TODAY, -index * 2), 6, name, "eat"))]);
  const line = readTrends(data, TODAY).talk.find((item) => item.id === "place-dunkin");
  expect(line).toMatchObject({ text: "Dunkin got you 5 times in 30 days. $30.", detail: "Keep that up and it's about $370 a year." });
  expect(line?.txs).toHaveLength(5);
  expect(line?.buzz).toBe("Dunkin got you 5 times in 30 days.");
  expect(lines(make(names.map((_, index) => spend(addDays(TODAY, -index), 20, "Market Basket", "food")))).join()).not.toMatch(/Market/);
});

it("calls out budgets, missing money and spending more than you made", () => {
  const data = make([spend("2026-12-01", 70, "Games", "fun"), spend("2026-12-02", 23, "Forgot this one")], { categories: [cat("fun", "Fun", false, 5000)] });
  const paid = { ...spend("2026-12-03", 0, "Money in"), type: "income" as const, cents: 5000 };
  expect(lines({ ...data, transactions: [...data.transactions, paid] })).toEqual([
    "You spent $43 more than you made this month.",
    "Fun is $20 over budget, with 11 days to go.",
    "$23 vanished this month, and you couldn't say where.",
    "Your biggest hit this month: $70, Games.",
  ]);
  expect(readTrends({ ...data, transactions: [...data.transactions, paid] }, TODAY).talk.map((line) => line.buzz).join()).not.toMatch(/\$|\d/);
  expect(lines(make([spend("2026-12-01", 45, "Games", "fun")], { categories: [cat("fun", "Fun", false, 5000)] }))).toEqual(["Fun is almost gone. $5 has to last 11 days."]);
});

it("compares this week with a normal one, without bills", () => {
  const weeks = [7, 14, 21, 28].map((back) => spend(addDays(TODAY, -back), 50, "Stuff"));
  const rent = spend(TODAY, 400, "Rent");
  const data = make([spend("2026-11-01", 5, "Old"), ...weeks, spend(TODAY, 120, "Shoes"), rent], { bills: [{ id: "b", name: "Rent", cents: 40000, due: TODAY, repeat: "monthly", paid: { [TODAY]: rent.id } }] });
  expect(lines(data)).toContain("These 7 days cost you $120. Your normal is $50.");
  expect(lines(data).join()).not.toMatch(/Rent/);
});

it("stays out of health, family and giving", () => {
  const data = make(
    [old, ...["Zakat", "Masjid donation", "CVS Pharmacy", "Gift for mom"].flatMap((name) => [0, 1, 2, 3].map((back) => spend(addDays(TODAY, -back), 60, name))), spend("2026-11-05", 10, "Copay", "h"), spend("2026-12-05", 200, "Copay", "h")],
    { categories: [cat("h", "Health", true, 5000)] },
  );
  expect(lines(data).filter((line) => !/^These 7 days/.test(line))).toEqual([]);
});

it("has something to say when there's nothing to say", () => {
  expect(readTrends(emptyFinance(), TODAY)).toEqual({ talk: [], months: [] });
  expect(quietReason(emptyFinance(), TODAY)).toMatch(/nothing on you yet/);
  expect(quietReason(make([spend(TODAY, 5, "Tea")]), TODAY)).toMatch(/Too early/);
  expect(readTrends(make([old, spend(TODAY, 20, "Tea")]), TODAY).months).toEqual([{ month: "2026-11", cents: 500 }, { month: "2026-12", cents: 2000 }]);
});
