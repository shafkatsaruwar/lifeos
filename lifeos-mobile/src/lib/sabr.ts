import type Feather from "@expo/vector-icons/Feather";
import { addDays, daysBetween, isDay } from "../../../lib/finance/days";
import type { Task } from "../types";
import { taskIsOpen } from "./helpers";

/** "2027: A Cup of Sabr". A quiet place to sit down for two minutes. No points, no streaks, nothing is ever late. */
export const SABR_TITLE = "2027: A Cup of Sabr";
export const NOTHING_YET = "Nothing here yet. Start small.";

export type Kind =
  | "focus" | "reminder" | "note"
  | "skill" | "cert" | "portfolio"
  | "med" | "visit" | "feel" | "meal" | "question"
  | "project"
  | "dua" | "prayer" | "thanks" | "thought" | "nudge" | "journal"
  | "family" | "talk" | "goal" | "friend" | "hope"
  | "win";
export const STATUSES = ["Active", "Paused", "Waiting", "Finished", "Let Go"] as const;
export type Status = (typeof STATUSES)[number];

export type Item = {
  id: string;
  kind: Kind;
  text: string;
  note?: string;
  /** YYYY-MM-DD */
  day?: string;
  /** The day it was checked off. For everyday things, that only counts for that day. */
  done?: string;
  /** ISO time it was added. */
  at: string;
  /** Projects only. */
  about?: string;
  status?: Status;
  next?: string;
};
export const QUESTIONS = [
  { key: "heavy", ask: "What felt heavy this week?" },
  { key: "energy", ask: "What gave me energy?" },
  { key: "handled", ask: "What did I handle well?" },
  { key: "attention", ask: "What needs my attention?" },
  { key: "kind", ask: "What is one kind thing I can do next week?" },
] as const;
export type Week = Partial<Record<(typeof QUESTIONS)[number]["key"], string>>;
export type Sabr = { items: Item[]; weeks: Record<string, Week>; settings: { body?: boolean } };
export type Patch = Record<string, unknown>;

export type Group = {
  kind: Kind;
  title: string;
  add: string;
  /** "once" stays done. "daily" is fresh again tomorrow. */
  check?: "once" | "daily";
  dated?: boolean;
  long?: boolean;
  empty?: string;
};
export type SectionKey = "home" | "work" | "body" | "projects" | "faith" | "people" | "tea";
export type Section = { key: SectionKey; title: string; line: string; icon: keyof typeof Feather.glyphMap; groups: Group[] };

export const SECTIONS: Section[] = [
  {
    key: "home", title: "Home Base", line: "The small stuff that keeps life running.", icon: "home",
    groups: [
      { kind: "reminder", title: "Small reminders", add: "Remember to…", check: "once", dated: true },
      { kind: "note", title: "Quick notes", add: "Put it down here…", long: true },
    ],
  },
  {
    key: "work", title: "Work & Direction", line: "Where you're headed, one step at a time.", icon: "compass",
    groups: [
      { kind: "skill", title: "Career skills", add: "Something to learn…", check: "once" },
      { kind: "cert", title: "Certifications", add: "One you have or want…", check: "once", dated: true },
      { kind: "portfolio", title: "Portfolio work", add: "Something to show…", check: "once", dated: true },
    ],
  },
  {
    key: "body", title: "Body & Energy", line: "How you're doing, in your own words.", icon: "sun",
    groups: [
      { kind: "med", title: "Medication", add: "What, and when…", check: "daily" },
      { kind: "meal", title: "Food and water", add: "A glass of water with lunch…", check: "daily" },
      { kind: "feel", title: "How I feel", add: "Sore, tired, good, anything…", long: true },
      { kind: "visit", title: "Appointments", add: "Who you're seeing…", check: "once", dated: true },
      { kind: "question", title: "Things to ask", add: "Ask about…", check: "once" },
    ],
  },
  { key: "projects", title: "Projects & Play", line: "Two at a time is plenty.", icon: "feather", groups: [{ kind: "project", title: "Projects", add: "Name it…", dated: true }] },
  {
    key: "faith", title: "Faith & Inner Life", line: "A quiet corner. Nothing here is counted.", icon: "moon",
    groups: [
      { kind: "dua", title: "Dua", add: "Something to ask for…", long: true },
      { kind: "prayer", title: "Prayer notes", add: "A note about prayer…", long: true },
      { kind: "thanks", title: "Gratitude", add: "Alhamdulillah for…", long: true },
      { kind: "thought", title: "Thoughts", add: "What's on your mind…", long: true },
      { kind: "nudge", title: "Reminders to myself", add: "Remind myself that…", long: true },
      { kind: "journal", title: "Journal", add: "Dear me…", long: true, empty: "This part is just for you. Write one line, or ten." },
    ],
  },
  {
    key: "people", title: "People & Future", line: "The people you love, and the life you're building.", icon: "heart",
    groups: [
      { kind: "family", title: "Family", add: "Something for the family…", check: "once", dated: true },
      { kind: "talk", title: "Important conversations", add: "Talk to…", check: "once", dated: true },
      { kind: "goal", title: "Marriage and personal goals", add: "Something you want…", check: "once" },
      { kind: "friend", title: "Friendships", add: "Check in on…", check: "once", dated: true },
      { kind: "hope", title: "Long-term hopes", add: "One day…", long: true },
    ],
  },
  { key: "tea", title: "Weekly Tea", line: "Five soft questions. Skip any of them.", icon: "coffee", groups: [] },
];

