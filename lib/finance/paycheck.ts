import { isShift } from "../commands/workSpot";
import { expandEventsInRange, type RepeatingEvent } from "../recurrence";
import { addDays, daysBetween, isDay, nextAfter } from "./days";
import type { Form } from "./forms";
import { formatMoney, moneyInput, parseMoney } from "./money";
import type { FinanceSettings } from "./types";

/** What you make, and how your job pays it. */
export type Pay = {
  /** Cents an hour. */
  rate: number;
  /** Days between the last day a check covers and payday. */
  lag: number;
  /** Unpaid minutes for each of LUNCH_SHIFTS. A saved slip for that day wins over these. */
  lunches: number[];
  /** How much of each $100 you keep, in cents, from your last stub. */
  keep?: number;
};
type Payday = NonNullable<FinanceSettings["payday"]>;
type PayEvent = RepeatingEvent & { title: string; source?: string; calendarId?: string; linkedTaskId?: number; shiftBreak?: boolean };
export type PayShift = { id: string; day: string; start: string; end: string; /** Paid minutes. */ minutes: number; /** Unpaid minutes. */ lunch: number };
export type PayPeriod = { payday: string; from: string; to: string };

/** Until a stub says otherwise. Close for an hourly job, but it's a guess. */
export const USUAL_KEEP = 8400;
const WEEK_MINUTES = 40 * 60;
/** Longer shifts get longer lunches. Each one starts at this many hours. */
const LUNCH_SHIFTS = [
  { from: 0, label: "Under 6 hours", usual: 0 },
  { from: 6, label: "6 to under 7 hours", usual: 30 },
  { from: 7, label: "7 to under 10 hours", usual: 45 },
  { from: 10, label: "10 hours or more", usual: 60 },
];
const LUNCHES = [0, 30, 45, 60];
const LUNCH_OPTIONS = LUNCHES.map((minutes) => ({ value: String(minutes), label: minutes === 0 ? "None" : minutes === 60 ? "1 hour" : `${minutes} min` }));
const usualLunch = (pay: Pay, length: number) => pay.lunches[LUNCH_SHIFTS.filter((shift) => length >= shift.from * 60).length - 1];

export const readPay = (raw: any): Pay | undefined =>
  Number.isInteger(raw?.rate) && raw.rate > 0 && Number.isInteger(raw.lag) && raw.lag >= 0 && raw.lag <= 31
    ? { rate: raw.rate, lag: raw.lag, lunches: LUNCH_SHIFTS.map(({ usual }, index) => (LUNCHES.includes(raw.lunches?.[index]) ? raw.lunches[index] : usual)), ...(Number.isInteger(raw.keep) && raw.keep > 0 && raw.keep <= 10000 ? { keep: raw.keep } : {}) }
    : undefined;

/** Most jobs close the week on a Saturday and pay after. */
const usualLag = (payday: string) => new Date(`${payday}T12:00:00Z`).getUTCDay() + 1;

/** The next two checks. The second one is usually for the week you're in now. */
export function payPeriods(payday: Payday, pay: Pay, today: string): PayPeriod[] {
  const first = nextAfter(payday.date, payday.repeat, today);
  const second = nextAfter(payday.date, payday.repeat, first);
  const length = payday.repeat === "weekly" ? 7 : payday.repeat === "biweekly" ? 14 : 0;
  // The first payday ever set has nothing before it, so the days come from how often you're paid.
  const before = (day: string) => (length ? addDays(day, -length) : monthBack(day, payday.date));
  return [first, second].map((day) => ({ payday: day, from: addDays(before(day), 1 - pay.lag), to: addDays(day, -pay.lag) }));
}
function monthBack(day: string, first: string): string {
  const [year, month] = day.split("-").map(Number);
  const last = new Date(Date.UTC(year, month - 1, 0));
  return `${last.toISOString().slice(0, 8)}${String(Math.min(Number(first.slice(8)), last.getUTCDate())).padStart(2, "0")}`;
}

/** Times are as they read on the clock. */
const minute = (time: string) => Date.parse(`${time.slice(0, 16)}:00Z`) / 60_000;
const timed = (event: PayEvent): event is PayEvent & { end: string } => event.start.includes("T") && Boolean(event.end?.includes("T"));

