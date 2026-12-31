import { parseQuickCommand } from "@/lib/commands/parse";
import { findPlace, placeLabel, planPlaceAlerts, type Place } from "../lifeos-mobile/src/lib/placePlan";
import type { Task } from "../lifeos-mobile/src/types";

const now = new Date(2026, 11, 31, 9);
const said = (text: string) => {
  const command = parseQuickCommand(text, now);
  return command?.type === "remind" ? [command.title, command.place && placeLabel(command.place), command.due] : command;
};
it.each([
  ["remind me to clock in when I get to work", "Clock in", "When I get to Work"],
  ["Remind me to ask about Friday when I'm at Macy's", "Ask about Friday", "When I get to Macy's"],
  ["remind me to take the trash out when I get home", "Take the trash out", "When I get home"],
  ["remind me to take the trash out when I get back home.", "Take the trash out", "When I get home"],
  ["remind me to text mom when I leave the gym", "Text mom", "When I leave Gym"],
  ["when I get to Macy's, remind me to grab my badge", "Grab my badge", "When I get to Macy's"],
  ["remind me to lock up when i leave home", "Lock up", "When I leave home"],
])("%s", (text, title, place) => expect(said(text)).toEqual([title, place, undefined]));

it("leaves other reminders alone", () => {
  expect(said("remind me to pack when I leave tomorrow")).toMatchObject([expect.stringMatching(/^Pack/), undefined, "2027-01-01"]);
  expect(said("remind me to eat when I get hungry")).toEqual(["Eat when I get hungry", undefined, undefined]);
  expect(said("remind me to call Mom tomorrow at 5pm")).toEqual(["Call Mom", undefined, "2027-01-01"]);
  expect(said("remind me to clock in when I get to work tomorrow")).toMatchObject({ type: "incomplete", message: expect.stringMatching(/not both/) });
  expect(said("remind me tomorrow to clock in when I get to work")).toMatchObject({ type: "incomplete" });
  expect(said("remind me to grab lunch when I leave for work")).toMatchObject([expect.anything(), undefined, undefined]);
  expect(said("remind me when I get to work")).toMatchObject({ type: "incomplete" });
});

const macys: Place = { name: "Macy's", latitude: 42.35, longitude: -71.06 };
const home: Place = { name: "Home", latitude: 42.42, longitude: -71.06 };
const task = (id: number, title: string, name: string, on: "arrive" | "leave" = "arrive", more: Partial<Task> = {}): Task => ({ id, title, place: { name, on }, ...more });

it("one alert per place and direction, with what's still open", () => {
  const alerts = planPlaceAlerts([task(1, "Clock in", "macys"), task(2, "Ask about Friday", "Macy’s"), task(3, "Lock up", "home", "leave"), task(4, "Old", "Macy's", "arrive", { done: true }), { id: 5, title: "No place" }], [macys, home]);
  expect(alerts.map(({ id, title, body, arrive, data }) => [id, title, body, arrive, data.path])).toEqual([
    ["place:macys:arrive", "You're at Macy's", "2 things: Clock in, Ask about Friday", true, "tasks"],
    ["place:home:leave", "Leaving home?", "Lock up", false, "task/3"],
  ]);
});
it("done tasks and unknown places don't buzz", () => {
  expect(planPlaceAlerts([task(1, "A", "Macy's", "arrive", { done: true }), task(2, "B", "Gym")], [macys])).toEqual([]);
  expect(findPlace([macys], "the MACYS")).toBe(macys);
  expect(findPlace([macys], "Mac")).toBeUndefined();
});
it("never more than an iPhone will watch", () => {
  const places = Array.from({ length: 15 }, (_, index) => ({ ...home, name: `Place ${index}` }));
  expect(planPlaceAlerts(places.flatMap((place, index) => [task(index, "x", place.name), task(index + 50, "y", place.name, "leave")]), places)).toHaveLength(20);
});
it("a long list stays short", () => {
  expect(planPlaceAlerts([1, 2, 3, 4, 5].map((id) => task(id, `T${id}`, "Macy's")), [macys])[0].body).toBe("5 things: T1, T2, T3, and 2 more");
});
