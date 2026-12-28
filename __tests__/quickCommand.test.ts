import { findNotebooks, parseQuickCommand } from "../lifeos-mobile/src/lib/quickCommand";

// Sunday, December 27, 2026, 6:00 PM
const NOW = new Date(2026, 11, 27, 18, 0);
const event = (text: string, now = NOW) => {
  const command = parseQuickCommand(text, now);
  return command?.type === "addEvent" ? [command.title, command.start, command.end] : command;
};

describe("add to calendar", () => {
  it.each([
    ["add Q4 Meeting at 2pm on Wednesday to my calendar", "Q4 Meeting", "2026-12-30T14:00", "2026-12-30T15:00"],
    ["Add Q4 meeting at 2 PM on Wednesday to my calendar.", "Q4 meeting", "2026-12-30T14:00", "2026-12-30T15:00"],
    ["Add to my calendar Q4 Meeting on Wednesday at 2 p.m.", "Q4 Meeting", "2026-12-30T14:00", "2026-12-30T15:00"],
    ["put dentist on my calendar tomorrow at 9:30am", "dentist", "2026-12-28T09:30", "2026-12-28T10:30"],
    ["schedule lunch with Sam at noon on Friday", "lunch with Sam", "2027-01-01T12:00", "2027-01-01T13:00"],
    ["add chem 204 exam on January 5th from 2 to 4pm", "chem 204 exam", "2027-01-05T14:00", "2027-01-05T16:00"],
    ["add study group 11am-1pm on 1/9 to my calendar", "study group", "2027-01-09T11:00", "2027-01-09T13:00"],
    ["book gym from 11 to 1pm tomorrow", "gym", "2026-12-28T11:00", "2026-12-28T13:00"],
    ["schedule call at 3 on Tuesday for 30 minutes", "call", "2026-12-29T15:00", "2026-12-29T15:30"],
    ["add Friday prayer at 1pm to my calendar", "Friday prayer", "2027-01-01T13:00", "2027-01-01T14:00"],
    ["add standup at 10am next Monday to my calendar", "standup", "2026-12-28T10:00", "2026-12-28T11:00"],
    ["add review at 4pm on Wednesday, January 6 to my calendar", "review", "2027-01-06T16:00", "2027-01-06T17:00"],
    ["add New Year party at 11pm on Dec 31 for 2 hours to my calendar", "New Year party", "2026-12-31T23:00", "2027-01-01T01:00"],
    ["add May budget review at 2pm on May 3 to my calendar", "May budget review", "2027-05-03T14:00", "2027-05-03T15:00"],
    ["add an event called Eid lunch at 1pm tomorrow to my calendar", "Eid lunch", "2026-12-28T13:00", "2026-12-28T14:00"],
  ])("%s", (text, ...expected) => expect(event(text)).toEqual(expected));

  it("uses the next time that hasn't passed", () => {
    expect(event("add call at 8pm to my calendar")).toEqual(["call", "2026-12-27T20:00", "2026-12-27T21:00"]);
    expect(event("add call at 2pm to my calendar")).toEqual(["call", "2026-12-28T14:00", "2026-12-28T15:00"]);
    expect(event("add call at 2pm on Sunday to my calendar")).toEqual(["call", "2027-01-03T14:00", "2027-01-03T15:00"]);
  });

  it("asks instead of guessing", () => {
    for (const text of ["add Q4 Meeting on Wednesday to my calendar", "add at 2pm to my calendar", "add trip at 2pm on Feb 30 to my calendar"]) {
      expect(parseQuickCommand(text, NOW)?.type).toBe("incomplete");
    }
  });

  it("leaves normal tasks alone", () => {
    for (const text of ["add milk", "book flights", "schedule dentist", "add milk on Wednesday", "buy 2 books", "email Sam at 2pm", "make 3 slides", "/t add call at 2pm", ""]) {
      expect(parseQuickCommand(text, NOW)).toBeNull();
    }
  });
});

describe("open a notebook", () => {
  it.each([
    ["find the notebook labeled, chem 204", "chem 204"],
    ["Find the notebook labeled Chem 204.", "Chem 204"],
    ["open notebook “Chem 204”", "Chem 204"],
    ["open my chem 204 notebook", "chem 204"],
    ["open note chem 204", "chem 204"],
    ["show me the notebook called Physics", "Physics"],
  ])("%s", (text, name) => expect(parseQuickCommand(text, NOW)).toEqual({ type: "openNotebook", name }));

  it("matches names loosely, exact first, never from the trash", () => {
    const books = [{ name: "Chem 204 Lab" }, { name: "CHEM-204" }, { name: "Old Physics", trashedAt: "2026-01-01" }];
    expect(findNotebooks(books, "chem204")).toEqual([books[1]]);
    expect(findNotebooks(books, "chem")).toEqual([books[0], books[1]]);
    expect(findNotebooks(books, "physics")).toEqual([]);
  });
});