/** Shifts on your calendar in those days, minus unpaid lunches. Short breaks are paid. */
export function payShifts(calendar: PayEvent[], { from, to }: PayPeriod, pay: Pay): PayShift[] {
  const events = expandEventsInRange(calendar, from, to).filter(timed);
  const lunches = events.filter((event) => event.shiftBreak && event.title === "Lunch").map((event) => ({ start: minute(event.start), end: minute(event.end) }));
  const spans: { id: string; start: string; end: string }[] = [];
  for (const { id, start, end } of events.filter((event) => isShift(event) && event.start.slice(0, 10) >= from && event.start.slice(0, 10) <= to).sort((a, b) => a.start.localeCompare(b.start))) {
    const last = spans[spans.length - 1];
    if (minute(end) <= minute(start) || minute(end) - minute(start) > 16 * 60) continue;
    // The same shift can be there twice, like from a synced calendar. Those hours only count once.
    if (last && minute(start) < minute(last.end)) last.end = minute(end) > minute(last.end) ? end : last.end;
    else spans.push({ id, start, end });
  }
  return spans.map(({ id, start, end }) => {
    const length = minute(end) - minute(start);
    const slip = lunches.filter((item) => item.start >= minute(start) && item.end <= minute(end)).reduce((sum, item) => sum + item.end - item.start, 0);
    const lunch = slip || usualLunch(pay, length);
    return { id, day: start.slice(0, 10), start: start.slice(11, 16), end: end.slice(11, 16), minutes: length - lunch, lunch };
  });
}

export type Paycheck = { minutes: number; overtime: number; gross: number; net: number };
/** Over 40 hours in a week pays time and a half. Extra hours go in the last week. */
export function paycheck(pay: Pay, period: PayPeriod, shifts: PayShift[], extra = 0): Paycheck {
  const week = (day: string) => Math.floor(daysBetween(period.from, day) / 7);
  const weeks = new Map<number, number>();
  for (const shift of shifts) weeks.set(week(shift.day), (weeks.get(week(shift.day)) ?? 0) + shift.minutes);
  if (extra) weeks.set(week(period.to), (weeks.get(week(period.to)) ?? 0) + extra);
  return payFor(pay, [...weeks.values()]);
}
/** Paid minutes, one number per week. */
function payFor(pay: Pay, all: number[]): Paycheck {
  const minutes = all.reduce((sum, item) => sum + item, 0);
  const overtime = all.reduce((sum, item) => sum + Math.max(0, item - WEEK_MINUTES), 0);
  const gross = Math.round((pay.rate * (minutes + overtime / 2)) / 60);
  return { minutes, overtime, gross, net: Math.round((gross * (pay.keep ?? USUAL_KEEP)) / 10000) };
}

/** What working this many paid hours every week would bring in. Null when it isn't a number of hours. */
export function weekOfHours(pay: Pay, typed: string): { week: Paycheck; month: number } | null {
  const hours = typed.trim() && /^\d*\.?\d*$/.test(typed.trim()) ? Number(typed) : NaN;
  if (!(hours >= 0 && hours <= 100)) return null;
  const week = payFor(pay, [Math.round(hours * 60)]);
  return { week, month: Math.round((week.net * 52) / 12) };
}
export const WEEK_HOURS = [16, 24, 32, 40];
/** Shift lengths to add in one tap. */
export const EXTRA_HOURS = [4, 5, 6, 8];
export const hoursText = (minutes: number) => `${Number((minutes / 60).toFixed(2))} ${minutes === 60 ? "hour" : "hours"}`;
export const shiftText = ({ start, end }: PayShift) => `${clock(start)} to ${clock(end)}`;
function clock(time: string) {
  const [hour, minutes] = time.split(":").map(Number);
  return `${hour % 12 || 12}${minutes ? `:${time.slice(3)}` : ""} ${hour < 12 ? "AM" : "PM"}`;
}
/** "$488.25 before taxes. 27.9 hours at $17.50." */
export const paycheckText = (pay: Pay, { minutes, overtime, gross }: Paycheck) =>
  `${formatMoney(gross)} before taxes. ${hoursText(minutes)} at ${formatMoney(pay.rate)}${overtime ? `, ${hoursText(overtime)} of it overtime` : ""}.`;

