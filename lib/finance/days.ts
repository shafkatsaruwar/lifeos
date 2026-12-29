import type { Repeat } from "./types";

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86_400_000;
const at = (day: string) => Date.parse(`${day}T00:00:00Z`);
const key = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export const isDay = (value: unknown): value is string =>
  typeof value === "string" && DAY.test(value) && !Number.isNaN(at(value)) && key(at(value)) === value;
export const addDays = (day: string, count: number) => key(at(day) + count * DAY_MS);
export const daysBetween = (from: string, to: string) => Math.round((at(to) - at(from)) / DAY_MS);
export const monthOf = (day: string) => day.slice(0, 7);

/** Same day of the month, or the last day when that month is shorter. */
export function addMonths(day: string, count: number): string {
  const [year, month, date] = day.split("-").map(Number);
  const last = new Date(Date.UTC(year, month + count, 0)).getUTCDate();
  return key(Date.UTC(year, month - 1 + count, Math.min(date, last)));
}
export const monthStart = (month: string) => `${month}-01`;
export const nextMonthStart = (day: string) => addMonths(monthStart(monthOf(day)), 1);
export const daysInMonth = (month: string) => daysBetween(monthStart(month), nextMonthStart(monthStart(month)));

/** Always counted from the first day, so a bill due the 31st goes back to the 31st after February. */
function occurrence(first: string, repeat: Repeat, index: number): string {
  if (repeat === "weekly") return addDays(first, index * 7);
  if (repeat === "biweekly") return addDays(first, index * 14);
  return addMonths(first, repeat === "yearly" ? index * 12 : index);
}

/** Every time it falls from `first` up to, but not including, `before`. */
export function occurrences(first: string, repeat: Repeat, before: string): string[] {
  if (repeat === "once") return first < before ? [first] : [];
  const days: string[] = [];
  for (let index = 0; index < 1000; index += 1) {
    const day = occurrence(first, repeat, index);
    if (day >= before) break;
    days.push(day);
  }
  return days;
}

/** The first one after `today`. */
export function nextAfter(first: string, repeat: Repeat, today: string): string {
  for (let index = 0; ; index += 1) {
    const day = occurrence(first, repeat, index);
    if (day > today || repeat === "once") return day;
  }
}

const WEEK = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

/** Takes "yesterday" or "last friday" out of a line and gives the day it means. Today if there isn't one. */
export function takeDay(text: string, today: string): [string, string] {
  let day = today;
  const rest = ` ${text} `.replace(/\s(?:on )?(today|yesterday|(?:last )?(?:sun|mon|tues|wednes|thurs|fri|satur)day)(?=\s)/i, (_, word: string) => {
    const name = word.toLowerCase().replace("last ", "");
    if (name === "yesterday") day = addDays(today, -1);
    else if (name !== "today") {
      const back = (new Date(`${today}T12:00:00Z`).getUTCDay() - WEEK.indexOf(name) + 7) % 7;
      day = addDays(today, -(back || 7));
    }
    return " ";
  });
  return [rest, day];
}
