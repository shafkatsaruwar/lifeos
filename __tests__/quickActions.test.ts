import { agendaLines, findMovable, finishTask, moveItem } from "../lifeos-mobile/src/lib/quickActions";
import { planWorkspaceNotifications } from "../lifeos-mobile/src/lib/notifications/planner";
import type { CalendarEvent, Task, Workspace } from "../lifeos-mobile/src/types";

const NOW = new Date(2026, 11, 27, 18, 0); // Sunday
const calendar: CalendarEvent[] = [
  { id: "q4", title: "Q4 Meeting", start: "2026-12-30T14:00", end: "2026-12-30T15:30", location: "Room 2" },
  { id: "class", title: "IT 510", start: "2026-12-07T18:00", end: "2026-12-07T20:00", repeat: "weekly", repeatExceptions: ["2026-12-14"] },
  { id: "google-1", title: "Dentist", start: "2026-12-29T10:00" },
  { id: "ical-uml-5", title: "Payroll", start: "2026-12-29T00:00" },
  { id: "old", title: "Q4 Meeting", start: "2026-12-01T14:00", end: "2026-12-01T15:00" },
];
const tasks: Task[] = [
  { id: 1, title: "Do the laundry", due: "2026-12-26" },
  { id: 2, title: "Old laundry", done: true, status: "Done" },
  { id: 3, title: "Call bank", due: "2026-12-30", startTime: "09:00" },
];
const state = { calendar, tasks };
const undone = (result: ReturnType<typeof moved>) => result.undo({ calendar: result.calendar, tasks: result.tasks });
const options = { now: NOW, subscriptionIds: ["uml"], newId: "new" };
const only = (name: string) => {
  const found = findMovable(calendar, tasks, name, NOW);
  expect(found).toHaveLength(1);
  return found[0];
};
const moved = (name: string, to: Parameters<typeof moveItem>[1]) => {
  const result = moveItem(only(name), to, state, options);
  if (!result.ok) throw new Error(result.message);
  return result;
};

describe("moving events", () => {
  it("keeps the length and details, and undo puts it back", () => {
    const result = moved("q4 meeting", { day: "2026-12-31", isWeekday: true, time: 900 });
    expect(result.calendar.find((e) => e.id === "q4")).toEqual({ ...calendar[0], start: "2026-12-31T15:00", end: "2026-12-31T16:30" });
    expect(undone(result)).toEqual(state);
  });

  it("changes only what was said", () => {
    expect(moved("q4", { day: "2027-01-04" }).calendar[0].start).toBe("2027-01-04T14:00");
    expect(moved("q4", { time: 600 }).calendar[0].start).toBe("2026-12-30T10:00");
    expect(moved("q4", { time: 600, minutes: 30 }).calendar[0].end).toBe("2026-12-30T10:30");
  });

  it("moves just the next date of a repeating event", () => {
    const result = moved("IT 510", { day: "2026-12-29", time: 1080 });
    expect(result.note).toContain("Only this one");
    expect(result.calendar.find((e) => e.id === "class")?.repeatExceptions).toEqual(["2026-12-14", "2026-12-28"]);
    const single = result.calendar.find((e) => e.id === "new");
    expect(single).toMatchObject({ title: "IT 510", start: "2026-12-29T18:00", end: "2026-12-29T20:00" });
    expect(single?.repeat).toBeUndefined();
    expect(undone(result)).toEqual(state);
  });

  it("won't touch synced events or move things into the past", () => {
    expect(moveItem(only("dentist"), { day: "2026-12-31" }, state, options)).toMatchObject({ ok: false });
    expect(moveItem(only("payroll"), { day: "2026-12-31" }, state, options)).toMatchObject({ ok: false });
    expect(moveItem(only("q4"), { day: "2026-12-27", time: 600 }, state, options)).toMatchObject({ ok: false });
  });
});

describe("tasks", () => {
  it("moves an open task and undoes it", () => {
    const result = moved("laundry", { day: "2027-01-01", isWeekday: true });
    expect(result.tasks[0]).toMatchObject({ due: "2027-01-01" });
    expect(undone(result).tasks[0].due).toBe("2026-12-26");
    expect(moved("call bank", { day: "2026-12-31" }).tasks[2]).toMatchObject({ due: "2026-12-31", startTime: "09:00" });
  });

  it("finishes only that task", () => {
    const next = finishTask(tasks, 1, NOW);
    expect(next[0]).toMatchObject({ done: true, status: "Done" });
    expect(next[2]).toBe(tasks[2]);
  });
});

describe("agenda", () => {
  it("lists events, then tasks, with overdue only for today", () => {
    expect(agendaLines(calendar, tasks, "2026-12-30", NOW)).toEqual(["2:00 PM: Q4 Meeting", "Task, 9:00 AM: Call bank"]);
    expect(agendaLines(calendar, tasks, "2026-12-28", NOW)).toEqual(["6:00 PM: IT 510"]);
    expect(agendaLines(calendar, tasks, "2026-12-27", NOW)).toEqual(["Overdue: Do the laundry"]);
    expect(agendaLines(calendar, tasks, "2026-12-29", NOW)).toEqual(["All day: Payroll", "10:00 AM: Dentist"]);
  });
});

describe("timed reminders", () => {
  const plan = (task: Task) =>
    planWorkspaceNotifications(
      { tasks: [task], calendar: [], settings: { notifications: { enabled: true, leads: ["exact"] } } } as unknown as Workspace,
      NOW,
    ).find((item) => item.id === "task:9:exact");

  it("buzzes at the task's time, or 9:00 without one", () => {
    expect(plan({ id: 9, title: "Call Mom", due: "2026-12-28", startTime: "17:00" })).toMatchObject({
      title: "Due now",
      fireAt: new Date(2026, 11, 28, 17, 0),
    });
    expect(plan({ id: 9, title: "Call Mom", due: "2026-12-28" })?.fireAt).toEqual(new Date(2026, 11, 28, 9, 0));
  });
});
