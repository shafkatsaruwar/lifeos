import { planNoSpendAlerts, scoreLine, withVisit, type Visit } from "../lifeos-mobile/src/lib/noSpend";
import type { Place } from "../lifeos-mobile/src/lib/placePlan";
import type { CalendarEvent } from "../lifeos-mobile/src/types";

const now = new Date(2026, 11, 31, 12);
const place = (name: string, noSpend = true): Place => ({ name, latitude: 42, longitude: -71, noSpend });
const shift = (day: string, more: Partial<CalendarEvent> = {}): CalendarEvent => ({ id: "s", title: "Work shift", start: `${day}T14:00`, end: `${day}T22:00`, location: "Macy's", calendarId: "cal-work", ...more }) as CalendarEvent;
const buzzes = (name: string, calendar: CalendarEvent[] = [], at = now) => planNoSpendAlerts([place(name)], [], calendar, at).length === 1;

it("only buzzes at the places you marked, and never shows an amount", () => {
  const alerts = planNoSpendAlerts([place("Target"), place("Home", false)], [], [], now);
  expect(alerts).toHaveLength(1);
  expect(alerts[0]).toMatchObject({ id: "place:target:nospend", title: "No spending at Target", arrive: true, data: { category: "noSpend", targetId: "Target" } });
  expect(alerts[0].body).not.toMatch(/\$|\d/);
});

it("stays quiet when you're there to work", () => {
  expect(buzzes("Macy's", [shift("2026-12-31")])).toBe(false);
  expect(buzzes("macys", [shift("2027-01-01")])).toBe(false);
  expect(buzzes("Work", [shift("2026-12-31", { location: undefined })])).toBe(false);
  expect(buzzes("Macy's", [shift("2026-12-01", { repeat: "daily" } as Partial<CalendarEvent>)])).toBe(false);
});
it("buzzes on days off, after the shift, and everywhere else", () => {
  expect(buzzes("Macy's")).toBe(true);
  expect(buzzes("Macy's", [shift("2027-01-02")])).toBe(true);
  expect(buzzes("Macy's", [shift("2026-12-31")], new Date(2026, 11, 31, 22, 30))).toBe(true);
  expect(buzzes("Target", [shift("2026-12-31")])).toBe(true);
  expect(buzzes("Macy's", [shift("2026-12-31", { title: "Return the shirt", calendarId: "cal-personal" })])).toBe(true);
});

it("counts one answer per place per day, this month only", () => {
  const visit = (day: string, walked: boolean, name = "Target"): Visit => ({ place: name, day, walked });
  let visits: Visit[] = [];
  expect(scoreLine(visits, "Target", "2026-12-31")).toBe("");
  visits = withVisit(visits, visit("2026-11-30", true));
  visits = withVisit(visits, visit("2026-12-30", true));
  visits = withVisit(visits, visit("2026-12-30", true));
  visits = withVisit(visits, visit("2026-12-30", false, "Sephora"));
  expect(scoreLine(visits, "target", "2026-12-31")).toBe("Walked out once this month");
  visits = withVisit(visits, visit("2026-12-31", false));
  visits = withVisit(visits, visit("2026-12-31", true));
  expect(scoreLine(visits, "Target", "2026-12-31")).toBe("Walked out 1 of 2 times this month");
});
