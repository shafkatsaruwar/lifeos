import { parseQuickCommand } from "@/lib/commands/parse";
import { breakLine, isShift, readWorkSpot, saveWorkSpot, shiftWindow, workSpotText } from "@/lib/commands/workSpot";
import { planWorkspaceNotifications } from "../lifeos-mobile/src/lib/notifications/planner";
import type { CalendarEvent } from "../lifeos-mobile/src/types";

const SLIP = "LEVI`S (SELLING AND RECOVERY)\nLNUCH: 530P- 6P// BREAK: 7P-720P";
const day = "2026-12-30";
const read = (text: string, shift?: { start: number; end: number }) => {
  const { spot, breaks } = readWorkSpot(text, shift);
  return [spot, ...breaks.map(breakLine)];
};
const LUNCH = "Lunch, 5:30 PM to 6:00 PM";
const BREAK = "Break, 7:00 PM to 7:20 PM";

it.each([
  [SLIP, "Levi's (Selling and recovery)"],
  [SLIP.replace("\n", " "), "Levi's (Selling and recovery)"],
  ["Levi’s, lunch 5:30-6, break 7-7:20", "Levi's"],
  ["Levi's 530-6 7-720", "Levi's"],
  ["break 7pm to 7:20pm\nlunch from 5:30 to 6pm\nLevi's", "Levi's"],
  ["POLO\n1ST BREAK: 7P–720P\nMEAL: 53OP - 6P", "Polo"],
  ["LUNCH: 530P-6P BREAK 1: 7P-720P", ""],
  ["LEVI'S 2P-5P // POLO 6P-10P\nLUNCH 530P-6P BREAK 7P-720P", "Levi's 2P-5P, Polo 6P-10P"],
])("reads %j", (text, spot) => expect(read(text)).toEqual([spot, LUNCH, BREAK]));

it("settles am or pm by the shift, or the usual hours", () => {
  expect(read("break 8-8:15", { start: 420, end: 900 })[1]).toBe("Break, 8:00 AM to 8:15 AM");
  expect(read("break 8-8:15")[1]).toBe("Break, 8:00 PM to 8:15 PM");
  expect(read("break 1030-1050 lunch 1145-1215")).toEqual(["", "Break, 10:30 AM to 10:50 AM", "Lunch, 11:45 AM to 12:15 PM"]);
});
it("nothing made up", () => {
  expect(readWorkSpot("Levi's")).toEqual({ spot: "Levi's", breaks: [] });
  expect(readWorkSpot("")).toEqual({ spot: "", breaks: [] });
  expect(readWorkSpot("lunch 99-100").breaks).toEqual([]);
});
it("the Now box knows a slip from everything else", () => {
  expect(parseQuickCommand(SLIP)?.type).toBe("workSpot");
  expect(parseQuickCommand("Levi's, lunch 5:30-6, break 7-7:20")?.type).toBe("workSpot");
  for (const text of ["Team lunch 12-1pm", "add lunch 12-1pm and break 3-3:15pm to my calendar", "read pages 5-6 and 7-8", "call Sam"]) expect(parseQuickCommand(text)?.type).not.toBe("workSpot");
});

const shift = { id: "file-1", title: "Work shift", start: `${day}T14:15`, end: `${day}T22:00`, source: "LifeOS", location: "Macy's", notes: "Bring badge" } as CalendarEvent;
const gym = { id: "g", title: "Gym", start: `${day}T08:00`, source: "LifeOS" } as CalendarEvent;
const save = (calendar: CalendarEvent[], text = SLIP, id = "a") => saveWorkSpot(calendar, day, readWorkSpot(text), { color: "#3B82F6", id });

it("goes on the calendar, changes in place, and undoes", () => {
  const first = save([shift, gym]);
  expect(first.calendar.map((event) => [event.title, event.start.slice(11), event.location])).toEqual([["Work shift", "14:15", "Macy's"], ["Gym", "08:00", undefined], ["Lunch", "17:30", "Levi's (Selling and recovery)"], ["Break", "19:00", "Levi's (Selling and recovery)"]]);
  expect(first.calendar[0].notes).toBe("At Levi's (Selling and recovery)\nBring badge");
  expect(read(workSpotText(first.calendar, day))).toEqual(["Levi's (Selling and recovery)", LUNCH, BREAK]);
  const second = save(first.calendar, "Polo lunch 6-6:30", "b");
  expect(second.calendar.filter((event) => event.shiftBreak)).toHaveLength(1);
  expect(second.calendar[0].notes).toBe("At Polo\nBring badge");
  expect(new Set(second.undo(second.calendar))).toEqual(new Set(first.calendar));
  const cleared = save(second.calendar, "");
  expect(cleared.calendar).toEqual([shift, gym]);
});
it("leaves synced and repeating shifts alone, and still saves the breaks", () => {
  for (const other of [{ ...shift, id: "google-1", source: "Google" as const }, { ...shift, repeat: "weekly" as const }]) {
    const { calendar } = save([other]);
    expect(calendar[0]).toBe(other);
    expect(calendar).toHaveLength(3);
  }
  expect(save([]).calendar).toHaveLength(2);
});
it("a break isn't a shift", () => {
  const { calendar } = save([shift]);
  expect(calendar.map(isShift)).toEqual([true, false, false]);
  expect(shiftWindow(calendar, day)).toEqual({ start: 855, end: 1320 });
});
it("buzzes at each break and five minutes before it ends, and nothing else", () => {
  const settings = { notifications: { enabled: true, jobs: [{ name: "Macy's", minutes: 30 }] } };
  const alerts = planWorkspaceNotifications({ tasks: [], calendar: save([]).calendar, settings } as never, new Date(2026, 11, 30, 14));
  expect(alerts.map(({ fireAt, title, body }) => `${fireAt.getHours()}:${String(fireAt.getMinutes()).padStart(2, "0")} ${title}. ${body}`)).toEqual([
    "17:30 Lunch time. You're off until 6:00 PM.",
    "17:55 Lunch ends in 5 minutes. Be back at Levi's (Selling and recovery) by 6:00 PM.",
    "19:00 Break time. You're off until 7:20 PM.",
    "19:15 Break ends in 5 minutes. Be back at Levi's (Selling and recovery) by 7:20 PM.",
  ]);
});
