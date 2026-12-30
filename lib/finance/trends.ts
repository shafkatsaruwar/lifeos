import { addDays, addMonths, daysBetween, daysInMonth, monthOf, monthStart } from "./days";
import { categoryIcon } from "./look";
import { formatMoney } from "./money";
import type { FinanceData, Transaction } from "./types";

/**
 * Plain, blunt facts about spending. No AI and no guessing: a line only shows when there's enough
 * history to back it up, and it carries the entries it came from.
 */
export type Talk = { id: string; tone: "bad" | "good" | "plain"; text: string; detail?: string; /** The same thing with no amounts, for a notification. */ buzz: string; txs: Transaction[] };

/** Not ours to judge. */
const PRIVATE = /zaka|sada[qk]|charit|donat|masjid|mosque|church|temple|tithe|parent|family|gift|medic|doctor|pharmac|hospital|dentist|clinic|therap/i;
export const isPrivateName = (name: string) => PRIVATE.test(name) || ["health", "family"].includes(categoryIcon(name));
const FORGOT = "Forgot this one";
/** Bank clutter in front of the real name. */
const CLUTTER = /\b(sq|tst|pos|debit|credit|card|checkcard|purchase|payment|recurring|visa|the)\b/g;

const dollars = (cents: number) => formatMoney(Math.round(cents / 100) * 100, true);
const total = (txs: Transaction[]) => 0 - txs.reduce((sum, tx) => sum + tx.cents, 0);
const times = (count: number) => (count === 1 ? "once" : count === 2 ? "twice" : `${count} times`);

