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

describe("leaving for work", () => {
  const macys = { name: "Macy's", minutes: 35 };
  const it2 = { name: "Tufts IT", minutes: 50 };
  const leave = (more: Partial<CalendarEvent>, title: string, jobs = [macys]) => plan([event(title, "2026-12-30T10:15", more)], { jobs }).find((item) => item.id.endsWith(":leave"));
  it("says when to go, with 10 minutes to spare", () => {
    const go = leave({}, "Work shift")!;
    expect([go.fireAt.getHours(), go.fireAt.getMinutes()]).toEqual([9, 30]);
    expect(`${go.title}. ${go.body}`).toBe("Leave now for work. It takes 35 minutes and you start at 10:15 AM. Go now and you'll be 10 minutes early.");
  });
  it("a shift only named after the job counts as work", () => {
    for (const title of ["Macys", "Macy’s closing"]) expect(plan([event(title, "2026-12-30T10:15")], { jobs: [macys] }).map((item) => item.title)).toEqual(expect.arrayContaining(["Leave now for work", "Work in 15 minutes"]));
    expect(leave({ location: "Macy's" }, "Buy a gift")).toBeUndefined();
    expect(leave({}, "Return shoes at Macy's")).toBeUndefined();
  });
  it("keeps two jobs apart, and doesn't guess", () => {
    const both = [macys, it2];
    expect(leave({ location: "Macy's Downtown" }, "Work shift", both)?.body).toContain("35 minutes to get to Macy's and");
    expect(leave({}, "Work at Tufts IT", both)?.body).toContain("50 minutes to get to Tufts IT and");
    expect(leave({}, "Work shift", both)).toBeUndefined();
    expect(plan([event("Work shift", "2026-12-30T10:15")], { jobs: both }).some((item) => item.title === "Work in 15 minutes")).toBe(true);
  });
  it("new job, old one removed: the same shifts follow the new one", () => expect(leave({}, "Work shift", [it2])?.body).toContain("It takes 50 minutes and"));
  it("no trip from home or for a video call", () => {
    expect(leave({}, "Work", [{ name: "Remote", minutes: 0 }])).toBeUndefined();
    expect(leave({ url: "https://zoom.us/j/1" }, "Work")).toBeUndefined();
  });
});
