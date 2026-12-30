import { applyPatch, debtForm, emptyFinance, normalizeFinance, pressKey, putRecord, readTap, shownBalance, spendingSlices, typedMoney, type Account, type FinanceData, type Tap } from "../lib/finance";

const TODAY = "2026-12-29";
const make = (id: string, name: string, kind: Account["kind"], balance: number): Account => ({ id, name, kind, balance, balanceDate: TODAY, balanceAt: "2026-12-29T10:00:00.000Z" });
const sam = make("sam", "Sam", "debt", -10000);
const data = (...more: Account[]): FinanceData => ({ ...emptyFinance(), accounts: [make("check", "Main Checking", "checking", 36100), ...more], categories: [{ id: "food", name: "Food", essential: true, budget: 0 }] });
const tap = (more: Partial<Tap>): Tap => ({ kind: "spent", amount: "10", day: TODAY, ...more });
beforeAll(() => jest.useFakeTimers({ now: new Date("2026-12-29T20:00:00.000Z") }));
afterAll(() => jest.useRealTimers());

it("types money like a number pad", () => {
  const type = (keys: string[]) => keys.reduce(pressKey, "");
  expect(type(["1", "2", ".", "5", "0", "9"])).toBe("12.50");
  expect(type(["0", "0", "7"])).toBe("7");
  expect(type([".", ".", "5"])).toBe("0.5");
  expect(type(["1", "back", "back"])).toBe("");
  expect(type("12345678".split(""))).toBe("123456");
  expect(["", "0.", "1234.5"].map(typedMoney)).toEqual(["$0", "$0.", "$1,234.5"]);
});

it("pays down $10 of a $100 debt", () => {
  const from = data(sam);
  const read = readTap(from, tap({ kind: "paid" }), TODAY);
  expect(read).toMatchObject({ button: "Paid Sam $10", after: "Leaves $90.00", owes: 10000, choices: [{ label: "Sam", note: "$100 left" }] });
  const raw = applyPatch({ accounts: { check: from.accounts[0], sam } }, putRecord("transactions", read.make!()));
  const next = normalizeFinance(raw);
  expect(next.accounts.map((account) => shownBalance(next, account, TODAY).cents).sort()).toEqual([35100, 9000]);
  expect(spendingSlices(next, "2026-12")).toEqual([]);
  expect(readTap(from, tap({ kind: "paid", amount: "100" }), TODAY).after).toBe("That pays it all off");
  expect(readTap(from, tap({ kind: "paid", amount: "120" }), TODAY).after).toBe("$20.00 more than you owe");
});

it("asks for what's missing and nothing else", () => {
  expect(readTap(data(), tap({ kind: "paid" }), TODAY)).toMatchObject({ button: "Add who you owe first", make: null });
  expect(readTap(data(sam, make("visa", "Visa", "credit", -5000)), tap({ kind: "paid" }), TODAY)).toMatchObject({ button: "Pick who you paid", make: null });
  expect(readTap(data(sam), tap({ kind: "paid", amount: "" }), TODAY)).toMatchObject({ button: "Enter an amount", make: null });
  expect(readTap(emptyFinance(), tap({}), TODAY).make).toBeNull();
  // Paid off means there's nobody to pay.
  expect(readTap(data(make("visa", "Visa", "credit", 0)), tap({ kind: "paid" }), TODAY).choices).toEqual([]);
});

it("adds someone you owe in two answers", () => {
  const form = debtForm(data(), TODAY);
  const result = form.submit({ ...form.initial, name: "Sam", balance: "100" });
  const next = normalizeFinance(applyPatch({}, (result as { patch: Parameters<typeof applyPatch>[1] }).patch));
  expect(next.accounts).toMatchObject([{ name: "Sam", kind: "debt", balance: -10000 }]);
  expect(form.submit(form.initial)).toEqual({ error: "Give it a name." });
});

it("logs spending, pay and moves", () => {
  const from = data(make("save", "Savings", "savings", 5000), make("visa", "Visa", "credit", 0));
  expect(readTap(from, tap({ categoryId: "food", accountId: "visa" }), TODAY)).toMatchObject({ button: "Spent $10 on Food" });
  expect(readTap(from, tap({ categoryId: "food", accountId: "visa" }), TODAY).make!()).toMatchObject({ type: "expense", cents: -1000, categoryId: "food", accountId: "visa" });
  expect(readTap(from, tap({ kind: "got", day: "2026-12-28" }), TODAY).make!()).toMatchObject({ type: "income", cents: 1000, accountId: "check", date: "2026-12-28" });
  expect(readTap(from, tap({ kind: "moved" }), TODAY).make!()).toMatchObject({ type: "transfer", accountId: "check", toAccountId: "save" });
  expect(readTap(from, tap({ kind: "moved", accountId: "save" }), TODAY).to?.id).toBe("check");
});
