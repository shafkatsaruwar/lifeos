import { toDateKey } from "./helpers";

/**
 * Plain-English commands for the Now box. Fixed patterns only: no AI, no network.
 *   "Add Q4 Meeting at 2pm on Wednesday to my calendar"
 *   "Find the notebook labeled chem 204"
 */
export type QuickCommand =
  | { type: "addEvent"; title: string; start: string; end: string }
  | { type: "openNotebook"; name: string }
  /** It was a command, but something is missing. Never guess it. */
  | { type: "incomplete"; message: string };

const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const DAY = `(${WEEKDAYS.join("|")})`;
const MONTH = "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
const AMPM = "([ap])\\.?m\\b\\.?";
const CALENDAR = /\s*\b(?:to|in|into|on)\s+(?:my|the)\s+calendar\b/i;

const rx = (source: string) => new RegExp(source, "i");
const addDays = (date: Date, days: number) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);

export function parseQuickCommand(raw: string, now = new Date()): QuickCommand | null {
  const text = raw.trim().replace(/\s+/g, " ").replace(/[.!?]+$/, (end) => (/[ap]\.m\.$/i.test(raw.trim()) ? end : ""));
  return parseOpenNotebook(text) ?? parseAddEvent(text, now);
}

function parseOpenNotebook(text: string): QuickCommand | null {
  const verb = "^(?:please )?(?:find|open|show(?: me)?|go to)\\s+(?:the |my )?";
  const match =
    text.match(rx(`${verb}notebook,?\\s*(?:(?:labell?ed|called|named|titled)\\b,?)?\\s*(.*)$`)) ??
    text.match(rx(`${verb}(.+?)\\s+notebook$`));
  if (!match) return null;
  const name = match[1].replace(/^["'“‘]+|["'”’]+$/g, "").trim();
  return name ? { type: "openNotebook", name } : { type: "incomplete", message: "Which notebook? Try “open notebook chem 204”." };
}

function parseAddEvent(text: string, now: Date): QuickCommand | null {
  const verb = text.match(/^(?:please )?(add|put|create|make|schedule|book)\s+/i);
  if (!verb) return null;
  let rest = text.slice(verb[0].length);
  const saysCalendar = CALENDAR.test(rest);
  rest = rest.replace(CALENDAR, "");

  const time = takeTime(rest);
  // "Add milk" and "book flights" are tasks. An event needs "calendar" or a clock time.
  const clearTime = time && (time.sure || /schedule|book/i.test(verb[1]));
  if (!saysCalendar && !clearTime) return null;
  if (time) rest = time.rest;

  const day = takeDate(rest, now);
  if (day) rest = day.rest;
  if (day && !day.date) return { type: "incomplete", message: "That date doesn’t exist. Check it and try again." };
  if (!time) return { type: "incomplete", message: "What time? Add something like “at 2pm”." };

  const title = cleanTitle(rest);
  if (!title) return { type: "incomplete", message: "What should I call it? Try “add Q4 Meeting at 2pm on Wednesday to my calendar”." };

  const at = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, time.start);
  let date = day?.date ?? now;
  // No day said, or today's weekday, and that time has passed: use the next one.
  if (at(date) <= now) date = addDays(date, day ? (day.isWeekday ? 7 : 0) : 1);
  const start = at(date);
  return { type: "addEvent", title, start: stamp(start), end: stamp(new Date(start.getTime() + time.minutes * 60_000)) };
}

const stamp = (date: Date) =>
  `${toDateKey(date)}T${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;

function cut(text: string, match: RegExpMatchArray) {
  return `${text.slice(0, match.index)} ${text.slice((match.index ?? 0) + match[0].length)}`.replace(/\s+/g, " ").trim();
}

function cleanTitle(text: string) {
  return text
    .replace(/^(?:an?|the)\s+(?=(?:event|meeting|appointment)\b)/i, "")
    .replace(/^event\s+(?:(?:called|named|titled)\s+)?/i, "")
    .replace(/[\s,]+(?:at|on|for|from)?[\s,]*$/i, "")
    .replace(/^["'“‘,\s]+|["'”’\s]+$/g, "");
}

/** Minutes after midnight. Without am/pm, 1 to 6 means the afternoon. */
function minutesOf(hour: string, minute: string | undefined, half: string | undefined) {
  let h = Number(hour);
  const m = Number(minute ?? 0);
  if (m > 59 || h > 23 || (half && (h < 1 || h > 12))) return null;
  if (half) h = (h % 12) + (half.toLowerCase() === "p" ? 12 : 0);
  else if (h >= 1 && h <= 6 && hour.length === 1) h += 12;
  return h * 60 + m;
}

function takeTime(text: string): { start: number; minutes: number; rest: string; sure: boolean } | null {
  let minutes = 60;
  const length = text.match(/\bfor\s+(an?|half an|\d+(?:\.\d+)?)\s*(hours?|hrs?|minutes?|mins?)\b/i);
  if (length) {
    const amount = /^an?$/i.test(length[1]) ? 1 : /half/i.test(length[1]) ? 0.5 : Number(length[1]);
    minutes = Math.round(/^h/i.test(length[2]) ? amount * 60 : amount);
    text = cut(text, length);
  }
  if (minutes < 1 || minutes > 24 * 60) return null;

  const range = text.match(
    rx(`\\b(?:from |at )?(\\d{1,2})(?::(\\d{2}))?\\s*(?:${AMPM})?\\s*(?:-|–|to|until|till)\\s*(\\d{1,2})(?::(\\d{2}))?\\s*${AMPM}`),
  );
  if (range) {
    const end = minutesOf(range[4], range[5], range[6]);
    let start = minutesOf(range[1], range[2], range[3] ?? range[6]);
    // "11 to 1pm" starts in the morning.
    if (!range[3] && start != null && end != null && start >= end) start -= 12 * 60;
    if (start == null || end == null || start < 0) return null;
    return { start, minutes: end > start ? end - start : end - start + 24 * 60, rest: cut(text, range), sure: true };
  }

  const word = text.match(/\b(?:at\s+)?(noon|midnight)\b/i);
  if (word) return { start: /noon/i.test(word[1]) ? 720 : 0, minutes, rest: cut(text, word), sure: true };

  const clock = text.match(rx(`\\b(?:at |@ ?)?(\\d{1,2})(?::(\\d{2}))?\\s*${AMPM}`));
  const plain = clock ?? text.match(/\bat (\d{1,2})(?::(\d{2}))?(?: o['’]?clock)?(?=$|[\s,])/i);
  if (!plain) return null;
  const start = minutesOf(plain[1], plain[2], clock ? plain[3] : undefined);
  return start == null ? null : { start, minutes, rest: cut(text, plain), sure: Boolean(clock || plain[2]) };
}

function takeDate(text: string, now: Date): { date: Date | null; rest: string; isWeekday?: boolean } | null {
  const today = addDays(now, 0);
  const near = text.match(/\b(?:on )?(day after tomorrow|tomorrow|today|tonight)\b/i);
  if (near) {
    const word = near[1].toLowerCase();
    return { date: addDays(today, word.startsWith("day") ? 2 : word === "tomorrow" ? 1 : 0), rest: cut(text, near) };
  }

  const named =
    text.match(rx(`\\b(?:on )?${MONTH}\\.? (\\d{1,2})(?:st|nd|rd|th)?(?:,? (\\d{4}))?\\b`)) ??
    text.match(/\b(?:on )?(\d{1,2})\/(\d{1,2})(?:\/(\d{4}|\d{2}))?\b/);
  if (named) {
    const month = /^\d/.test(named[1]) ? Number(named[1]) - 1 : MONTHS.indexOf(named[1].slice(0, 3).toLowerCase());
    const given = named[3] ? Number(named[3].length === 2 ? `20${named[3]}` : named[3]) : null;
    const make = (year: number) => {
      const date = new Date(year, month, Number(named[2]));
      return date.getMonth() === month && date.getDate() === Number(named[2]) ? date : null;
    };
    let date = make(given ?? today.getFullYear());
    if (given == null && date && date < today) date = make(today.getFullYear() + 1);
    return { date, rest: cut(dropWeekday(text), dropWeekday(text).match(named[0]) ?? named) };
  }

  const weekday = text.match(rx(`\\b(?:on (?:next |this )?|next |this )${DAY}\\b`)) ?? text.match(rx(`\\b${DAY}\\b`));
  if (!weekday) return null;
  const target = WEEKDAYS.indexOf(weekday[1].toLowerCase());
  let days = (target - today.getDay() + 7) % 7;
  if (/next/i.test(weekday[0])) {
    // "Next" means next week, and weeks start on Monday.
    const daysToMonday = 7 - ((today.getDay() + 6) % 7);
    days = daysToMonday + ((target + 6) % 7);
  }
  // Keep a leading weekday in the title: "Friday prayer".
  const partOfTitle = weekday.index === 0 && weekday[0].length < text.length && !/^(?:on|next|this)/i.test(weekday[0]);
  return { date: addDays(today, days), rest: partOfTitle ? text : cut(text, weekday), isWeekday: true };
}

/** "Wednesday, January 6" — the date wins, so the weekday shouldn't stay in the title. */
function dropWeekday(text: string) {
  return text.replace(rx(`\\b(?:on )?${DAY},? (?=(?:${MONTH}\\.? \\d|\\d{1,2}/\\d))`), "");
}

const squash = (value: string) => value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

/** Exact name first, then names that contain it. "chem204" finds "Chem 204". */
export function findNotebooks<T extends { name: string; trashedAt?: string }>(notebooks: T[], name: string): T[] {
  const wanted = squash(name);
  if (!wanted) return [];
  const live = notebooks.filter((notebook) => !notebook.trashedAt);
  const exact = live.filter((notebook) => squash(notebook.name) === wanted);
  return exact.length ? exact : live.filter((notebook) => squash(notebook.name).includes(wanted));
}
