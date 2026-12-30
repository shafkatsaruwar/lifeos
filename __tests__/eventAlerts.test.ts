import { buildInbox, planWorkspaceNotifications } from "../lifeos-mobile/src/lib/notifications/planner";
import type { CalendarEvent, NotificationPrefs } from "../lifeos-mobile/src/types";

const now = new Date(2026, 11, 30, 8, 0); // Wednesday, 8 AM
const event = (title: string, start: string, more: Partial<CalendarEvent> = {}): CalendarEvent => ({ id: title, title, start, ...more });
const space = (calendar: CalendarEvent[], prefs: NotificationPrefs = {}) => ({ tasks: [], calendar, settings: { notifications: { enabled: true, ...prefs } } }) as never;
const plan = (calendar: CalendarEvent[], prefs?: NotificationPrefs) => planWorkspaceNotifications(space(calendar, prefs), now);
const lines = (calendar: CalendarEvent[], prefs?: NotificationPrefs) => plan(calendar, prefs).map(({ fireAt, title, body }) => `${fireAt.getMonth() + 1}/${fireAt.getDate()} ${fireAt.getHours()}:${String(fireAt.getMinutes()).padStart(2, "0")} ${title}: ${body}`);

it("work at 10:15 gets the 15 minute heads up at 10", () => {
  expect(lines([event("Work shift", "2026-12-30T10:15")])).toEqual([
    "12/30 9:15 Coming up: starts in 1 hour — Work shift",
    "12/30 10:00 Work in 15 minutes: Hey! Work starts at 10:15 AM. Make sure you're on time and prepared.",
    "12/30 10:15 Starting now: Work shift",
  ]);
});
it.each<[string, Partial<CalendarEvent>, boolean]>([
  ["Work", {}, true], ["work at Macy's", {}, true], ["Closing shift", {}, true], ["Team standup", { calendarId: "cal-work" }, true],
  ["Work on essay", {}, false], ["Homework", {}, false], ["Workout", {}, false], ["Work", { linkedTaskId: 4 }, false],
])("%s %j is work: %s", (title, more, work) => {
  expect(plan([event(title, "2026-12-30T10:15", more)]).some((item) => item.id.endsWith(":work"))).toBe(work);
});
it("always gives work 15 minutes, but only once", () => {
  expect(lines([event("Work", "2026-12-30T10:15")], { leads: ["15m"] })).toHaveLength(1);
  expect(lines([event("Work", "2026-12-30T10:15")], { leads: ["exact"] })).toHaveLength(2);
  expect(lines([event("Work", "2026-12-30T10:15")], { calendar: false })).toEqual([]);
});
it("a weekly class buzzes every week, minus the skipped one", () => {
  const club = event("Class", "2026-09-01T14:00", { repeat: "weekly", repeatExceptions: ["2027-01-12"] });
  expect(lines([club], { leads: ["1h"] }).map((line) => line.split(" Coming")[0])).toEqual(["1/5 13:00", "1/19 13:00"]);
  expect(lines([{ ...club, repeatUntil: "2027-01-10" }], { leads: ["1h"] })).toHaveLength(1);
});
it("all-day things buzz at 9, not midnight", () => {
  for (const start of ["2027-01-01", "2027-01-01T00:00", "2027-01-01T00:00:00"]) {
    expect(lines([event("Mom's birthday", start)])).toEqual(["12/31 9:00 Tomorrow: Mom's birthday", "1/1 9:00 Today: Mom's birthday"]);
  }
  expect(lines([event("Mom's birthday", "2027-01-01")], { leads: ["5m"] })).toEqual(["1/1 9:00 Today: Mom's birthday"]);
});
it("a busy calendar keeps the soonest alerts and leaves room for the rest", () => {
  const daily = ["A", "B", "C"].map((title, index) => event(title, `2026-12-01T1${index}:00`, { repeat: "daily" }));
  const planned = plan(daily);
  expect(planned).toHaveLength(40);
  expect(new Set(planned.map((item) => item.id)).size).toBe(40);
  expect(planned.map((item) => +item.fireAt)).toEqual([...planned.map((item) => +item.fireAt)].sort((a, b) => a - b));
  expect(planned[39].fireAt < new Date(2027, 0, 4)).toBe(true);
});
it("the inbox shows this week's repeat", () => {
  expect(buildInbox(space([event("Class", "2026-09-02T14:00", { repeat: "weekly" }), event("Holiday", "2026-12-30")]), now).map((item) => [item.subtitle, item.whenLabel])).toEqual([["Holiday", "All day"], ["Class", "2:00 PM"], ["Class", "Wed, Jan 6"]]);
});
