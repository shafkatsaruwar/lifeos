import {
  createApplication,
  moveApplicationStage,
  recordInteraction,
  stageLabel,
  updateApplication,
} from "./career/careerHelpers";
import type { CareerApplication, CareerHub, CareerStageId } from "./career/careerTypes";
import { addDays, daysBetween, takeDay } from "../../../lib/finance/days";
import { toDateKey } from "./helpers";

/** Careers is a field. Every application is a seed, and a reply makes it grow. */
export type Group = "growing" | "won" | "fresh" | "quiet" | "no" | "saved" | "withdrawn" | "archived";
export type Seed = {
  id: string;
  title: string;
  company: string;
  group: Group;
  /** Where it would be if it weren't archived. */
  was?: Group;
  stageId: CareerStageId;
  /** The day it was sent, YYYY-MM-DD. */
  day?: string;
  /** What's next, and when. */
  next?: string;
  due?: string;
  url?: string;
};
export type Change = (hub: CareerHub) => CareerHub | { error: string };

/** After this many days without a reply, it goes in the archive. */
export const FRESH_DAYS = 30;

export const GROUP_LABELS: Record<Group, string> = {
  growing: "Growing", won: "Got the job", fresh: "Still fresh", quiet: "Went quiet", no: "Said no", saved: "Saved for later", withdrawn: "You passed", archived: "Archived",
};
const GROUP_ORDER: Group[] = ["growing", "won", "fresh", "quiet", "no", "saved", "withdrawn", "archived"];

/** Stages worded as news, for "What happened?" */
export const NEWS: { stageId: CareerStageId; label: string }[] = [
  { stageId: "recruiter_screening", label: "Recruiter call" },
  { stageId: "assessment", label: "They sent a test" },
  { stageId: "hiring_manager", label: "Interview" },
  { stageId: "technical", label: "Technical interview" },
  { stageId: "final", label: "Final interview" },
  { stageId: "offer", label: "Got an offer" },
  { stageId: "accepted", label: "Took the job" },
  { stageId: "rejected", label: "They said no" },
  { stageId: "withdrawn", label: "I passed on it" },
  { stageId: "applied", label: "No reply yet" },
];

/** Dates are stored as a day or as a full timestamp. */
function dayOf(value?: string): string | undefined {
  if (!value) return undefined;
  if (/^\d{4}-\d{2}-\d{2}(T00:00:00(\.000)?Z)?$/.test(value)) return value.slice(0, 10);
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : toDateKey(date);
}

function groupOf(app: CareerApplication, old: boolean): Group {
  if (app.stageId === "accepted") return "won";
  if (app.stageId === "withdrawn") return "withdrawn";
  if (app.stageId === "rejected" || app.outcome === "rejected") return "no";
  if (app.stageId === "saved") return "saved";
  if (app.stageId === "applied" || !app.stageId) return old ? "quiet" : "fresh";
  return "growing";
}

export function readField(hub: CareerHub, today: string, mondayFirst = false) {
  const companies = new Map(hub.companies.map((company) => [company.id, company.name]));
  const contacted = new Map<string, string>();
  const seeds = hub.applications
    .map((app): Seed => {
      const day = dayOf(app.appliedAt);
      // Hearing back, following up or bringing it back starts the month over. No date counts as new, so it doesn't disappear.
      const touched = [day, dayOf(app.lastContactAt), dayOf(app.backAt)].filter((item) => item !== undefined).sort().at(-1);
      const old = Boolean(touched && daysBetween(touched, today) > FRESH_DAYS);
      const group = groupOf(app, old);
      const due = dayOf(app.nextActionDueAt);
      // A reminder keeps it out, and so does an interview or an offer.
      const archived = old && !due && ["quiet", "no", "withdrawn"].includes(group);
      if (app.lastContactAt) contacted.set(app.id, app.lastContactAt);
      return {
        id: app.id,
        title: app.jobTitle?.trim() || "Untitled role",
        company: companies.get(app.companyId) ?? "",
        group: archived ? "archived" : group,
        was: archived ? group : undefined,
        stageId: app.stageId ?? "applied",
        day,
        next: app.nextAction?.trim() || undefined,
        due,
        url: app.jobUrl,
      };
    })
    .sort((a, b) => (b.day ?? "").localeCompare(a.day ?? ""));
  const count = (group: Group) => seeds.filter((seed) => seed.group === group).length;
  const back = (new Date(`${today}T12:00:00Z`).getUTCDay() + (mondayFirst ? 6 : 0)) % 7;
  const week = Array.from({ length: 7 }, (_, index) => {
    const day = addDays(today, index - back);
    return { day, letter: "SMTWTFS"[new Date(`${day}T12:00:00Z`).getUTCDay()], count: seeds.filter((seed) => seed.day === day && seed.group !== "saved").length };
  });
  return {
    seeds,
    /** Everything that was really sent. */
    planted: seeds.length - count("saved"),
    counts: GROUP_ORDER.map((group) => ({ group, count: count(group) })),
    growing: seeds.filter((seed) => seed.group === "growing").sort((a, b) => (a.due ?? "9").localeCompare(b.due ?? "9")),
    /** Reminders for the rest, once their day comes. */
    due: seeds.filter((seed) => seed.due && seed.due <= today && ["fresh", "quiet", "saved"].includes(seed.group)),
    /** One to two weeks old, no reply, and no nudge sent yet. */
    nudge: seeds.filter((seed) => {
      if (seed.group !== "fresh" || !seed.day || seed.due || contacted.has(seed.id)) return false;
      const age = daysBetween(seed.day, today);
      return age >= 7 && age < 14;
    }),
    week,
  };
}
export type Field = ReturnType<typeof readField>;