/** "DUNKIN #3412 MALDEN MA" and "Dunkin" are the same place. */
function placeOf(description: string): string {
  const words = description.toLowerCase().replace(/['’]/g, "").replace(/[^a-z]+/g, " ").replace(CLUTTER, " ").split(" ").filter((word) => word.length > 2);
  return (words[0]?.length >= 6 ? words.slice(0, 1) : words.slice(0, 2)).join(" ");
}
const title = (text: string) => text.replace(/\b[a-z]/g, (letter) => letter.toUpperCase());

export type Trends = { talk: Talk[]; months: { month: string; cents: number }[] };

export function readTrends(data: FinanceData, today: string): Trends {
  const bills = new Set(data.bills.flatMap((bill) => Object.values(bill.paid ?? {})));
  const spending = data.transactions.filter((tx) => tx.type === "expense" && tx.date <= today);
  if (!spending.length) return { talk: [], months: [] };
  const first = spending.reduce((day, tx) => (tx.date < day ? tx.date : day), today);
  const categories = new Map(data.categories.map((category) => [category.id, category]));
  const nameOf = (tx: Transaction) => categories.get(tx.categoryId ?? "")?.name ?? "";
  const between = (from: string, to: string, list: Transaction[]) => list.filter((tx) => tx.date >= from && tx.date <= to);
  /** Daily choices: no bills, nothing private. */
  const choices = spending.filter((tx) => !bills.has(tx.id) && !isPrivateName(nameOf(tx)) && !isPrivateName(tx.description));

  const month = monthOf(today);
  const start = monthStart(month);
  const day = Number(today.slice(8));
  const left = daysInMonth(month) - day;
  const sinceFirst = between(start, today, spending);
  const lastStart = addMonths(start, -1);
  // The same stretch of last month, if it was really being logged by then.
  const lastEnd = addDays(lastStart, Math.min(day, daysInMonth(monthOf(lastStart))) - 1);
  const hasLastMonth = first <= addDays(lastStart, 6);
  const found: (Talk & { weight: number })[] = [];
  const seen = new Set<string>();

  const income = data.transactions.filter((tx) => tx.type === "income" && tx.date >= start && tx.date <= today && tx.status === "posted").reduce((sum, tx) => sum + tx.cents, 0);
  const spent = total(sinceFirst);
  if (income > 0 && first <= addDays(start, 3) && spent - income >= 1000) {
    found.push({ id: "income", tone: "bad", weight: (spent - income) * 3, buzz: "You're spending more than you make this month.", text: `You spent ${dollars(spent - income)} more than you made this month.`, detail: `${dollars(income)} in, ${dollars(spent)} out.`, txs: [...sinceFirst].sort((a, b) => a.cents - b.cents) });
  }

  for (const category of data.categories) {
    if (category.archived || isPrivateName(category.name)) continue;
    const now = sinceFirst.filter((tx) => tx.categoryId === category.id);
    const cents = total(now);
    if (category.budget > 0 && cents > category.budget) {
      seen.add(category.id);
      found.push({ id: `over-${category.id}`, tone: "bad", weight: (cents - category.budget) * 3, buzz: `${category.name} blew its budget.`, text: `${category.name} is ${dollars(cents - category.budget)} over budget${left ? `, with ${left} ${left === 1 ? "day" : "days"} to go` : ""}.`, detail: `You said ${dollars(category.budget)}. You spent ${dollars(cents)}.`, txs: now });
    } else if (category.budget > 0 && cents >= category.budget * 0.8 && left >= 7) {
      seen.add(category.id);
      found.push({ id: `near-${category.id}`, tone: "bad", weight: cents, buzz: `${category.name} is almost out of budget.`, text: `${category.name} is almost gone. ${dollars(category.budget - cents)} has to last ${left} days.`, txs: now });
    }
    if (!hasLastMonth || seen.has(category.id)) continue;
    const before = total(between(lastStart, lastEnd, spending).filter((tx) => tx.categoryId === category.id));
    const change = cents - before;
    if (before <= 0 || Math.abs(change) < 1500 || Math.abs(change) < before * 0.25) continue;
    seen.add(category.id);
    found.push({
      id: `trend-${category.id}`,
      tone: change > 0 ? "bad" : "good",
      weight: Math.abs(change) * (change > 0 ? 2 : 1),
      buzz: change > 0 ? `${category.name} is way up from last month.` : `${category.name} is down from last month. Nice.`,
      text: change > 0 ? `${category.name}: ${dollars(cents)} already. That's ${dollars(change)} more than this time last month.` : `${category.name} is down ${dollars(-change)} from this time last month. Keep it there.`,
      detail: `${dollars(before)} then, ${dollars(cents)} now.`,
      txs: now,
    });
  }

  // The same place, over and over. Groceries and other essentials don't count.
  const places = new Map<string, Transaction[]>();
  for (const tx of between(addDays(today, -29), today, choices)) {
    const place = placeOf(tx.description);
    if (!place || tx.cents >= 0 || tx.description === FORGOT || tx.description === "Spending" || tx.description === nameOf(tx) || categories.get(tx.categoryId ?? "")?.essential) continue;
    places.set(place, [...(places.get(place) ?? []), tx]);
  }
  for (const [place, txs] of places) {
    const cents = total(txs);
    if (txs.length < 4 || cents < 1500) continue;
    found.push({ id: `place-${place}`, tone: "bad", weight: cents * 1.5, buzz: `${title(place)} got you ${times(txs.length)} in 30 days.`, text: `${title(place)} got you ${times(txs.length)} in 30 days. ${dollars(cents)}.`, detail: first <= addDays(today, -29) ? `Keep that up and it's about ${dollars(Math.round((cents * 365) / 30 / 1000) * 1000)} a year.` : undefined, txs });
  }

  const forgot = sinceFirst.filter((tx) => tx.description === FORGOT);
  if (total(forgot) >= 500) found.push({ id: "forgot", tone: "bad", weight: total(forgot) * 2, buzz: "Some money vanished this month. Any idea where?", text: `${dollars(total(forgot))} vanished this month, and you couldn't say where.`, txs: forgot });

  if (first <= addDays(today, -34)) {
    const week = between(addDays(today, -6), today, choices);
    const usual = total(between(addDays(today, -34), addDays(today, -7), choices)) / 4;
    const change = total(week) - usual;
    if (usual > 0 && Math.abs(change) >= 2000 && Math.abs(change) >= usual * 0.25) {
      found.push({ id: "week", tone: change > 0 ? "bad" : "good", weight: Math.abs(change) * (change > 0 ? 2 : 1), buzz: change > 0 ? "This week cost you more than usual." : "Quiet week for your wallet. Nice.", text: change > 0 ? `These 7 days cost you ${dollars(total(week))}. Your normal is ${dollars(usual)}.` : `Quiet week. ${dollars(total(week))}, and your normal is ${dollars(usual)}.`, detail: "Bills not counted.", txs: week });
    }
  }

  const big = between(start, today, choices).filter((tx) => tx.description !== FORGOT).sort((a, b) => a.cents - b.cents)[0];
  if (big && -big.cents >= 5000) found.push({ id: "big", tone: "plain", weight: -big.cents / 2, buzz: `Your biggest hit this month: ${big.description}.`, text: `Your biggest hit this month: ${dollars(-big.cents)}, ${big.description}.`, txs: [big] });

  const rank = { bad: 0, plain: 1, good: 1 };
  const talk = found.sort((a, b) => rank[a.tone] - rank[b.tone] || b.weight - a.weight).map(({ weight: _, ...line }) => line);
  // The first three always have the place that gets you most and one good thing, if there are any.
  const lift = (at: number, to: number) => at > to && talk.splice(to, 0, ...talk.splice(at, 1));
  lift(talk.findIndex((line) => line.id.startsWith("place-")), 1);
  lift(talk.findIndex((line) => line.tone === "good"), 2);

  const count = Math.min(6, 1 + monthsApart(first, today));
  const months = Array.from({ length: count }, (_, index) => {
    const key = monthOf(addMonths(start, index - count + 1));
    return { month: key, cents: Math.max(0, total(spending.filter((tx) => monthOf(tx.date) === key))) };
  });
  return { talk, months };
}

const monthsApart = (from: string, to: string) => (Number(to.slice(0, 4)) - Number(from.slice(0, 4))) * 12 + Number(to.slice(5, 7)) - Number(from.slice(5, 7));

/** What to say when there's nothing to say yet. */
export function quietReason(data: FinanceData, today: string): string {
  const days = data.transactions.filter((tx) => tx.type === "expense" && tx.date <= today).map((tx) => tx.date).sort();
  if (!days.length) return "I've got nothing on you yet. Log some spending, or import a statement and I'll start talking right away.";
  return daysBetween(days[0], today) < 14 ? "Too early to judge you. Give me a couple of weeks, or import a statement and I'll catch up." : "Nothing to call out. Your spending looks normal.";
}
