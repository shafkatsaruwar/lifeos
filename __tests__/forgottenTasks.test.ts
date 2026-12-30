import { planForgottenTasks } from "../lifeos-mobile/src/lib/notifications/forgotten";
import { planWorkspaceNotifications } from "../lifeos-mobile/src/lib/notifications/planner";
import type { Task } from "../lifeos-mobile/src/types";

const now = new Date(2026, 11, 30, 15, 0); // Wednesday, 3 PM
const task = (title: string, made: Date, more: Partial<Task> = {}): Task => ({ id: made.getTime(), title, project: "Inbox", status: "Not started", due: "", ...more });
const laundry = task("Laundry", new Date(2026, 11, 30, 14, 20));
const when = (date: Date) => `${date.getMonth() + 1}/${date.getDate()} ${date.getHours()}:${String(date.getMinutes()).padStart(2, "0")}`;
const plan = (tasks: Task[], at = now) => planForgottenTasks(tasks, at).map((item) => `${when(item.fireAt)} ${item.title}`);

it("nudges a day later, then day 3 and 7, then on Saturdays", () => {
  expect(plan([laundry])).toEqual(["12/31 14:20 Did you forget?", "1/2 14:20 The baaraat is getting ready", "1/6 14:20 The baaraat is outside", "1/9 11:00 Spiderweb check"]);
  const [first] = planForgottenTasks([laundry], now);
  expect(first.body).toMatch(/“Laundry”/);
  expect(first.payload).toEqual({ category: "task", targetId: String(laundry.id), path: `task/${laundry.id}` });
});
it("says his line", () => {
  const said = [28, 29, 30].map((day) => planForgottenTasks([task("Laundry", new Date(2026, 11, day, 14))], new Date(2026, 11, day, 15))[0].body);
  expect(said).toContain("Hey, did you forget to do “Laundry”? Or do I have to get a baaraat for you?");
  expect(new Set(said).size).toBe(3);
  const typed = planForgottenTasks([task("do laundry", new Date(2026, 11, 29, 14))], new Date(2026, 11, 29, 15))[0].body;
  expect(typed).toBe("Hey, did you forget to do “laundry”? Or do I have to get a baaraat for you?");
});
it.each<[string, Partial<Task>]>([
  ["done", { done: true }], ["canceled", { canceled: true }], ["dated", { due: "2027-01-05" }], ["in a project", { project: "Synapse" }], ["for a class", { classId: "c" }], ["waiting on someone", { status: "Waiting" }],
])("leaves a task alone when it's %s", (_, more) => expect(plan([{ ...laundry, ...more }])).toEqual([]));
it("never goes off at night", () => {
  expect(plan([task("a", new Date(2026, 11, 30, 2, 10))])[0]).toMatch(/^12\/31 9:00/);
  expect(plan([task("a", new Date(2026, 11, 29, 23, 40))])[0]).toMatch(/^12\/30 21:00/);
});
it("puts a brain dump in one alert that opens the list", () => {
  const dump = ["Laundry", "Trash", "Call bank"].map((title, index) => task(title, new Date(2026, 11, 30, 14, index)));
  const planned = planForgottenTasks(dump, now);
  expect(planned.filter((item) => when(item.fireAt).startsWith("12/31"))).toHaveLength(1);
  expect(planned[0].body).toContain("“Laundry” and 2 more");
  expect(planned[0].payload).toMatchObject({ targetId: "", path: "tasks" });
});
it("an old backlog only speaks up on Saturday", () => {
  const old = Array.from({ length: 40 }, (_, index) => task(`Old ${index}`, new Date(2026, 9, 1 + index, 10)));
  expect(plan(old)).toEqual(["1/2 11:00 Spiderweb check", "1/9 11:00 Spiderweb check"]);
  expect(planForgottenTasks(old, now)[0].body).toBe("40 old tasks. The oldest is “Old 0”. Do them, date them, or delete them.");
});
it("doesn't joke about serious things", () => {
  const [first] = planForgottenTasks([{ ...laundry, title: "Call doctor for baba" }], now);
  expect(first).toMatchObject({ title: "Still open", body: "“Call doctor for baba” is still on your list." });
});
it("waits for a follow-up date and survives the clocks changing", () => {
  expect(plan([{ ...laundry, followUpDate: "2027-01-05" }])).toEqual(["1/6 14:20 The baaraat is outside", "1/9 11:00 Spiderweb check"]);
  expect(plan([task("a", new Date(2027, 2, 13, 10))], new Date(2027, 2, 13, 12))[0]).toMatch(/^3\/14 10:00/);
});
it("follows its own switch", () => {
  const workspace = (notifications: object) => ({ tasks: [laundry], calendar: [], settings: { notifications } }) as never;
  expect(planWorkspaceNotifications(workspace({ enabled: true }), now)).toHaveLength(4);
  expect(planWorkspaceNotifications(workspace({ enabled: true, forgotten: false }), now)).toEqual([]);
  expect(planWorkspaceNotifications(workspace({}), now)).toEqual([]);
});