const GROUPS = new Map<Kind, Group>([
  ...SECTIONS.flatMap((section) => section.groups.map((group) => [group.kind, group] as const)),
  ["focus", { kind: "focus", title: "Today's focus", add: "One thing is enough…", check: "once" }],
  ["win", { kind: "win", title: "A win", add: "Something that went well…" }],
]);
export const groupOf = (kind: Kind) => GROUPS.get(kind)!;
const BODY = new Set(SECTIONS.find((section) => section.key === "body")!.groups.map((group) => group.kind));

type Raw = Record<string, any>;
const object = (value: unknown): Raw => (value && typeof value === "object" ? (value as Raw) : {});

/** Skips anything unreadable. It stays in the cloud, because things are saved one by one. */
export function readSabr(raw: unknown): Sabr {
  const root = object(raw);
  const weeks = Object.entries(object(root.weeks)).filter(([key]) => isDay(key));
  return {
    items: Object.entries(object(root.items))
      .filter(([, item]) => typeof item?.text === "string" && GROUPS.has(item.kind) && typeof item.at === "string")
      .map(([id, item]) => ({ ...item, id, ...(item.kind === "project" ? { status: STATUSES.includes(item.status) ? item.status : "Paused" } : {}) }) as Item)
      .sort((a, b) => b.at.localeCompare(a.at)),
    weeks: Object.fromEntries(weeks.map(([key, week]) => [key, Object.fromEntries(QUESTIONS.filter((item) => typeof week?.[item.key] === "string" && week[item.key]).map((item) => [item.key, week[item.key]]))])),
    settings: { body: root.settings?.body === true },
  };
}