export function payForm(today: string, settings: Pick<FinanceSettings, "pay" | "payday">): Form {
  const { pay, payday } = settings;
  const next = payday && nextAfter(payday.date, payday.repeat, today);
  return {
    title: "Your pay",
    submitLabel: "Save",
    initial: { rate: pay ? moneyInput(pay.rate) : "", date: today, repeat: "weekly", ...Object.fromEntries(LUNCH_SHIFTS.map(({ usual }, index) => [`lunch${index}`, String(pay?.lunches[index] ?? usual)])), to: next ? addDays(next, -(pay?.lag ?? usualLag(next))) : "" },
    fields: [
      { key: "rate", label: "What do you make an hour?", type: "money", hint: "Before taxes." },
      ...(payday
        ? []
        : ([
            { key: "date", label: "When's your next payday?", type: "date" },
            { key: "repeat", label: "How often?", type: "choice", options: [{ value: "weekly", label: "Every week" }, { value: "biweekly", label: "Every 2 weeks" }, { value: "monthly", label: "Every month" }] },
          ] as Form["fields"])),
      ...(next ? ([{ key: "to", label: "Last day your next check covers", type: "date", hint: "It's on your pay stub, usually as “period ending”." }] as Form["fields"]) : []),
      ...LUNCH_SHIFTS.map(({ label }, index) => ({
        key: `lunch${index}`,
        label: index ? label : `Unpaid lunch: ${label.toLowerCase()}`,
        type: "choice" as const,
        options: LUNCH_OPTIONS,
        ...(index === LUNCH_SHIFTS.length - 1 ? { hint: "If you saved a work slip that day, it uses that lunch instead." } : {}),
      })),
    ],
    submit: (values) => {
      const rate = parseMoney(String(values.rate ?? ""));
      if (!rate || rate <= 0) return { error: "Enter what you make an hour, like 17.50." };
      const date = next ?? String(values.date);
      if (!isDay(date)) return { error: "Pick a payday." };
      const lag = next ? (isDay(values.to) ? daysBetween(String(values.to), next) : -1) : usualLag(date);
      if (lag < 0 || lag > 31) return { error: "The last day it covers should be in the month before payday." };
      const saved: Pay = { rate, lag, lunches: LUNCH_SHIFTS.map((_, index) => Number(values[`lunch${index}`]) || 0), ...(pay?.keep ? { keep: pay.keep } : {}) };
      return { patch: { "settings/pay": saved, ...(payday ? {} : { "settings/payday": { date, repeat: values.repeat } }) } };
    },
    remove: pay && { label: "Remove", confirm: "Remove your pay? Your payday stays.", patch: { "settings/pay": null } },
  };
}

/** Two numbers off a real stub beat any guess about taxes. */
export const stubForm = (pay: Pay): Form => ({
  title: "Your last pay stub",
  submitLabel: "Use this",
  initial: { gross: "", net: "" },
  fields: [
    { key: "gross", label: "Before taxes", type: "money", hint: "Usually called gross pay. Use the one for that check, not the year so far." },
    { key: "net", label: "What you took home", type: "money", hint: "Usually called net pay." },
  ],
  submit: (values) => {
    const [gross, net] = [parseMoney(String(values.gross ?? "")) ?? 0, parseMoney(String(values.net ?? "")) ?? 0];
    if (gross <= 0 || net <= 0) return { error: "Enter both amounts from your stub." };
    if (net > gross) return { error: "What you took home should be less than before taxes. Did they get swapped?" };
    return { patch: { "settings/pay/keep": Math.max(1, Math.round((net / gross) * 10000)) } };
  },
  remove: pay.keep ? { label: "Go back to a guess", confirm: "Stop using your stub? Taxes will be a guess again.", patch: { "settings/pay/keep": null } } : undefined,
});
export const taxText = (pay: Pay) => {
  const taken = Number(((10000 - (pay.keep ?? USUAL_KEEP)) / 100).toFixed(1));
  return pay.keep ? `${taken}% comes out, like your last stub.` : `I'm guessing ${taken}% comes out. Your last stub makes it real.`;
};
