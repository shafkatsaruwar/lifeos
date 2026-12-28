import { houseLetter, houseLine, partOfDay, skyName } from "../lifeos-mobile/src/lib/house";

const evening = new Date(2026, 11, 27, 19, 30); // Sunday
const morning = new Date(2026, 11, 28, 8, 0);
const eve = { title: "New Year's Eve", start: "2026-12-31T00:00" };
const read = (letter: ReturnType<typeof houseLetter>) => letter.map((part) => part.map((piece) => (piece.link ? `[${piece.text}]` : piece.text)).join(""));

describe("the sky", () => {
  it("follows the clock", () => {
    const at = (hour: number) => skyName(new Date(2026, 11, 27, hour));
    expect([5, 6, 11, 17, 19, 23].map(at)).toEqual(["night", "morning", "afternoon", "dusk", "night", "night"]);
    expect(partOfDay(evening)).toBe("Sunday evening");
  });
});

describe("the line under the greeting", () => {
  it.each([
    [{ now: evening, urgent: 0, next: eve }, "Nothing needs you tonight. New Year's Eve is Thursday."],
    [{ now: morning, urgent: 0, next: eve }, "A quiet Monday. New Year's Eve is in three days."],
    [{ now: evening, urgent: 1 }, "One thing needs you tonight."],
    [{ now: morning, urgent: 8, next: { title: "Q4 Meeting", start: "2026-12-28T14:00" } }, "8 things need you today. Q4 Meeting is today at 2:00 PM."],
    [{ now: morning, urgent: 0, next: { title: "Standup", start: "2026-12-28T07:45" } }, "A quiet Monday. Standup is on now."],
    [{ now: evening, urgent: 0, next: { title: "Gym", start: "2026-12-28T06:00" } }, "Nothing needs you tonight. Gym is tomorrow at 6:00 AM."],
    [{ now: evening, urgent: 0, next: { title: "Far off", start: "2027-01-10T06:00" } }, "Nothing needs you tonight."],
  ])("case %#", (input, line) => expect(houseLine(input)).toBe(line));
});

describe("the letter", () => {
  const base = { now: evening, urgent: 0, next: eve, greeting: "Good evening, Shafkat.", projects: 4, openInProjects: 0, lastNote: "2026-11-26T12:00", habits: { done: 0, total: 0 } };

  it("reads like the drawing", () => {
    expect(read(houseLetter(base))).toEqual([
      "Good evening, Shafkat.",
      "Nothing needs you tonight. [New Year's Eve] is Thursday.",
      "You have [four projects] going, and all of them are quiet.",
      "You last wrote a [note] on November 26.",
      "Want to [plan tomorrow], or [look around]?",
    ]);
  });

  it("changes with what's going on, and skips what isn't there", () => {
    expect(read(houseLetter({ ...base, urgent: 2, next: undefined, projects: 1, openInProjects: 3, lastNote: "2026-12-26T12:00", habits: { done: 1, total: 3 } })).slice(1, -1)).toEqual([
      "[Two things] need you tonight.",
      "You have [one project] going, with three things still open.",
      "You’ve kept [one of three habits] today.",
      "You last wrote a [note] yesterday.",
    ]);
    expect(houseLetter({ ...base, next: undefined, projects: 0, lastNote: "" })).toHaveLength(3);
  });
});
