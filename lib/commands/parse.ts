import { toDateKey } from "../dateKey";
import { readWorkSpot } from "./workSpot";

/**
 * Plain-English commands for the Now box, shared by the website and the phone.
 * Fixed patterns only: no AI, no network.
 *   "Add Q4 Meeting at 2pm on Wednesday to my calendar"
 *   "Find the notebook labeled chem 204"
 *   "Remind me to email my professor tomorrow at 5pm"
 *   "Remind me to clock in when I get to work"
 *   "What's on Wednesday?"
 *   "Done with laundry"
 *   "Move Q4 Meeting to Thursday at 3"
 *   "Levi's, lunch 5:30-6, break 7-7:20" (today's slip from work)
 *   "My passport is in the top drawer" / "Where's my passport?"
 */
export type QuickCommand =
  | { type: "addEvent"; title: string; start: string; end: string }
  | { type: "openNotebook"; name: string }
  | { type: "remind"; title: string; due?: string; startTime?: string; place?: { name: string; on: "arrive" | "leave" } }
  | { type: "agenda"; day: string }
  | { type: "finish"; name: string }
  | { type: "move"; name: string; to: When }
  /** Read it again with the shift's hours, which settle am or pm. */
  | { type: "workSpot"; text: string }
  | { type: "keep"; name: string; location: string }
  | { type: "locate"; name: string }
  /** It was a command, but something is missing. Never guess it. */
  | { type: "incomplete"; message: string };

/** A day, a clock time (minutes after midnight), or both. */
export type When = { day?: string; isWeekday?: boolean; time?: number; minutes?: number };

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
  return (
    parseWorkSpot(raw) ??
    parseOpenNotebook(text) ??
    parseReminder(text, now) ??
    parseAgenda(text, now) ??
    parseFinish(text) ??
    parseMove(text, now) ??
    parseKept(text, now) ??
    parseAddEvent(text, now)
  );
}

/** Two breaks or more. "Team lunch 12-1pm" could be anything. */
function parseWorkSpot(raw: string): QuickCommand | null {
  if (/^\s*(?:please )?(?:add|put|create|make|schedule|book|remind|move)\b/i.test(raw)) return null;
  return readWorkSpot(raw).breaks.length > 1 && /\b(?:lunch|lnuch|meal|breaks?|brk)\b/i.test(raw) ? { type: "workSpot", text: raw } : null;
}

