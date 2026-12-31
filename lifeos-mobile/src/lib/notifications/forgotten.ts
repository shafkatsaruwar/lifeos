import type { Task } from "../../types";
import { taskIsOpen, toDateKey } from "../helpers";
import type { PlannedNotification } from "./types";

const DAY = 24 * 60 * 60_000;
/** Days after a task was made that it gets its own nudge. Older ones share the Saturday roundup. */
const NUDGE_DAYS = [1, 3, 7];
const AHEAD_DAYS = 14;
const EARLIEST = 9;
const LATEST = 21;
const ROUNDUP_HOUR = 11;
const SATURDAY = 6;

/** Each stage gets pushier. The lines take turns, so they don't fade into the wallpaper. */
const LINES: Record<number, { title: string; say: ((what: string, are: string) => string)[] }> = {
  1: {
    title: "Did you forget?",
    say: [
      (what) => `Hey, did you forget to do ${what.replace(/^\u201cdo /i, "“")}? Or do I have to get a baaraat for you?`,
      (what, are) => `${what} ${are} still waiting. Should I send a baaraat, or will you go on your own?`,
      (what) => `Did you forget ${what}? The dhol guy is asking if he should come.`,
    ],
  },
  3: {
    title: "The baaraat is getting ready",
    say: [
      (what, are) => `${what} ${are} still not done after three days. The dhol has started.`,
      (what, are) => `${what} ${are} three days old. The horse is getting tired.`,
    ],
  },
  7: {
    title: "The baaraat is outside",
    say: [
      (what, are) => `${what} ${are} a week old. Forty uncles are at your door. Do it, date it, or delete it.`,
      (what, are) => `${what} ${are} still not done after a whole week. The aunties are asking questions.`,
    ],
  },
};
/** No wedding jokes about these. */
const SERIOUS = /funeral|jana[zj]|burial|condolence|grave|hospital|doctor|clinic|surg|therap|medic|prescription|pharmac|refill|dentist|biopsy|scan\b|court|lawyer|attorney|police|immigra|visa\b|evict|divorce/i;

/** Open, sitting in the inbox, and with no day attached. */
const isForgettable = (task: Task) =>
  taskIsOpen(task) && !task.due && !task.place && !task.classId && (!task.project || task.project === "Inbox") && task.status !== "Waiting" && task.status !== "Blocked";

const dayAt = (from: Date, days: number, hour = 0) => new Date(from.getFullYear(), from.getMonth(), from.getDate() + days, hour);

function names(tasks: Task[]) {
  const quoted = tasks.map((task) => `“${task.title.trim()}”`);
  return quoted.length < 3 ? quoted.join(" and ") : `${quoted[0]} and ${quoted.length - 1} more`;
}

/**
 * Nudges for inbox tasks nobody put a date on: a day after, then on days 3 and 7, then one roundup on Saturdays.
 * Everything due a nudge on the same day shares one alert. A task's id is the time it was made.
 */
export function planForgottenTasks(tasks: Task[], now: Date): PlannedNotification[] {
  const waiting = tasks.filter(isForgettable).sort((a, b) => a.id - b.id);
  const planned: PlannedNotification[] = [];
  const add = (id: string, fireAt: Date, title: string, body: string, about: Task[]) => {
    if (fireAt.getTime() <= now.getTime() + 15_000) return;
    const one = about.length === 1;
    planned.push({ id: `task:${id}:${toDateKey(fireAt)}`, title, body, fireAt, payload: { category: "task", targetId: one ? String(about[0].id) : "", path: one ? `task/${about[0].id}` : "tasks" } });
  };

  for (let ahead = 0; ahead <= AHEAD_DAYS; ahead += 1) {
    const day = dayAt(now, ahead);
    const key = toDateKey(day);
    const ready = waiting.filter((task) => !task.followUpDate || task.followUpDate <= key);
    const age = (task: Task) => Math.round((day.getTime() - dayAt(new Date(task.id), 0).getTime()) / DAY);

    // Newest first: the one you just forgot leads.
    const due = ready.filter((task) => NUDGE_DAYS.includes(age(task))).sort((a, b) => age(a) - age(b) || a.id - b.id);
    if (due.length) {
      const stage = age(due[0]);
      // The same time of day it was written down, but never in the middle of the night.
      const made = new Date(due[0].id);
      const fireAt = new Date(day.getFullYear(), day.getMonth(), day.getDate(), made.getHours(), made.getMinutes());
      if (made.getHours() < EARLIEST) fireAt.setHours(EARLIEST, 0);
      if (made.getHours() >= LATEST) fireAt.setHours(LATEST, 0);
      const { title, say } = LINES[stage];
      const serious = due.some((task) => SERIOUS.test(task.title));
      const what = names(due);
      const are = due.length > 1 ? "are" : "is";
      add("nudge", fireAt, serious ? "Still open" : title, serious ? `${what} ${are} still on your list.` : say[day.getDate() % say.length](what, are), due);
    }

    const old = ready.filter((task) => age(task) > Math.max(...NUDGE_DAYS));
    if (day.getDay() === SATURDAY && old.length) {
      const body = old.length === 1
        ? `${names(old)} has been sitting there for ${age(old[0])} days. Do it, date it, or delete it.`
        : `${old.length} old tasks. The oldest is ${names([old[0]])}. Do them, date them, or delete them.`;
      add("spiderwebs", dayAt(day, 0, ROUNDUP_HOUR), "Spiderweb check", body, old);
    }
  }
  return planned;
}
