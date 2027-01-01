import { activeProjects, canBringIn, comingUp, dayWords, errands, isDone, mustRest, newItem, nextStep, putAnswer, putItem, QUESTIONS, readSabr, recentWins, SECTIONS, startProject, teaPrompt, toggle, weekOf, withStatus, type Item, type Sabr } from "../lifeos-mobile/src/lib/sabr";
import type { Task } from "../lifeos-mobile/src/types";

const today = "2027-01-06"; // a Wednesday
const item = (kind: Item["kind"], text: string, more: Partial<Item> = {}): Item => ({ id: text, kind, text, at: "2027-01-05T10:00:00Z", ...more });
const sabr = (items: Item[], body = false): Sabr => ({ items, weeks: {}, settings: { body } });
const errand = (id: number, title: string, more: Partial<Task> = {}): Task => ({ id, title, project: "Errands", ...more });

it("has the seven sections, with everything asked for", () => {
  expect(SECTIONS.map((section) => section.title)).toEqual(["Home Base", "Work & Direction", "Body & Energy", "Projects & Play", "Faith & Inner Life", "People & Future", "Weekly Tea"]);
  expect(QUESTIONS).toHaveLength(5);
});
it("never talks about failing, streaks or being late", () => {
  expect(JSON.stringify([SECTIONS, QUESTIONS, dayWords("2026-12-01", today)])).not.toMatch(/fail|streak|overdue|late\b|score|missed|must/i);
});

it("reads what it can and leaves the rest alone", () => {
  const data = readSabr({ items: { a: { kind: "dua", text: "Ease", at: "2027-01-01T00:00:00Z" }, b: { kind: "nope", text: "x", at: "x" }, c: null, d: { kind: "project", text: "P", status: "???", at: "2027-01-02T00:00:00Z" } }, weeks: { "2027-01-03": { heavy: "Work", odd: 1 }, junk: {} } });
  expect(data.items.map((entry) => [entry.id, entry.status])).toEqual([["d", "Paused"], ["a", undefined]]);
  expect(data.weeks).toEqual({ "2027-01-03": { heavy: "Work" } });
  expect(readSabr(null)).toEqual({ items: [], weeks: {}, settings: { body: false } });
});
it("saves one thing at a time, with nothing Firebase would refuse", () => {
  const made = newItem("note", "  hi ", { note: undefined, day: "" });
  expect(putItem(made)).toEqual({ [`items/${made.id}`]: { kind: "note", text: "hi", at: made.at } });
  expect(putAnswer("2027-01-03", "heavy", " ")).toEqual({ "weeks/2027-01-03/heavy": null });
});

it("two active projects at a time", () => {
  const two = [item("project", "Synapse", { status: "Active" }), item("project", "Photos", { status: "Active" })];
  expect(startProject(two.slice(0, 1), "New").status).toBe("Active");
  expect(startProject(two, "New").status).toBe("Paused");
  expect(mustRest(two, "Mehfil").map((entry) => entry.text)).toEqual(["Synapse", "Photos"]);
  expect(mustRest(two, "Synapse")).toEqual([]);
  expect(activeProjects([...two, item("project", "Old", { status: "Let Go" })])).toHaveLength(2);
});
it("brings in LifeOS projects once", () => {
  expect(canBringIn([item("project", "synapse", { status: "Paused" })], ["Synapse", "LifeOS", " "])).toEqual(["LifeOS"]);
});

it("everyday things start fresh, and other things stay done", () => {
  const water = item("meal", "Water", { done: "2027-01-05" });
  expect(isDone(water, today)).toBe(false);
  expect(toggle(water, today)).toMatchObject({ "items/Water": { done: today } });
  expect(isDone(item("skill", "SQL", { done: "2026-01-01" }), today)).toBe(true);
  expect(toggle(item("skill", "SQL", { done: today }), today)["items/SQL"]).not.toHaveProperty("done");
});

it("coming up is short, kind, and private about your body", () => {
  const items = [
    item("family", "Call Nanu", { day: "2027-01-08" }),
    item("visit", "Dr. Khan about my back", { day: "2027-01-07" }),
    item("reminder", "Old one", { day: "2027-01-02" }),
    item("reminder", "Done one", { day: today, done: today }),
    item("project", "Resting", { day: today, status: "Paused" }),
    item("cert", "Far away", { day: "2027-03-01" }),
  ];
  const tasks = [errand(1, "Groceries", { due: today }), errand(2, "Bought", { due: today, done: true }), { id: 3, title: "Not an errand", due: today }];
  expect(comingUp(sabr(items), tasks, today, 9).map((entry) => entry.text)).toEqual(["Groceries", "Call Nanu", "Old one"]);
  const shown = comingUp(sabr(items, true), tasks, today);
  expect(shown.map((entry) => entry.text)).toEqual(["Groceries", "An appointment", "Call Nanu"]);
  expect([today, "2027-01-07", "2027-01-09", "2027-01-18", "2027-01-02"].map((day) => dayWords(day, today))).toEqual(["Today", "Tomorrow", "Saturday", "Jan 18", "Whenever you're ready"]);
});

it("one next step: a project first, then an errand", () => {
  const items = [item("project", "LifeOS", { status: "Active", next: "Ship it" }), item("project", "Photos", { status: "Active", next: "Edit ten", day: "2027-01-10" }), item("project", "Rest", { status: "Paused", next: "No", day: today })];
  expect(nextStep(sabr(items), [])).toMatchObject({ text: "Edit ten", from: "Photos" });
  expect(nextStep(sabr([]), [errand(1, "Mail"), errand(2, "Bank", { due: today })])).toMatchObject({ text: "Bank", taskId: 2 });
  expect(nextStep(sabr([]), [])).toBeNull();
});

it("wins are recent, and never about your body", () => {
  const items = [
    item("win", "Prayed on time"), withStatus(item("project", "Site"), "Finished", today), item("question", "Ask about back", { done: today }),
    item("meal", "Water", { done: today }), item("skill", "Ancient", { done: "2026-11-01" }), item("win", "Ahead", { day: today }),
  ];
  expect(recentWins(sabr(items, true), [errand(1, "Bank", { done: true, completedAt: "2027-01-04T10:00:00Z" })], today, 9).map((win) => win.text)).toEqual(["Finished Site", "Ahead", "Prayed on time", "Bank"]);
  expect(withStatus(withStatus(item("project", "Site"), "Finished", today), "Active", today).done).toBeUndefined();
});

it("weekly tea", () => {
  expect([weekOf(today), weekOf(today, true), weekOf("2027-01-03"), weekOf("2027-01-03", true)]).toEqual(["2027-01-03", "2027-01-04", "2027-01-03", "2026-12-28"]);
  expect(teaPrompt({ heavy: "a", energy: "b", handled: "c", attention: "d" }, today)).toBe("What is one kind thing I can do next week?");
  expect(teaPrompt({ heavy: "a", energy: "b", handled: "c", attention: "d", kind: "e" }, today)).toBeNull();
  expect(errands([errand(1, "x"), { id: 2, title: "y" }])).toHaveLength(1);
});