const BAD_DATE = "That date doesn’t exist. Check it and try again.";
const plainName = (text: string) => text.replace(/^(?:my|the|an?)\s+/i, "").replace(/^["'“‘]+|["'”’,\s]+$/g, "").trim();
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** "when I get to work", "when I leave home" */
const AT_PLACE = /[\s,]*\bwhen(?:ever)?\s+i(?:['’]?m|\s+am)?\s+(?:(get\s+(?:back\s+)?(?:to|into)|get(?:\s+back)?(?=\s+home\b)|arrive(?:\s+(?:at|in))?|reach|(?:back\s+)?at)|(leave|leaving))\s+(?:the\s+|my\s+)?(.+)$/i;

function parseReminder(text: string, now: Date): QuickCommand | null {
  // "When I get to work, remind me to clock in" is the same thing said backwards.
  const flipped = text.match(/^(when(?:ever)?\s+i\b.+?)[\s,]+((?:please )?remind me\b.+)$/i);
  if (flipped) text = `${flipped[2]} ${flipped[1]}`;
  const match = text.match(/^(?:please )?(?:remind me|set a reminder|don['’]t let me forget)\b\s*(.*)$/i);
  if (!match) return null;
  let rest = match[1];
  if (/\bevery\b|\bdaily\b|\bweekly\b/i.test(rest)) {
    return { type: "incomplete", message: "I can’t repeat reminders yet. Set it for one day, or make it a habit." };
  }

  const there = rest.match(AT_PLACE);
  // "When I leave tomorrow", "when I leave at 5" and "when I leave for work" don't name one.
  if (there && !/^(?:today|tonight|tomorrow|at|for|on|in|early|late)\b/i.test(there[3])) {
    // "Ask about Friday" is part of the task. A day at the very front or the very end is when.
    const front = rest.slice(0, there.index).split(/\b(?:to|that|about)\b/i)[0];
    if ([front, there[3]].some((part) => takeDate(part, now) || takeTime(part)?.sure)) return { type: "incomplete", message: "Pick a place or a time, not both." };
    const title = cleanTitle(rest.slice(0, there.index).replace(/^[\s,]*(?:to|that|about|for)\b\s*/i, ""));
    if (!title) return { type: "incomplete", message: "Remind you to do what? Try “remind me to clock in when I get to work”." };
    return { type: "remind", title: capital(title), place: { name: capital(plainName(there[3])), on: there[2] ? "leave" : "arrive" } };
  }

  let due: string | undefined;
  let startTime: string | undefined;
  const wait = rest.match(/\bin\s+(half an|an?|\d+)\s*(minutes?|mins?|hours?|hrs?|days?|weeks?)\b/i);
  if (wait) {
    const amount = /half/i.test(wait[1]) ? 0.5 : /^an?$/i.test(wait[1]) ? 1 : Number(wait[1]);
    rest = cut(rest, wait);
    if (/^[dw]/i.test(wait[2])) due = toDateKey(addDays(now, amount * (/^w/i.test(wait[2]) ? 7 : 1)));
    else {
      const at = stamp(new Date(now.getTime() + amount * (/^h/i.test(wait[2]) ? 60 : 1) * 60_000));
      [due, startTime] = at.split("T");
    }
  }
  if (!startTime) {
    const time = takeTime(rest);
    // "Look at 3 apartments" isn't 3 o'clock, so a bare number has to come last.
    const ends = /\bat \d{1,2}(?: o['’]?clock)?(?=$| to\b)/i;
    if (time && (time.sure || ends.test(rest) || ends.test(takeDate(rest, now)?.rest ?? ""))) {
      startTime = clock(time.start);
      rest = time.rest;
    }
  }
  if (!due) {
    const day = takeDate(rest, now);
    if (day && !day.date) return { type: "incomplete", message: BAD_DATE };
    if (day) rest = day.rest;
    let date = day?.date ?? (startTime ? now : null);
    if (date && startTime && `${toDateKey(date)}T${startTime}` <= stamp(now)) {
      if (day && !day.isWeekday) return { type: "incomplete", message: "That time has already passed. Pick a later one." };
      date = addDays(date, day ? 7 : 1);
    }
    if (date) due = toDateKey(date);
  }

  const title = cleanTitle(rest.replace(/^[\s,]*(?:to|that|about|for)\b\s*/i, "")).replace(/\s+to$/i, "");
  if (!title) return { type: "incomplete", message: "Remind you to do what? Try “remind me to call Mom tomorrow”." };
  return { type: "remind", title: capital(title), due, startTime };
}

function parseAgenda(text: string, now: Date): QuickCommand | null {
  const match = text.match(/^(?:what(?:['’]?s| is| do i have| have i got| am i doing)|show(?: me)?|do i have anything)\b\s*(.*)$/i);
  if (!match) return null;
  const body = match[1].replace(/['’]s\b/gi, "");
  const day = takeDate(body, now);
  const left = (day?.rest ?? body)
    .replace(/\b(?:on|for|due|my|the|calendar|schedule|agenda|plans?|planned|day|looks?|looking|like|happening|going|events?|tasks?)\b/gi, " ")
    .replace(new RegExp(DAY, "gi"), " ")
    .trim();
  if (left || (!day && !/calendar|schedule|agenda|\bday\b/i.test(body))) return null;
  if (day && !day.date) return { type: "incomplete", message: BAD_DATE };
  return { type: "agenda", day: toDateKey(day?.date ?? now) };
}

/** Only past-tense wording. "Finish essay" is a new task, not a finished one. */
function parseFinish(text: string): QuickCommand | null {
  const match =
    text.match(/^(?:i['’]?m |i am |i )?(?:all )?(?:done|finished)(?: with)?\s+(.+)$/i) ??
    text.match(/^(?:mark|check|tick)\s+(.+?)\s+(?:as |off as )?(?:done|completed?|finished|off)$/i) ??
    text.match(/^(?:check|tick|cross) off\s+(.+)$/i) ??
    text.match(/^(.+?)\s+(?:is|are) (?:done|finished)$/i);
  const name = match && plainName(match[1]);
  return name ? { type: "finish", name } : null;
}

function parseMove(text: string, now: Date): QuickCommand | null {
  const verb = text.match(/^(?:please )?(?:move|push|reschedule|postpone|change|bump)\s+/i);
  if (!verb) return null;
  const rest = text.slice(verb[0].length);
  let unclear: QuickCommand | null = null;
  // "Change trip to Rome to January 5": the right "to" is the first one followed by a day or time.
  for (const link of rest.matchAll(/\s+(?:to|until|till)\s+/gi)) {
    const target = rest.slice(link.index + link[0].length);
    const to = parseWhen(target, now);
    if (to === "bad date") return { type: "incomplete", message: BAD_DATE };
    if (to) {
      // "Move gym from 2 to 4pm": drop the old time from the name.
      const said = rest.slice(0, link.index);
      const from = said.match(/^(.+?)\s+from\s+(.+)$/i);
      const name = plainName((from && parseWhen(from[2], now) ? from[1] : said).replace(/\s+back$/i, ""));
      return name ? { type: "move", name, to } : null;
    }
    // "Move boxes to the garage" is a task. "Move gym to tomorrow morning" needs a clearer time.
    if (takeDate(target, now) || takeTime(target)?.sure) {
      unclear = { type: "incomplete", message: "Give me a day, a time, or both. Like “move gym to Friday at 3pm”." };
    }
  }
  return unclear;
}

const PLACE = "(in|on|at|inside|under|behind|near|next to)";

function parseKept(text: string, now: Date): QuickCommand | null {
  const where = text.match(/^(?:where(?:['’]?s| is| are| did i (?:put|leave|keep))|find my)\s+(.+)$/i);
  if (where) return { type: "locate", name: plainName(where[1]) };

  const saved =
    text.match(rx(`^(?:remember (?:that )?)?my (.+?) (?:is|are) ${PLACE} (.+)$`)) ??
    text.match(rx(`^remember (?:that )?the (.+?) (?:is|are) ${PLACE} (.+)$`)) ??
    text.match(rx(`^i (?:just )?(?:put|left|kept|stored) (?:my |the )?(.+?) ${PLACE} (.+)$`));
  if (!saved) return null;
  // "My exam is on Wednesday" is a date, not a place.
  if (takeDate(saved[3], now) || takeTime(`${saved[2]} ${saved[3]}`)) return null;
  const place = plainName(saved[3]);
  const location = /^(?:in|on|at)$/i.test(saved[2]) ? place : `${saved[2].toLowerCase()} the ${place}`;
  return { type: "keep", name: capital(plainName(saved[1])), location: capital(location) };
}

/** The whole text has to be a day and/or a time. */
function parseWhen(text: string, now: Date): When | "bad date" | null {
  const time = takeTime(/^\d{1,2}(?::\d{2})?$/.test(text) ? `at ${text}` : text);
  const day = takeDate(time ? time.rest : text, now);
  if (day && !day.date) return "bad date";
  const left = (day?.rest ?? time?.rest ?? text).replace(/\b(?:at|on|for)\b|,/gi, " ").trim();
  if (left || (!time && !day)) return null;
  return {
    ...(day?.date ? { day: toDateKey(day.date), isWeekday: Boolean(day.isWeekday) } : {}),
    ...(time ? { time: time.start } : {}),
    ...(time?.sized ? { minutes: time.minutes } : {}),
  };
}

function parseOpenNotebook(text: string): QuickCommand | null {
  const verb = "^(?:please )?(?:find|open|show(?: me)?|go to)\\s+(?:the |my )?";
  const match =
    text.match(rx(`${verb}note(?:book)?\\b,?\\s*(?:(?:labell?ed|called|named|titled)\\b,?)?\\s*(.*)$`)) ??
    text.match(rx(`${verb}(.+?)\\s+note(?:book)?$`));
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
  if (day && !day.date) return { type: "incomplete", message: BAD_DATE };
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

/** Minutes after midnight as "14:30". */
export const clock = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
export const stamp = (date: Date) => `${toDateKey(date)}T${clock(date.getHours() * 60 + date.getMinutes())}`;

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

function takeTime(text: string): { start: number; minutes: number; rest: string; sure: boolean; sized?: boolean } | null {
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
    return { start, minutes: end > start ? end - start : end - start + 24 * 60, rest: cut(text, range), sure: true, sized: true };
  }

  const word = text.match(/\b(?:at\s+)?(noon|midnight)\b/i);
  if (word) return { start: /noon/i.test(word[1]) ? 720 : 0, minutes, rest: cut(text, word), sure: true, sized: Boolean(length) };

  const exact = text.match(rx(`\\b(?:at |@ ?)?(\\d{1,2})(?::(\\d{2}))?\\s*${AMPM}`));
  const plain = exact ?? text.match(/\bat (\d{1,2})(?::(\d{2}))?(?: o['’]?clock)?(?=$|[\s,])/i);
  if (!plain) return null;
  const start = minutesOf(plain[1], plain[2], exact ? plain[3] : undefined);
  return start == null ? null : { start, minutes, rest: cut(text, plain), sure: Boolean(exact || plain[2]), sized: Boolean(length) };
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
const words = (value: string): string[] => value.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

/** Exact name first, then every word said, in any order, then part of the name. "chem204" finds "Chem 204". */
export function findByName<T>(items: T[], nameOf: (item: T) => string, name: string): T[] {
  const wanted = squash(name);
  if (!wanted) return [];
  const exact = items.filter((item) => squash(nameOf(item)) === wanted);
  if (exact.length) return exact;
  const said = words(name).filter((word) => !/^(?:the|my|an?)$/.test(word));
  const every = items.filter((item) => said.length > 0 && said.every((word) => words(nameOf(item)).includes(word)));
  return every.length ? every : items.filter((item) => squash(nameOf(item)).includes(wanted));
}

export const findNotebooks = <T extends { name: string; trashedAt?: string }>(notebooks: T[], name: string) =>
  findByName(notebooks.filter((notebook) => !notebook.trashedAt), (notebook) => notebook.name, name);
