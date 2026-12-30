import type { Seed } from "../careerField";
import { addDays, billsDue, formatMoney, nextPayday, readTrends, type FinanceData } from "../finance";
import type { PlannedNotification } from "./types";

export const MONEY_PREFIX = "money:";
export const CAREER_PREFIX = "career:";
const AHEAD_DAYS = 14;
const MOST = 12;
/** A money line can go stale. Past this, the alert just says there's something to read. */
const FRESH_DAYS = 3;
const MORNING = 9;
const EVENING = 18;

const at = (day: string, hour: number) => new Date(`${day}T${String(hour).padStart(2, "0")}:00:00`);
const and = (names: string[]) => (names.length < 3 ? names.join(" and ") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

/**
 * Bills, payday and one line on Sunday. Never an amount unless `details` is on,
 * and with a PIN on Finance, no names either.
 */
export function planMoneyAlerts(data: FinanceData, today: string, details: boolean): PlannedNotification[] {
  const hush = Boolean(data.settings.lock) && !details;
  const alert = (id: string, day: string, hour: number, title: string, body: string): PlannedNotification => ({
    id: `${MONEY_PREFIX}${id}:${day}`, title, body, fireAt: at(day, hour), payload: { category: "money", targetId: day },
  });
  const planned: PlannedNotification[] = [];

  const byDay = new Map<string, string[]>();
  for (const { bill, date, overdue } of billsDue(data, addDays(today, AHEAD_DAYS + 1), today)) {
    if (!overdue) byDay.set(date, [...(byDay.get(date) ?? []), details ? `${bill.name} (${formatMoney(bill.cents, true)})` : bill.name]);
  }
  for (const [day, names] of byDay) {
    const what = hush ? (names.length === 1 ? "A bill" : `${names.length} bills`) : and(names);
    const verb = names.length === 1 ? "is" : "are";
    planned.push(alert("bill-eve", addDays(day, -1), EVENING, "Due tomorrow", `${what} ${verb} due tomorrow.`));
    planned.push(alert("bill", day, MORNING, "Due today", `${what} ${verb} due today. Paid already? Mark it off.`));
  }

  const payday = nextPayday(data, addDays(today, -1));
  if (payday && payday <= addDays(today, AHEAD_DAYS)) planned.push(alert("payday", payday, MORNING, "Payday", "Log it before it disappears."));

  if (data.transactions.some((tx) => tx.type === "expense")) {
    const sunday = addDays(today, (7 - new Date(`${today}T12:00:00Z`).getUTCDay()) % 7);
    const line = readTrends(data, today).talk[0];
    const fresh = sunday <= addDays(today, FRESH_DAYS);
    planned.push(alert("talk", sunday, EVENING, "Real talk", line && fresh && !hush ? (details ? line.text : line.buzz) : "Your week in money is ready. You might not like it."));
    planned.push(alert("talk", addDays(sunday, 7), EVENING, "Real talk", "Your week in money is ready. You might not like it."));
  }
  return planned.sort((a, b) => a.fireAt.getTime() - b.fireAt.getTime()).slice(0, MOST);
}

/** Reminders set on applications, the morning they're due. */
export function planCareerAlerts(seeds: Seed[], today: string): PlannedNotification[] {
  return seeds
    .filter((seed) => seed.due && seed.due >= today && ["growing", "fresh", "quiet", "saved"].includes(seed.group))
    .sort((a, b) => a.due!.localeCompare(b.due!))
    .slice(0, MOST)
    .map((seed) => ({
      id: `${CAREER_PREFIX}${seed.id}`,
      title: seed.next ?? "Follow up",
      body: [seed.company, seed.title].filter(Boolean).join(", "),
      fireAt: at(seed.due!, MORNING),
      payload: { category: "career", targetId: seed.id },
    }));
}