/** Firebase refuses undefined. */
export const putItem = (item: Item): Patch => {
  const { id, ...rest } = item;
  return { [`items/${id}`]: Object.fromEntries(Object.entries(rest).filter(([, value]) => value !== undefined && value !== "")) };
};
export const dropItem = (id: string): Patch => ({ [`items/${id}`]: null });
export const newItem = (kind: Kind, text: string, more: Partial<Item> = {}): Item => {
  const at = new Date().toISOString();
  return { id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`, kind, text: text.trim(), at, ...more };
};

export const isDone = (item: Item, today: string) => (groupOf(item.kind).check === "daily" ? item.done === today : Boolean(item.done));
export const toggle = (item: Item, today: string): Patch => putItem({ ...item, done: isDone(item, today) ? undefined : today });

export const focusFor = (items: Item[], today: string) => items.find((item) => item.kind === "focus" && item.day === today);

/** Two at a time. A third one means another gets to rest. */
export const ACTIVE_LIMIT = 2;
export const activeProjects = (items: Item[]) => items.filter((item) => item.kind === "project" && item.status === "Active");
export const mustRest = (items: Item[], id?: string) => {
  const others = activeProjects(items).filter((item) => item.id !== id);
  return others.length >= ACTIVE_LIMIT ? others : [];
};
export const startProject = (items: Item[], name: string) => newItem("project", name, { status: mustRest(items).length ? "Paused" : "Active" });
/** Finishing one is a win, so it remembers the day. */
export const withStatus = (item: Item, status: Status, today: string): Item => ({ ...item, status, done: status === "Finished" ? (item.done ?? today) : undefined });
/** LifeOS projects that aren't in here yet. */
export const canBringIn = (items: Item[], names: string[]) => {
  const here = new Set(items.filter((item) => item.kind === "project").map((item) => item.text.trim().toLowerCase()));
  return names.filter((name) => name.trim() && !here.has(name.trim().toLowerCase()));
};

/** Errands are normal LifeOS tasks, so they get due dates, places and everything else. */
export const ERRANDS = "Errands";
export const errands = (tasks: Task[]) => tasks.filter((task) => task.project === ERRANDS);

export type Coming = { id: string; text: string; day: string; section?: SectionKey; taskId?: number };
const sectionOf = (kind: Kind) => SECTIONS.find((section) => section.groups.some((group) => group.kind === kind))?.key;

/** The next few things with a day. Ones whose day went by come last, and nobody calls them late. */
export function comingUp(data: Sabr, tasks: Task[], today: string, most = 3): Coming[] {
  const mine = data.items
    .filter((item) => item.day && groupOf(item.kind).dated && !item.done && (item.kind !== "project" || item.status === "Active") && (data.settings.body || !BODY.has(item.kind)))
    // What it's for stays inside Body & Energy.
    .map((item): Coming => ({ id: item.id, text: item.kind === "visit" ? "An appointment" : item.text, day: item.day!, section: sectionOf(item.kind) }));
  const theirs = errands(tasks).filter((task) => taskIsOpen(task) && isDay(task.due?.slice(0, 10))).map((task): Coming => ({ id: `task${task.id}`, text: task.title, day: task.due!.slice(0, 10), taskId: task.id }));
  const all = [...mine, ...theirs].filter((item) => daysBetween(today, item.day) <= 14).sort((a, b) => a.day.localeCompare(b.day));
  return [...all.filter((item) => item.day >= today), ...all.filter((item) => item.day < today)].slice(0, most);
}

export function dayWords(day: string, today: string): string {
  const away = daysBetween(today, day);
  if (away === 0) return "Today";
  if (away === 1) return "Tomorrow";
  if (away < 0) return "Whenever you're ready";
  return new Date(`${day}T12:00:00`).toLocaleDateString("en-US", away < 7 ? { weekday: "long" } : { month: "short", day: "numeric" });
}

/** One thing. A project's next step if there is one, or else an errand. */
export function nextStep(data: Sabr, tasks: Task[]): { text: string; from: string; item?: Item; taskId?: number } | null {
  const project = activeProjects(data.items).filter((item) => item.next).sort((a, b) => (a.day ?? "9").localeCompare(b.day ?? "9"))[0];
  if (project) return { text: project.next!, from: project.text, item: project };
  const task = errands(tasks).filter(taskIsOpen).sort((a, b) => (a.due || "9").localeCompare(b.due || "9"))[0];
  return task ? { text: task.title, from: "Errand", taskId: task.id } : null;
}

export type Win = { id: string; text: string; day: string; item?: Item };
/** From the last two weeks. Nothing from Body & Energy shows up here. */
export function recentWins(data: Sabr, tasks: Task[], today: string, most = 3): Win[] {
  const mine = data.items
    .filter((item) => item.kind === "win" || (item.done && groupOf(item.kind).check !== "daily" && !BODY.has(item.kind)))
    .map((item): Win => ({ id: item.id, text: item.kind === "project" ? `Finished ${item.text}` : item.text, day: item.done ?? item.day ?? item.at.slice(0, 10), item: item.kind === "win" ? item : undefined }));
  const theirs = errands(tasks).filter((task) => !taskIsOpen(task) && !task.canceled && task.completedAt).map((task): Win => ({ id: `task${task.id}`, text: task.title, day: task.completedAt!.slice(0, 10) }));
  return [...mine, ...theirs].filter((win) => daysBetween(win.day, today) <= 14).sort((a, b) => b.day.localeCompare(a.day)).slice(0, most);
}

export function weekOf(today: string, mondayFirst = false): string {
  const at = new Date(`${today}T12:00:00Z`).getUTCDay();
  return addDays(today, -((at + (mondayFirst ? 6 : 0)) % 7));
}
export const putAnswer = (week: string, key: string, text: string): Patch => ({ [`weeks/${week}/${key}`]: text.trim() || null });
/** A different unanswered question each day, or nothing once they're all answered. */
export function teaPrompt(week: Week | undefined, today: string): string | null {
  const left = QUESTIONS.filter((item) => !week?.[item.key]);
  return left.length ? left[daysBetween("2026-01-01", today) % left.length].ask : null;
}
