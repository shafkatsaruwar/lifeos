import type { CalendarEvent, Task } from "../types";
import { eventOccursOnDate, formatDueDate, formatEventTime, taskIsOpen, toDateKey } from "./helpers";
import { clock, findByName, stamp, type When } from "./quickCommand";
import { expandEventsInRange, parseOccurrenceId } from "./recurrence";

/** What a "move" command can act on. A repeating event is offered as its next occurrence. */
export type Movable = { kind: "event"; title: string; event: CalendarEvent } | { kind: "task"; title: string; task: Task };

export type MoveResult =
  | { ok: false; message: string }
  | { ok: true; when: string; note?: string; calendar: CalendarEvent[]; tasks: Task[]; undo: Undo };

/** Puts back only what the command changed, on top of whatever has changed since. */
export type Undo = (now: { calendar: CalendarEvent[]; tasks: Task[] }) => { calendar: CalendarEvent[]; tasks: Task[] };

const DAY_MS = 86_400_000;
// Wall-clock math in UTC, so daylight saving never shifts an event by an hour.
const wall = (value: string) => Date.parse(`${value.slice(0, 16)}Z`);
const unwall = (ms: number) => new Date(ms).toISOString().slice(0, 16);

export function whenText(day: string, time?: string) {
  const date = new Date(`${day}T12:00`).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
  return time ? `${date} at ${formatEventTime(`${day}T${time}`)}` : date;
}

/** Upcoming events and open tasks with that name. */
export function findMovable(calendar: CalendarEvent[], tasks: Task[], name: string, now = new Date()): Movable[] {
  const today = toDateKey(now);
  const seen = new Set<string>();
  const events = expandEventsInRange(calendar, today, toDateKey(new Date(now.getTime() + 370 * DAY_MS)))
    .sort((a, b) => a.start.localeCompare(b.start))
    .filter((event) => {
      if ((event.end ?? event.start) <= stamp(now)) return false;
      const { seriesId } = parseOccurrenceId(event.id);
      return !seen.has(seriesId) && Boolean(seen.add(seriesId));
    });
  const items: Movable[] = [
    ...events.map((event) => ({ kind: "event" as const, title: event.title, event })),
    ...tasks.filter(taskIsOpen).map((task) => ({ kind: "task" as const, title: task.title, task })),
  ];
  return findByName(items, (item) => item.title, name);
}

export const movableLabel = (item: Movable) =>
  item.kind === "task"
    ? `${item.title} (task, ${formatDueDate(item.task.due).toLowerCase()})`
    : `${item.title} (${new Date(item.event.start).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })})`;

/** Synced calendars get rewritten on the next sync, so a move there wouldn't last. */
function isSynced(event: CalendarEvent, subscriptionIds: string[]) {
  return /^(?:google|outlook|icloud)-/.test(event.id) || subscriptionIds.some((id) => event.id.startsWith(`ical-${id}-`));
}

