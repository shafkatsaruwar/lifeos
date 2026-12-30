import { emptyFinance, type FinanceData, type Transaction } from "../lib/finance";
import type { Seed } from "../lifeos-mobile/src/lib/careerField";
import { planCareerAlerts, planMoneyAlerts } from "../lifeos-mobile/src/lib/notifications/money";
import { resolveNotificationPrefs } from "../lifeos-mobile/src/lib/notifications/prefs";

const TODAY = "2026-12-31"; // Thursday
const coffee = (day: string, id: string): Transaction => ({ id, type: "expense", cents: -600, date: day, description: "Dunkin", accountId: "c", status: "posted", postedAt: `${day}T10:00:00Z`, source: "manual" });
const data: FinanceData = {
  ...emptyFinance(),
  transactions: ["2026-12-20", "2026-12-22", "2026-12-24", "2026-12-28"].map((day, index) => coffee(day, `t${index}`)),
  bills: [{ id: "r", name: "Rent", cents: 40000, due: "2027-01-05", repeat: "monthly" }, { id: "p", name: "Phone", cents: 3500, due: "2027-01-05", repeat: "monthly" }, { id: "o", name: "Old", cents: 100, due: "2026-12-01", repeat: "once" }],
  settings: { payday: { date: "2027-01-01", repeat: "weekly" } },
};
const locked = { ...data, settings: { ...data.settings, lock: { salt: "s", hash: "h" } } };
const lines = (from: FinanceData, details = false, today = TODAY) => planMoneyAlerts(from, today, details).map((item) => `${item.id.split(":")[2]} ${item.fireAt.getHours()} ${item.title}: ${item.body}`);

it("plans bills, payday and Sunday, without amounts", () => {
  expect(lines(data)).toEqual([
    "2027-01-01 9 Payday: Log it before it disappears.",
    "2027-01-03 18 Real talk: Dunkin got you 4 times in 30 days.",
    "2027-01-04 18 Due tomorrow: Rent and Phone are due tomorrow.",
    "2027-01-05 9 Due today: Rent and Phone are due today. Paid already? Mark it off.",
    "2027-01-10 18 Real talk: Your week in money is ready. You might not like it.",
  ]);
  expect(lines(data).join()).not.toMatch(/\$/);
});

it("keeps names off the lock screen when Finance has a PIN", () => {
  expect(lines(locked).join()).not.toMatch(/Rent|Phone|Dunkin|\$/);
  expect(lines(locked)[2]).toMatch(/2 bills are due tomorrow/);
  // Only when asked for.
  expect(lines(locked, true).join()).toMatch(/Dunkin got you 4 times in 30 days\. \$24\..*Rent \(\$400\) and Phone \(\$35\) are due tomorrow/);
});

it("doesn't repeat an old line, or bother you with nothing", () => {
  expect(lines(data, false, "2026-12-29").find((line) => line.startsWith("2027-01-03"))).toMatch(/ready/);
  expect(planMoneyAlerts(emptyFinance(), TODAY, true)).toEqual([]);
  expect(lines(data, false, "2027-01-01")[0]).toMatch(/^2027-01-01 9 Payday/);
  const ids = planMoneyAlerts(data, TODAY, false).map((item) => item.id);
  expect(new Set(ids).size).toBe(ids.length);
});

it("buzzes for job reminders on their day", () => {
  const seed = (id: string, more: Partial<Seed>): Seed => ({ id, title: "Help desk", company: "Fidelity", group: "fresh", stageId: "applied", ...more });
  const planned = planCareerAlerts([seed("late", { due: "2027-01-09" }), seed("a", { due: "2027-01-02", next: "Send thank you" }), seed("past", { due: "2026-12-30" }), seed("no", { due: "2027-01-02", group: "no" }), seed("none", {})], TODAY);
  expect(planned.map((item) => [item.id, item.title, item.body])).toEqual([["career:a", "Send thank you", "Fidelity, Help desk"], ["career:late", "Follow up", "Fidelity, Help desk"]]);
  expect(planned[0].fireAt).toEqual(new Date("2027-01-02T09:00:00"));
});

it("never shows money details unless they're turned on", () => {
  expect(resolveNotificationPrefs({} as never)).toMatchObject({ enabled: false, money: true, moneyDetails: false, careers: true });
});
