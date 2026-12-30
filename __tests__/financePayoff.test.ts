import { applyPatch, billsDue, dropRecord, firstDays, normalizeFinance, overview, payBill, payBillForm, paymentFor, payoff, planFor, planLine, planProgress, putRecord, readPlan, safeToSpend, savePlan, startPlan, type FinanceData, type FinancePatch, type PlanDraft, type Transaction } from "@/lib/finance";
import { planMoneyAlerts } from "../lifeos-mobile/src/lib/notifications/money";

const today = "2026-12-30"; // Wednesday
const now = "2026-12-30T15:00:00.000Z";
const raw = (more: object = {}) => ({
  accounts: {
    chk: { name: "Checking", kind: "checking", balance: 100000, balanceDate: "2026-12-20", balanceAt: "2026-12-20T12:00:00.000Z" },
    sam: { name: "Sam", kind: "debt", balance: -50000, balanceDate: "2026-12-20", balanceAt: "2026-12-20T12:00:00.000Z" },
  },
  settings: { payday: { date: "2027-01-01", repeat: "weekly" } },
  ...more,
});
type Box = { raw: object; data: FinanceData };
const box = (from: object): Box => ({ raw: from, data: normalizeFinance(from) });
const run = (from: Box, patch: FinancePatch) => box(applyPatch(from.raw, patch));
const sam = (from: Box) => from.data.accounts.find((item) => item.id === "sam")!;
const draft = (more: Partial<PlanDraft> = {}): PlanDraft => ({ by: "amount", amount: 6000, month: "2027-03", repeat: "weekly", first: "2027-01-01", rate: 0, ...more });
const planned = (more: Partial<PlanDraft> = {}, from = box(raw())) => run(from, savePlan(from.data, sam(from), draft(more), today, now));
const send = (id: string, cents: number, date: string, more: Partial<Transaction> = {}) => putRecord("transactions", { id, type: "transfer", cents, accountId: "chk", toAccountId: "sam", date, description: "x", status: "posted", postedAt: `${date}T18:00:00.000Z`, source: "manual", ...more } as Transaction);
const due = (from: Box, before = "2027-12-31", day = today) => billsDue(from.data, before, day).map((item) => [item.date, item.bill.cents]);
const progress = (from: Box, day = today) => planProgress(from.data, planFor(from.data, "sam")!, day);