export function moveItem(
  item: Movable,
  to: When,
  state: { calendar: CalendarEvent[]; tasks: Task[] },
  options: { now?: Date; subscriptionIds?: string[]; newId?: string } = {},
): MoveResult {
  const now = options.now ?? new Date();
  const nowStamp = stamp(now);
  const passed = { ok: false as const, message: "That time has already passed. Pick a later one." };
  const weekLater = (day: string) => unwall(wall(`${day}T00:00`) + 7 * DAY_MS).slice(0, 10);

  if (item.kind === "task") {
    const before = item.task;
    const startTime = to.time != null ? clock(to.time) : before.startTime;
    const dueDay = before.due?.slice(0, 10);
    let due = to.day ?? (dueDay && dueDay >= toDateKey(now) ? dueDay : toDateKey(now));
    if (startTime && `${due}T${startTime}` <= nowStamp) {
      if (!to.isWeekday) return passed;
      due = weekLater(due);
    }
    const patch = { due, startTime };
    return {
      ok: true,
      when: whenText(due, startTime),
      calendar: state.calendar,
      tasks: state.tasks.map((task) => (task.id === before.id ? { ...task, ...patch } : task)),
      undo: (latest) => ({
        ...latest,
        tasks: latest.tasks.map((task) => (task.id === before.id ? { ...task, due: before.due, startTime: before.startTime } : task)),
      }),
    };
  }

  const { event } = item;
  if (isSynced(event, options.subscriptionIds ?? [])) {
    return { ok: false, message: `“${event.title}” comes from a synced calendar. Move it there, or the next sync will put it back.` };
  }
  const { seriesId, dateKey } = parseOccurrenceId(event.id);
  const master = state.calendar.find((entry) => entry.id === seriesId);
  if (!master) return { ok: false, message: "I couldn’t find that event anymore." };

  let day = to.day ?? event.start.slice(0, 10);
  const time = to.time != null ? clock(to.time) : event.start.slice(11, 16) || "09:00";
  if (`${day}T${time}` <= nowStamp) {
    if (!to.isWeekday) return passed;
    day = weekLater(day);
  }
  const start = `${day}T${time}`;
  const length = to.minutes != null ? to.minutes * 60_000 : event.end ? wall(event.end) - wall(event.start) : null;
  const end = length == null ? undefined : unwall(wall(start) + length);

  if (!dateKey) {
    return {
      ok: true,
      when: whenText(day, time),
      tasks: state.tasks,
      calendar: state.calendar.map((entry) => (entry.id === master.id ? { ...entry, start, end } : entry)),
      undo: (latest) => ({
        ...latest,
        calendar: latest.calendar.map((entry) => (entry.id === master.id ? { ...entry, start: master.start, end: master.end } : entry)),
      }),
    };
  }

  // Repeating: skip this one date and add a single event in its place.
  const id = options.newId ?? `lifeos-${Date.now()}`;
  const single: CalendarEvent = {
    ...master,
    id,
    start,
    end,
    repeat: undefined,
    repeatUntil: undefined,
    repeatExceptions: undefined,
    weekdaysOnly: undefined,
  };
  return {
    ok: true,
    when: whenText(day, time),
    note: "Only this one moved. The rest of the series stays put.",
    tasks: state.tasks,
    calendar: [
      ...state.calendar.map((entry) =>
        entry.id === master.id ? { ...entry, repeatExceptions: [...(entry.repeatExceptions ?? []), dateKey] } : entry,
      ),
      single,
    ],
    undo: (latest) => ({
      ...latest,
      calendar: latest.calendar
        .filter((entry) => entry.id !== id)
        .map((entry) =>
          entry.id === master.id ? { ...entry, repeatExceptions: entry.repeatExceptions?.filter((key) => key !== dateKey) } : entry,
        ),
    }),
  };
}

export const finishTask = (tasks: Task[], id: number, now = new Date()): Task[] =>
  tasks.map((task) => (task.id === id ? { ...task, done: true, status: "Done", completedAt: now.toISOString() } : task));

/** One line per event, then per task due. Today also lists what's overdue. */
export function agendaLines(calendar: CalendarEvent[], tasks: Task[], day: string, now = new Date()): string[] {
  const isToday = day === toDateKey(now);
  const events = expandEventsInRange(calendar, day, day)
    .filter((event) => eventOccursOnDate(event, day))
    .sort((a, b) => a.start.localeCompare(b.start))
    .map((event) => {
      const allDay = event.start.slice(0, 10) < day || event.start.slice(11, 16) === "00:00";
      return `${allDay ? "All day" : formatEventTime(event.start)}: ${event.title}`;
    });
  const due = tasks
    .filter((task) => taskIsOpen(task) && task.due && (isToday ? task.due.slice(0, 10) <= day : task.due.slice(0, 10) === day))
    .sort((a, b) => `${a.due}${a.startTime ?? ""}`.localeCompare(`${b.due}${b.startTime ?? ""}`))
    .map((task) => {
      const late = task.due!.slice(0, 10) < day;
      return `${late ? "Overdue" : task.startTime ? `Task, ${formatEventTime(`${day}T${task.startTime}`)}` : "Task"}: ${task.title}`;
    });
  return [...events, ...due];
}
