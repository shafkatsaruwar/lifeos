import type { CalendarEvent } from "../types";
import { expandEventsInRange } from "./recurrence";
import { PLACE_PREFIX, placeKey, RADIUS, type Place, type PlaceAlert } from "./placePlan";
import { toDateKey } from "./helpers";
import { isShift } from "./workSpot";

/** What you did at a no-spend place that day. Kept on this phone, like the places. */
export type Visit = { place: string; day: string; walked: boolean };

/** No dollar amounts: anyone can read a lock screen. */
const LINES = [
  "You said no spending here. Hands in your pockets, king.",
  "Nope. We talked about this. Tap me before you buy anything.",
  "Look all you want. Your wallet stays asleep.",
];

const same = (a: string, b: string) => placeKey(a) === placeKey(b);

/** You have a shift there that isn't over, today or tomorrow. Nobody needs to be told off for showing up to work. */
function workingAt(place: Place, calendar: CalendarEvent[], now: Date) {
  const day = (offset: number) => toDateKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset));
  const name = placeKey(place.name);
  return expandEventsInRange(calendar, day(-1), day(1)).some(
    (event) =>
      isShift(event) &&
      new Date(event.end || event.start).getTime() > now.getTime() &&
      (name === "work" || ` ${placeKey(`${event.title} ${event.location ?? ""}`)} `.includes(` ${name} `)),
  );
}

export function planNoSpendAlerts(places: Place[], visits: Visit[], calendar: CalendarEvent[], now: Date): PlaceAlert[] {
  return places
    .filter((place) => place.noSpend && !workingAt(place, calendar, now))
    .map((place) => ({
      id: `${PLACE_PREFIX}${placeKey(place.name)}:nospend`,
      title: `No spending at ${place.name}`,
      body: LINES[visits.filter((visit) => same(visit.place, place.name)).length % LINES.length],
      latitude: place.latitude,
      longitude: place.longitude,
      radius: RADIUS,
      arrive: true,
      data: { category: "noSpend", targetId: place.name, path: "finance" },
    }));
}

/** One answer per place per day. Leaving later doesn't undo buying something. */
export function withVisit(visits: Visit[], visit: Visit) {
  const today = (item: Visit) => same(item.place, visit.place) && item.day === visit.day;
  const bought = !visit.walked || visits.some((item) => today(item) && !item.walked);
  return [...visits.filter((item) => !today(item)), { ...visit, walked: !bought }].slice(-300);
}

/** "Walked out 4 of 5 times this month", or nothing before the first one. */
export function scoreLine(visits: Visit[], place: string, today: string) {
  const month = visits.filter((visit) => same(visit.place, place) && visit.day.slice(0, 7) === today.slice(0, 7));
  const walked = month.filter((visit) => visit.walked).length;
  if (!month.length) return "";
  if (walked < month.length) return `Walked out ${walked} of ${month.length} times this month`;
  return walked === 1 ? "Walked out once this month" : `Walked out all ${walked} times this month`;
}
