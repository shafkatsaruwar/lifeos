import { emptyCareerHub, type CareerApplication, type CareerHub } from "../lib/careerTypes";
import { normalizeCareerHub } from "../lib/careerHelpers";
import { bringBack, fieldDots, followedUp, headline, news, parseApplied, plant, readField, remind, type Change } from "../lifeos-mobile/src/lib/careerField";
import { normalizeCareerHub as phoneNormalize } from "../lifeos-mobile/src/lib/career/careerHelpers";

const TODAY = "2026-12-29"; // Tuesday
const app = (id: string, extra: Partial<CareerApplication> = {}): CareerApplication => ({ id, companyId: "f", jobTitle: id, stageId: "applied", appliedAt: "2026-12-28", createdAt: "", updatedAt: "", ...extra });
const hub = (...applications: CareerApplication[]): CareerHub => ({ ...emptyCareerHub(), companies: [{ id: "f", name: "Fidelity", createdAt: "", updatedAt: "" }], applications });
const run = (from: CareerHub, ...changes: Change[]) => changes.reduce((now, change) => { const next = change(now); if ("error" in next) throw new Error(next.error); return next; }, from);
const groups = (from: CareerHub) => Object.fromEntries(readField(from, TODAY).seeds.map((seed) => [seed.id, seed.group]));

describe("parseApplied", () => {
  it.each([
    ["Applied at Fidelity, help desk", "Fidelity", "Help desk", TODAY],
    ["fidelity, help desk", "Fidelity", "Help desk", TODAY],
    ["Fidelity - IT analyst", "Fidelity", "IT analyst", TODAY],
    ["applied to Fidelity for help desk yesterday", "Fidelity", "Help desk", "2026-12-28"],
    ["I just applied for help desk at Fidelity", "Fidelity", "Help desk", TODAY],
    ["applied for help desk, Fidelity", "Fidelity", "Help desk", TODAY],
    ["help desk at Center for Health", "Center for Health", "Help desk", TODAY],
    ["Applied at Mass General as an analyst last friday", "Mass General", "Analyst", "2026-12-25"],
  ])("%s", (line, company, title, day) => expect(parseApplied(line, TODAY)).toMatchObject({ company, title, day }));
  it("keeps a link and asks when something is missing", () => {
    expect(parseApplied("Fidelity, help desk https://jobs.example/1", TODAY)).toMatchObject({ title: "Help desk", url: "https://jobs.example/1" });
    expect(parseApplied("Applied at Fidelity", TODAY)).toHaveProperty("error");
    expect(parseApplied("  ", TODAY)).toBeNull();
  });
});

