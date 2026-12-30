/**
 * The slip you get at work: where you are and when your breaks are.
 *   "LEVI`S (SELLING AND RECOVERY)  LNUCH: 530P- 6P// BREAK: 7P-720P"
 * Fixed patterns only: no AI, no network. Shared by the website and the phone.
 */
type EventLike = {
  id: string;
  title: string;
  start: string;
  end?: string;
  source?: string;
  notes?: string;
  location?: string;
  calendarId?: string;
  repeat?: string;
  linkedTaskId?: number;
  /** Made from a slip. Replaced when that day's slip changes, and it gets its own alerts. */
  shiftBreak?: boolean;
};
/** Minutes after midnight. */
export type Break = { name: "Lunch" | "Break"; start: number; end: number };
export type WorkSpot = { spot: string; breaks: Break[] };

const HALF = "(?:\\s*([ap])\\.?m?\\b\\.?)?";
const TIME = `(\\d{1,2})(?::?([0-5]\\d))?${HALF}`;
const RANGE = new RegExp(`(?<![\\d:])${TIME}\\s*(?:-|–|—|to|until|till)\\s*${TIME}(?![\\d:])`, "gi");
/** The word right before a time, like "2nd break:" */
const LABEL = /(?:\b(?:1st|2nd|3rd|first|second|third|paid|unpaid|my)\s+)*(\p{L}+)\s*#?\d?\s*(?:[:;.=-]|\bis\b|\bat\b|\bfrom\b)*\s*$/iu;
const LONGEST_UNNAMED = 75;
const LONGEST = 120;
const SHIFT = /^work$|^work (?:at|@|-|–)|\bshift\b/i;
const HERE = "At ";

const letters = (word: string) => [...word.toLowerCase()].sort().join("");
/** Same letters counts, because these get typed in a hurry. "LNUCH" is lunch. */
function breakName(word = ""): Break["name"] | null {
  if (/^(?:lunch|meal|dinner)$/i.test(word) || letters(word) === "chlnu") return "Lunch";
  return /^(?:breaks?|brk|rest)$/i.test(word) || letters(word) === "abekr" ? "Break" : null;
}

type Window = { start: number; end: number };

/** Every time it could mean, given what's written. */
function readings(hour: string, minute = "0", half?: string): number[] {
  const h = Number(hour);
  const m = Number(minute);
  if (h > 23 || (half && (h < 1 || h > 12))) return [];
  if (h > 12 || h === 0) return [h * 60 + m];
  const [am, pm] = [(h % 12) * 60 + m, ((h % 12) + 12) * 60 + m];
  return half ? [half.toLowerCase() === "a" ? am : pm] : [am, pm];
}

/** With no am or pm: whichever is during the shift, or else the usual hours for a break. */
function readRange(match: RegExpMatchArray, shift?: Window): Window | null {
  const options = readings(match[1], match[2], match[3]).flatMap((start) =>
    readings(match[4], match[5], match[6]).filter((end) => end > start).map((end) => ({ start, end })),
  );
  const shortest = Math.min(...options.map(({ start, end }) => end - start));
  const close = options.filter(({ start, end }) => end - start === shortest);
  return (
    (shift && close.find(({ start, end }) => start >= shift.start && end <= shift.end)) ??
    close.find(({ start }) => start >= 9 * 60 && start < 21 * 60) ??
    close[0] ?? null
  );
}