export function headline({ planted, growing, counts }: Field): { title: string; line: string } {
  const count = (group: Group) => counts.find((item) => item.group === group)?.count ?? 0;
  const fresh = count("fresh");
  const soil = `${planted} planted.${fresh ? ` ${fresh} ${fresh === 1 ? "is" : "are"} still fresh.` : ""}`;
  if (growing.length) return { title: `${growing.length} ${growing.length === 1 ? "is" : "are"} growing`, line: soil };
  if (count("won")) return { title: "You got one", line: soil };
  if (fresh) return { title: `${fresh} still fresh`, line: `${planted} planted so far.` };
  return planted ? { title: "Time to plant", line: `${planted} planted so far.` } : { title: "Start planting", line: "Every job you apply to goes in the ground here." };
}

const capital = (text: string) => (text ? text[0].toUpperCase() + text.slice(1) : "");

/** "Applied at Fidelity, help desk yesterday". Plain rules, no AI. */
export function parseApplied(raw: string, today: string): { company: string; title: string; day: string; url?: string } | { error: string } | null {
  if (!raw.trim()) return null;
  const url = /https?:\/\/\S+/i.exec(raw)?.[0];
  const [undated, day] = takeDay(raw.replace(/https?:\/\/\S+/i, " ").replace(/[.!\s]+$/, ""), today);
  const said = /^(?:i )?(?:just )?(?:applied|apply|submitted)(?: (at|to|with|for))?\s+/i.exec(undated.trim());
  const text = undated.trim().slice(said?.[0].length ?? 0).replace(/\s+/g, " ").replace(/\s*,\s*$/, "");
  const jobFirst = said?.[1]?.toLowerCase() === "for";
  const cut = (pattern: RegExp): [string, string] | null => {
    const match = pattern.exec(text);
    return match && match[1].trim() && match[2].trim() ? [match[1].trim(), match[2].trim()] : null;
  };
  const listed = cut(/^(.+?)(?:,| [-–—] )(.+)$/);
  const jobAtCompany = () => cut(/^(.+) (?:at|with) (.+)$/i)?.reverse();
  const companyForJob = () => cut(/^(.+?) (?:for|as)(?: an?| the)? (.+)$/i);
  const companyFirst = Boolean(said?.[1]) && !jobFirst;
  const pair = listed ? (jobFirst ? [listed[1], listed[0]] : listed) : companyFirst ? companyForJob() ?? jobAtCompany() : jobAtCompany() ?? companyForJob();
  if (!pair) return { error: "Say the company and the job, like Fidelity, help desk." };
  return { company: capital(pair[0]).slice(0, 120), title: capital(pair[1]).slice(0, 160), day, url };
}

export const plant = (entry: { company: string; title: string; day: string; url?: string }): Change => (hub) =>
  createApplication(hub, { companyName: entry.company, jobTitle: entry.title, appliedAt: entry.day, jobUrl: entry.url });

export const news = (id: string, stageId: CareerStageId): Change => (hub) => {
  const next = moveApplicationStage(hub, id, stageId);
  if ("error" in next || ["offer", "accepted", "rejected", "withdrawn"].includes(stageId)) return next;
  // Back in play after a no.
  return { ...next, applications: next.applications.map((app) => (app.id === id ? { ...app, outcome: "none" as const } : app)) };
};

/** Out of the archive for another month. A no goes back to waiting on a reply. */
export const bringBack = (id: string, today: string): Change => (hub) => {
  const next = news(id, "applied")(hub);
  return "error" in next ? next : updateApplication(next, id, { backAt: today });
};

export const remind = (id: string, day: string | null): Change => (hub) =>
  updateApplication(hub, id, { nextAction: day ? hub.applications.find((app) => app.id === id)?.nextAction || "Follow up" : undefined, nextActionDueAt: day ?? undefined });

export const followedUp = (id: string): Change => (hub) => {
  if (!hub.applications.some((app) => app.id === id)) return { error: "That one isn't there anymore." };
  return remind(id, null)(recordInteraction(hub, { interactionType: "follow_up", applicationId: id }));
};

export { stageLabel };

export type Dot = { x: number; y: number; size: number; depth: number };

/** Rows of seeds running back to the hills. Closest first, and always at least `count` of them. */
export function fieldDots(count: number, width: number, top: number, height: number): Dot[] {
  const rows = 20;
  const lay = (spread: number) => {
    const dots: Dot[] = [];
    for (let row = 0; row < rows; row += 1) {
      const depth = row / (rows - 1);
      const size = 1.8 + depth * 4.6;
      const gap = (size * 1.95 + 2.2) * spread;
      const y = top + depth ** 1.55 * height;
      for (let x = (width * 0.52 + (row % 2 ? gap / 2 : 0)) % gap; x < width; x += gap) dots.push({ x, y, size, depth });
    }
    return dots;
  };
  const wanted = Math.max(count, Math.round(width * 0.9));
  let [low, high] = [0.2, 8];
  for (let step = 0; step < 24; step += 1) {
    const middle = (low + high) / 2;
    if (lay(middle).length >= wanted) low = middle;
    else high = middle;
  }
  // A little shuffle, so new and old mix where they meet.
  const shuffle = (index: number) => ((Math.sin(index * 12.9898) * 43758.5453) % 1) * 0.17;
  return lay(low).map((dot, index) => ({ dot, near: dot.depth + shuffle(index) })).sort((a, b) => b.near - a.near).map(({ dot }) => dot);
}