describe("reminders", () => {
  it.each([
    ["Remind me to email my professor tomorrow", "Email my professor", "2026-12-28", undefined],
    ["remind me tomorrow at 5pm to call Mom", "Call Mom", "2026-12-28", "17:00"],
    ["remind me to take out the trash at 8", "Take out the trash", "2026-12-28", "08:00"],
    ["remind me to call the bank at 9am on Tuesday", "Call the bank", "2026-12-29", "09:00"],
    ["remind me in 20 minutes to check the oven", "Check the oven", "2026-12-27", "18:20"],
    ["remind me to pay rent in 3 days", "Pay rent", "2026-12-30", undefined],
    ["remind me to look at 3 apartments tomorrow", "Look at 3 apartments", "2026-12-28", undefined],
    ["remind me to buy milk", "Buy milk", undefined, undefined],
  ])("%s", (text, title, due, startTime) =>
    expect(parseQuickCommand(text, NOW)).toEqual({ type: "remind", title, due, startTime }));

  it("asks instead of guessing", () => {
    for (const text of ["remind me", "remind me to pray every day", "remind me to call Sam today at 2pm", "remind me to pay on Feb 30"]) {
      expect(parseQuickCommand(text, NOW)?.type).toBe("incomplete");
    }
  });
});

describe("what's on", () => {
  it.each([
    ["What's today?", "2026-12-27"],
    ["what’s on Wednesday?", "2026-12-30"],
    ["whats on my calendar tomorrow", "2026-12-28"],
    ["what do I have on Friday", "2027-01-01"],
    ["what's tomorrow look like", "2026-12-28"],
    ["show me my schedule for January 5", "2027-01-05"],
    ["what's on my calendar", "2026-12-27"],
    ["what's up", null],
    ["what's the wifi password", null],
  ])("%s", (text, day) => expect(parseQuickCommand(text, NOW)).toEqual(day && { type: "agenda", day }));
});

describe("done with", () => {
  it.each([
    ["Done with laundry", "laundry"],
    ["I'm done with the laundry.", "laundry"],
    ["I finished my lab report", "lab report"],
    ["mark laundry as done", "laundry"],
    ["check off laundry", "laundry"],
    ["laundry is done", "laundry"],
  ])("%s", (text, name) => expect(parseQuickCommand(text, NOW)).toEqual({ type: "finish", name }));

  it("keeps new tasks as tasks", () => {
    for (const text of ["finish essay", "complete application", "check email"]) expect(parseQuickCommand(text, NOW)).toBeNull();
  });
});

describe("move", () => {
  it.each([
    ["Move Q4 Meeting to Thursday at 3", "Q4 Meeting", { day: "2026-12-31", isWeekday: true, time: 900 }],
    ["push laundry to Friday", "laundry", { day: "2027-01-01", isWeekday: true }],
    ["push my laundry back to tomorrow", "laundry", { day: "2026-12-28", isWeekday: false }],
    ["reschedule gym to 4pm", "gym", { time: 960 }],
    ["move gym to 4", "gym", { time: 960 }],
    ["move gym from 2 to 4pm", "gym", { time: 960 }],
    ["change trip to Rome to January 5", "trip to Rome", { day: "2027-01-05", isWeekday: false }],
    ["move study group to Monday from 2 to 4pm", "study group", { day: "2026-12-28", isWeekday: true, time: 840, minutes: 120 }],
  ])("%s", (text, name, to) => expect(parseQuickCommand(text, NOW)).toEqual({ type: "move", name, to }));

  it("only takes days and times", () => {
    expect(parseQuickCommand("move boxes to the garage", NOW)).toBeNull();
    expect(parseQuickCommand("move gym to tomorrow morning", NOW)?.type).toBe("incomplete");
  });
});

describe("kept", () => {
  it.each([
    ["My passport is in the top drawer", { type: "keep", name: "Passport", location: "Top drawer" }],
    ["remember the spare key is under the mat", { type: "keep", name: "Spare key", location: "Under the mat" }],
    ["I put my charger in the car", { type: "keep", name: "Charger", location: "Car" }],
    ["Where's my passport?", { type: "locate", name: "passport" }],
    ["where did I put the spare key", { type: "locate", name: "spare key" }],
  ])("%s", (text, command) => expect(parseQuickCommand(text, NOW)).toEqual(command));

  it("doesn't take dates for places", () => {
    for (const text of ["my exam is on Wednesday", "my shift is at 3", "my flight is on January 5"]) {
      expect(parseQuickCommand(text, NOW)).toBeNull();
    }
  });
});