/** "LEVI`S (SELLING AND RECOVERY)" reads better as "Levi's (Selling and recovery)". */
function calm(text: string) {
  if (/\p{Ll}/u.test(text)) return text;
  return text.toLowerCase().replace(/\([^)]*\)?|\p{L}[\p{L}'’]*/gu, (part) => part.replace(/\p{L}/u, (first) => first.toUpperCase()));
}

export function readWorkSpot(raw: string, shift?: Window): WorkSpot {
  const text = raw.replace(/[`´‘’]/g, "'").replace(/(\d)o/gi, (_, digit: string) => `${digit}0`);
  const breaks: Break[] = [];
  let spot = "";
  let from = 0;
  for (const match of text.matchAll(RANGE)) {
    const before = text.slice(from, match.index);
    const label = before.match(LABEL);
    const named = breakName(label?.[1]);
    const time = readRange(match, shift);
    const length = time ? time.end - time.start : Infinity;
    // Longer than that is when you're somewhere, not a break. Leave it with the place.
    if (!time || length > (named ? LONGEST : LONGEST_UNNAMED)) continue;
    spot += `${named ? before.slice(0, label!.index) : before}\n`;
    breaks.push({ name: named ?? (length >= 30 ? "Lunch" : "Break"), ...time });
    from = match.index + match[0].length;
  }
  spot += text.slice(from);
  const lines = spot.split(/\n|\/\/+|\|/).map((line) => line.replace(/\s+/g, " ").replace(/^[\s,;:/.&-]+|[\s,;:/.&-]+$/g, "")).filter((line) => /[\p{L}\d]/u.test(line));
  return { spot: calm(lines.join(", ")).slice(0, 200), breaks: breaks.sort((a, b) => a.start - b.start) };
}

const clock = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
const minutesAt = (time: string) => Number(time.slice(11, 13)) * 60 + Number(time.slice(14, 16));
export const spokenTime = (minutes: number) => `${Math.floor(minutes / 60) % 12 || 12}:${String(minutes % 60).padStart(2, "0")} ${minutes < 720 ? "AM" : "PM"}`;
export const breakLine = ({ name, start, end }: Break) => `${name}, ${spokenTime(start)} to ${spokenTime(end)}`;

/** A shift, or anything on the Work calendar. Time set aside for a task isn't, and neither is lunch. */
export function isShift(event: EventLike) {
  if (event.linkedTaskId || event.shiftBreak) return false;
  return (event.calendarId ?? (event.source === "Work" ? "cal-work" : "")) === "cal-work" || SHIFT.test(event.title);
}

const slipsOn = <E extends EventLike>(calendar: E[], day: string) => calendar.filter((event) => event.shiftBreak && event.start.startsWith(day));

/** The shift you're working that day, from events already spread out by day. */
export function shiftWindow(events: EventLike[], day: string): Window | undefined {
  const shift = events.find((event) => event.start.startsWith(`${day}T`) && event.end && isShift(event));
  if (!shift) return undefined;
  return { start: minutesAt(shift.start), end: shift.end!.startsWith(day) ? minutesAt(shift.end!) : 24 * 60 };
}

/** The shift itself, when a note on it would last. Synced ones get rewritten, and repeating ones are many days. */
function shiftToMark<E extends EventLike>(calendar: E[], day: string) {
  return calendar.find((event) => event.start.startsWith(`${day}T`) && (!event.repeat || event.repeat === "never") && (event.source ?? "LifeOS") === "LifeOS" && !/^(?:google|outlook|icloud|ical)-/.test(event.id) && isShift(event));
}

const withoutSpot = (notes = "", spot?: string) => notes.split("\n").filter((line) => !spot || line !== `${HERE}${spot}`).join("\n");

/** What's saved for a day, written so it can be changed and read again. */
export function workSpotText(calendar: EventLike[], day: string): string {
  const slips = slipsOn(calendar, day).sort((a, b) => a.start.localeCompare(b.start));
  return [slips[0]?.location, ...slips.map((event) => `${event.title}: ${spokenTime(minutesAt(event.start))} - ${spokenTime(minutesAt(event.end ?? event.start))}`)].filter(Boolean).join("\n");
}

/** Puts the breaks on the calendar and the place on the shift. Replaces that day's old ones. */
export function saveWorkSpot<E extends EventLike>(calendar: E[], day: string, { spot, breaks }: WorkSpot, look: { color: string; id: string }) {
  const old = slipsOn(calendar, day);
  const shift = shiftToMark(calendar, day);
  const slips = breaks.map(({ name, start, end }, index) => ({
    id: `slip-${look.id}-${index}`,
    title: name,
    start: `${day}T${clock(start)}`,
    end: `${day}T${clock(end)}`,
    source: "LifeOS",
    calendarId: "cal-work",
    color: look.color,
    ...(spot ? { location: spot } : {}),
    shiftBreak: true,
  })) as unknown as E[];
  const mark = (event: E) => {
    const notes = [spot && `${HERE}${spot}`, withoutSpot(event.notes, old[0]?.location)].filter(Boolean).join("\n");
    const { notes: _old, ...rest } = event;
    return (notes ? { ...rest, notes } : rest) as E;
  };
  return {
    calendar: [...calendar.filter((event) => !old.includes(event)).map((event) => (event === shift ? mark(event) : event)), ...slips],
    /** Works on the newest calendar, so nothing added since gets lost. */
    undo: (latest: E[]) => [...latest.filter((event) => !slips.some((slip) => slip.id === event.id)).map((event) => (event.id === shift?.id ? shift : event)), ...old],
  };
}