test("$500 at $60 a week is 9 payments, and the last is what's left", () => {
  const read = readPlan(box(raw()).data, sam(box(raw())), draft(), today);
  expect(read.result).toEqual({ finish: "2027-02-26", count: 9, last: 2000, interest: 0 });
  const plan = planned();
  expect(due(plan)).toHaveLength(9);
  expect(due(plan).at(-1)).toEqual(["2027-02-26", 2000]);
  expect(planLine(progress(plan), (day) => day)).toBe("Done 2027-02-26 · 9 payments to go");
});
test("by a month: the smallest whole-dollar payment that makes it", () => {
  const read = readPlan(box(raw()).data, sam(box(raw())), draft({ by: "date", month: "2027-03" }), today);
  expect(read.cents).toBe(3900); // 13 Fridays
  expect(read.result!.finish <= "2027-03-31").toBe(true);
  expect(readPlan(box(raw()).data, sam(box(raw())), draft({ by: "date", month: "2026-12" }), today).stuck).toMatch(/Pick a later month/);
});
test("interest makes it longer, and too little never ends", () => {
  const months = Array.from({ length: 400 }, (_, index) => `${2027 + Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}-15`);
  const plain = payoff(100000, 5000, months, today)!;
  const card = payoff(100000, 5000, months, today, 24)!;
  expect(plain.count).toBe(20);
  expect(card.count).toBeGreaterThan(24);
  expect(card.interest).toBeGreaterThan(20000);
  expect(payoff(100000, 1500, months, today, 24)).toBeNull();
  const best = paymentFor(100000, months.slice(0, 12), today, 24)!;
  expect(payoff(100000, best, months.slice(0, 12), today, 24)).not.toBeNull();
  expect(payoff(100000, best - 100, months.slice(0, 12), today, 24)).toBeNull();
});
test("a payment logged any way covers the next one, once", () => {
  const plan = planned();
  const tapped = run(plan, send("t", 6000, "2027-01-01"));
  expect(due(tapped, "2028-01-01", "2027-01-01")[0]).toEqual(["2027-01-08", 6000]);
  const bill = billsDue(plan.data, "2027-01-02", today)[0].bill;
  const marked = run(plan, payBill(bill, "2027-01-01", { accountId: "chk", cents: 6000, date: today }, "2026-12-30T16:00:00.000Z"));
  expect(due(marked)[0]).toEqual(["2027-01-08", 6000]);
  expect(due(marked)).toHaveLength(8);
  const balance = run(plan, { "accounts/sam/balance": -44000, "accounts/sam/balanceDate": "2027-01-01", "accounts/sam/balanceAt": "2027-01-01T18:00:00.000Z" });
  expect(due(balance, "2028-01-01", "2027-01-01")[0]).toEqual(["2027-01-08", 6000]);
  expect(due(run(tapped, dropRecord("transactions", "t")), "2028-01-01", "2027-01-01")[0]).toEqual(["2027-01-01", 6000]);
});
test("half a payment leaves the other half, extra gets you ahead, pending counts", () => {
  const plan = planned();
  expect(due(run(plan, send("h", 2500, "2027-01-01")), "2028-01-01", "2027-01-01")[0]).toEqual(["2027-01-01", 3500]);
  expect(due(run(plan, send("e", 15000, "2027-01-01")), "2028-01-01", "2027-01-01")[0]).toEqual(["2027-01-15", 3000]);
  expect(due(run(plan, send("p", 6000, "2027-01-01", { status: "pending" })), "2028-01-01", "2027-01-01")[0]).toEqual(["2027-01-08", 6000]);
});
test("missing one says so, and it isn't the end of the world", () => {
  const late = progress(planned(), "2027-01-09");
  expect(late.late).toBe(12000);
  expect(planLine(late, (day) => day)).toBe("$120.00 behind. Pay what you can and keep going.");
});
test("it ends itself at zero, and holds nothing more", () => {
  const done = run(planned(), send("all", 50000, "2027-01-02"));
  expect(due(done, "2030-01-01", "2027-01-03")).toEqual([]);
  expect(progress(done, "2027-01-03")).toMatchObject({ done: true, share: 1 });
});
test("borrowing more stretches it instead of breaking it", () => {
  const more = run(planned(), putRecord("transactions", { id: "b", type: "transfer", cents: 10000, accountId: "sam", toAccountId: "chk", date: "2026-12-31", description: "x", status: "posted", postedAt: "2026-12-31T12:00:00.000Z", source: "manual" } as Transaction));
  expect(due(more, "2028-01-01", "2026-12-31").reduce((sum, [, cents]) => sum + (cents as number), 0)).toBe(60000);
});
test("changing the plan keeps how far you've come", () => {
  const paid = run(planned(), send("t", 20000, "2027-01-01"));
  const again = run(paid, savePlan(paid.data, sam(paid), draft({ amount: 10000, first: "2027-01-08" }), "2027-01-02", "2027-01-02T12:00:00.000Z"));
  expect(again.data.bills).toHaveLength(1);
  expect(progress(again, "2027-01-02")).toMatchObject({ paid: 20000, total: 50000, count: 3 });
  expect(startPlan(again.data, sam(again), "2027-01-02")).toMatchObject({ amount: 10000, first: "2027-01-08", repeat: "weekly" });
});
test("it's held back from safe to spend, takes over the old bill, and reminds you", () => {
  const old = box(raw({ bills: { b: { name: "Sam", cents: 4000, due: "2027-01-01", repeat: "monthly", toAccountId: "sam" } } }));
  expect(readPlan(old.data, sam(old), draft(), today).replaces).toHaveLength(1);
  const plan = planned({ first: "2026-12-31" }, old);
  expect(plan.data.bills.filter((bill) => !bill.archived)).toHaveLength(1);
  expect(safeToSpend(plan.data, today).lines).toMatchObject([{ key: "bills", cents: 6000 }]);
  expect(overview(plan.data, today).upcoming).toHaveLength(5);
  expect(planMoneyAlerts(plan.data, today, false).some((item) => /Sam payoff is due/.test(item.body))).toBe(true);
});
test("paying it from the bill needs no extra question", () => {
  const plan = planned();
  const { bill, date } = billsDue(plan.data, "2027-01-02", today)[0];
  const form = payBillForm(plan.data, today, bill, date);
  expect(form.fields.find((field) => field.key === "how")!.show!(form.initial)).toBe(false);
  expect(form.initial.amount).toBe("60.00");
});
test("starts on your next payday, and is honest about your pay", () => {
  const from = box(raw({ transactions: { a: { type: "income", cents: 30000, accountId: "chk", date: "2026-12-18", description: "x", status: "posted", postedAt: now, source: "manual" }, b: { type: "income", cents: 30000, accountId: "chk", date: "2026-12-25", description: "x", status: "posted", postedAt: now, source: "manual" } } }));
  expect(firstDays(from.data, "weekly", today)).toEqual(["2027-01-01", "2027-01-08", "2027-01-15", "2027-01-22"]);
  expect(startPlan(from.data, sam(from), today)).toMatchObject({ first: "2027-01-01", repeat: "weekly" });
  expect(readPlan(from.data, sam(from), draft(), today).honest).toBe("About 20% of your usual pay.");
  expect(readPlan(from.data, sam(from), draft({ amount: 20000 }), today).honest).toMatch(/over half/);
  expect(firstDays(box(raw({ settings: {} })).data, "monthly", today)[0]).toBe("2027-01-30");
});
