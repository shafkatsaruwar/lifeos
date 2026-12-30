import { useEffect, useState } from "react";
import { ROOMS, stripFor, type StripId } from "./strips";

/** The Home screen is a house. Its art comes from scripts/draw-house.js, drawn in the same 390-wide space. */
export type SkyName = "morning" | "afternoon" | "dusk" | "night";

export type HouseColors = {
  dark: boolean;
  text: string;
  sub: string;
  ground: string;
  button: string;
  bar: string;
  barBorder: string;
  barOn: string;
  barOnInk: string;
  barOff: string;
};

const NIGHT: HouseColors = {
  dark: true, text: "#FFFFFF", sub: "#BFD9E2", ground: "#081A28", button: "rgba(255,255,255,0.13)",
  bar: "#0F2436", barBorder: "#1E3E54", barOn: "#1C465E", barOnInk: "#8FE0E4", barOff: "#8FAAB8",
};
const DAY: HouseColors = {
  dark: false, text: "#0F2133", sub: "#4F6675", ground: "#5FA39A", button: "rgba(255,255,255,0.67)",
  bar: "#FFFFFF", barBorder: "#DCE6EA", barOn: "#E1F2F3", barOnInk: "#0C758A", barOff: "#5B7083",
};

export function skyName(now: Date): SkyName {
  const hour = now.getHours() + now.getMinutes() / 60;
  if (hour >= 6 && hour < 11) return "morning";
  if (hour >= 11 && hour < 17) return "afternoon";
  if (hour >= 17 && hour < 19) return "dusk";
  return "night";
}

/** The ground in each color's art. Printed by scripts/tint-scenes.py. */
const GROUNDS: Record<Exclude<StripId, "lagoon">, { day: string; night: string }> = {
  amber: { day: "#BA8A50", night: "#241507" },
  olive: { day: "#8A9D6D", night: "#101C12" },
  fig: { day: "#B78490", night: "#1F141C" },
  clay: { day: "#BB8674", night: "#231414" },
};

/** The house wears the accent color. Lagoon is how it was first painted. */
export function houseColors(sky: SkyName, accent?: string): HouseColors {
  const dark = sky === "dusk" || sky === "night";
  const strip = stripFor(accent);
  if (strip.id === "lagoon") return dark ? NIGHT : DAY;
  const room = ROOMS[strip.id][dark ? "dark" : "light"];
  const bar = { barBorder: room.border, barOn: room.soft, barOff: room.muted };
  return dark
    ? { ...NIGHT, ...bar, sub: strip.shades[6].fill, ground: GROUNDS[strip.id].night, bar: ROOMS[strip.id].dark.surface, barOnInk: strip.shades[5].fill }
    : { ...DAY, ...bar, text: room.text, sub: strip.shades[1].fill, ground: GROUNDS[strip.id].day, barOnInk: strip.accent };
}

/** The time, refreshed every minute while the screen is up. */
export function useMinute(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(id);
  }, []);
  return now;
}

const COUNT = ["zero", "one", "two", "three", "four", "five", "six"];
const weekday = (date: Date) => date.toLocaleDateString("en-US", { weekday: "long" });
const dayStart = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

type NextEvent = { title: string; start: string };
type LineInput = { now: Date; urgent: number; next?: NextEvent };

const needs = (count: number) => ({
  what: `${capital(COUNT[count] ?? String(count))} ${count === 1 ? "thing" : "things"}`,
  verb: count === 1 ? "needs" : "need",
});
const todayWord = (now: Date) => (now.getHours() >= 17 || now.getHours() < 5 ? "tonight" : "today");
const isMorning = (now: Date) => now.getHours() >= 5 && now.getHours() < 12;
const calm = (now: Date) => (isMorning(now) ? `A quiet ${weekday(now)}.` : `Nothing needs you ${todayWord(now)}.`);