describe("the field", () => {
  it("sorts every application into one group", () => {
    const from = hub(app("new"), app("month", { appliedAt: "2026-11-29" }), app("old", { appliedAt: "2026-11-28T15:00:00.000Z" }), app("undated", { appliedAt: undefined }), app("call", { stageId: "recruiter_screening" }), app("no", { stageId: "rejected" }), app("told", { outcome: "rejected" }), app("later", { stageId: "saved" }), app("yes", { stageId: "accepted" }), app("mine", { stageId: "withdrawn" }));
    expect(groups(from)).toEqual({ new: "fresh", month: "fresh", old: "archived", undated: "fresh", call: "growing", no: "no", told: "no", later: "saved", yes: "won", mine: "withdrawn" });
    const field = readField(from, TODAY);
    expect(field.counts.reduce((sum, item) => sum + item.count, 0)).toBe(10);
    expect(headline(field)).toEqual({ title: "1 is growing", line: "9 planted. 3 are still fresh." });
  });
  it("archives after a month by itself, unless something is going on", () => {
    const old = { appliedAt: "2026-10-01" };
    const from = hub(app("silent", old), app("no", { ...old, stageId: "rejected" }), app("newno", { stageId: "rejected" }), app("interview", { ...old, stageId: "hiring_manager" }), app("offer", { ...old, stageId: "offer" }), app("reminder", { ...old, nextActionDueAt: "2027-01-05" }), app("chased", { ...old, lastContactAt: "2026-12-20T10:00:00Z" }), app("later", { ...old, stageId: "saved" }));
    expect(groups(from)).toEqual({ silent: "archived", no: "archived", newno: "no", interview: "growing", offer: "growing", reminder: "quiet", chased: "fresh", later: "saved" });
    expect(readField(from, TODAY).planted).toBe(7);
  });
  it("comes back when they call, or when you say so, for another month", () => {
    const from = hub(app("a", { appliedAt: "2026-10-01" }), app("b", { appliedAt: "2026-10-01", stageId: "rejected", outcome: "rejected" }));
    expect(groups(run(from, news("a", "hiring_manager"), news("b", "recruiter_screening")))).toEqual({ a: "growing", b: "growing" });
    const back = run(from, bringBack("a", TODAY), bringBack("b", TODAY));
    expect(groups(back)).toEqual({ a: "fresh", b: "fresh" });
    expect(readField(back, TODAY).seeds[0].day).toBe("2026-10-01");
    const kept = normalizeCareerHub(JSON.parse(JSON.stringify(back)));
    expect(readField(kept, "2027-01-28").seeds.map((seed) => seed.group)).toEqual(["fresh", "fresh"]);
    expect(readField(kept, "2027-01-29").seeds.map((seed) => seed.group)).toEqual(["archived", "archived"]);
  });
  it("suggests a follow up once, after a week", () => {
    const from = hub(app("six", { appliedAt: "2026-12-23" }), app("week", { appliedAt: "2026-12-22" }), app("late", { appliedAt: "2026-12-15" }));
    expect(readField(from, TODAY).nudge.map((seed) => seed.id)).toEqual(["week"]);
    expect(readField(run(from, followedUp("week")), TODAY).nudge).toEqual([]);
  });
  it("counts the week from the day you start it", () => {
    const from = hub(app("a", { appliedAt: "2026-12-27" }), app("b"), app("c", { appliedAt: TODAY }));
    expect(readField(from, TODAY).week.map((day) => day.count)).toEqual([1, 1, 1, 0, 0, 0, 0]);
    expect(readField(from, TODAY, true).week.map((day) => day.letter + day.count).join("")).toBe("M1T1W0T0F0S0S0");
  });
});

describe("changes", () => {
  it("plants without touching the rest", () => {
    const next = run(hub(app("a"), app("b")), plant({ company: "fidelity", title: "Help desk", day: TODAY }));
    expect(next.companies).toHaveLength(1);
    expect(next.applications.map((item) => item.jobTitle)).toEqual(["Help desk", "a", "b"]);
  });
  it("brings one back from a no", () => {
    const no = run(hub(app("a")), news("a", "rejected"));
    expect(groups(no)).toEqual({ a: "no" });
    expect(groups(run(no, news("a", "hiring_manager")))).toEqual({ a: "growing" });
  });
  it("reminds on the day, then clears", () => {
    const set = run(hub(app("a")), remind("a", TODAY));
    expect(readField(set, TODAY).due).toMatchObject([{ id: "a", next: "Follow up" }]);
    expect(readField(run(set, followedUp("a")), TODAY).due).toEqual([]);
  });
  it.each([["web", normalizeCareerHub], ["phone", phoneNormalize]])("reads a list that came back as an object (%s)", (_, normalize) => {
    expect(normalize({ applications: { 0: app("a"), 2: app("b") } }).applications.map((item) => item.id)).toEqual(["a", "b"]);
    expect(normalize({ applications: [app("a"), null] }).applications).toHaveLength(1);
  });
});

it("draws a spot for every seed, inside the field", () => {
  for (const [count, width] of [[794, 393], [3, 320], [1600, 820]]) {
    const dots = fieldDots(count, width, 240, 190);
    expect(dots.length).toBeGreaterThanOrEqual(count);
    expect(dots.every((dot) => dot.x >= 0 && dot.x <= width && dot.y >= 240 && dot.y <= 430)).toBe(true);
    expect(dots[0].depth).toBeGreaterThanOrEqual(dots[count - 1].depth);
  }
});