/** "New Year's Eve" + " is Thursday." Null when there's nothing in the next six days. */
function nextWords(now: Date, next?: NextEvent): { title: string; rest: string } | null {
  if (!next) return null;
  const start = new Date(next.start);
  const days = Math.round((dayStart(start) - dayStart(now)) / 86_400_000);
  if (Number.isNaN(days) || days > 6) return null;
  const title = next.title.length > 34 ? `${next.title.slice(0, 33).trimEnd()}…` : next.title;
  const allDay = next.start.slice(11, 16) === "00:00" || next.start.length <= 10;
  const time = allDay ? "" : ` at ${start.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}`;
  if (days < 0 || (days === 0 && !allDay && start <= now)) return { title, rest: " is on now." };
  if (days === 0) return { title, rest: ` is today${time}.` };
  if (days === 1) return { title, rest: ` is tomorrow${time}.` };
  return { title, rest: isMorning(now) ? ` is in ${COUNT[days]} days.` : ` is ${weekday(start)}.` };
}

/** The line under the greeting: what needs you, then what's next. */
export function houseLine({ now, urgent, next }: LineInput): string {
  const { what, verb } = needs(urgent);
  const words = nextWords(now, next);
  return [urgent ? `${what} ${verb} you ${todayWord(now)}.` : calm(now), words && words.title + words.rest].filter(Boolean).join(" ");
}

export type LetterLink = "tasks" | "calendar" | "projects" | "notes" | "habits" | "plan" | "house";
export type LetterPart = { text: string; link?: LetterLink };

/** The letter that opens Home: short paragraphs, where the linked words open things. */
export function houseLetter(
  input: LineInput & {
    greeting: string;
    projects: number;
    openInProjects: number;
    /** ISO time of the last note, or "" */
    lastNote: string;
    habits: { done: number; total: number };
  },
): LetterPart[][] {
  const { now, urgent, next, projects, openInProjects, lastNote, habits } = input;
  const letter: LetterPart[][] = [[{ text: input.greeting }]];

  const { what, verb } = needs(urgent);
  const day: LetterPart[] = urgent ? [{ text: what, link: "tasks" }, { text: ` ${verb} you ${todayWord(now)}.` }] : [{ text: calm(now) }];
  const words = nextWords(now, next);
  if (words) day.push({ text: " " }, { text: words.title, link: "calendar" }, { text: words.rest });
  letter.push(day);

  if (projects) {
    const quiet = projects === 1 ? "it’s quiet" : projects === 2 ? "both are quiet" : "all of them are quiet";
    const busy = `${COUNT[openInProjects] ?? openInProjects} ${openInProjects === 1 ? "thing" : "things"} still open`;
    letter.push([
      { text: "You have " },
      { text: `${COUNT[projects] ?? projects} ${projects === 1 ? "project" : "projects"}`, link: "projects" },
      { text: ` going, ${openInProjects ? `with ${busy}` : `and ${quiet}`}.` },
    ]);
  }
  if (habits.total) {
    letter.push([
      { text: "You’ve kept " },
      { text: `${COUNT[habits.done] ?? habits.done} of ${COUNT[habits.total] ?? habits.total} habits`, link: "habits" },
      { text: " today." },
    ]);
  }
  if (lastNote) {
    const date = new Date(lastNote);
    const ago = Math.round((dayStart(now) - dayStart(date)) / 86_400_000);
    const when = ago <= 0 ? "today" : ago === 1 ? "yesterday" : `on ${date.toLocaleDateString("en-US", { month: "long", day: "numeric" })}`;
    letter.push([{ text: "You last wrote a " }, { text: "note", link: "notes" }, { text: ` ${when}.` }]);
  }
  letter.push([{ text: "Want to " }, { text: "plan tomorrow", link: "plan" }, { text: ", or " }, { text: "look around", link: "house" }, { text: "?" }]);
  return letter;
}

/** "Sunday evening" */
export function partOfDay(now: Date) {
  const hour = now.getHours();
  const part = hour < 5 || hour >= 22 ? "night" : hour < 12 ? "morning" : hour < 17 ? "afternoon" : "evening";
  return `${weekday(now)} ${part}`;
}
