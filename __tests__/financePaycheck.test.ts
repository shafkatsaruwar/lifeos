import { applyPatch, hoursText, normalizeFinance, paycheck, paycheckText, payForm, payPeriods, payShifts, readPay, stubForm, taxText, weekOfHours, type Pay } from "@/lib/finance";

const today = "2027-01-01"; // a Friday
const pay: Pay = { rate: 1750, lag: 6, lunches: [0, 30, 30, 30] };
const weekly = { date: "2026-12-04", repeat: "weekly" as const };
const shift = (day: string, start: string, end: string, more = {}) => ({ id: day + start, title: "Work shift", start: `${day}T${start}`, end: `${day}T${end}`, ...more });
const [next, after] = payPeriods(weekly, pay, today);

it("knows which days each check covers", () => {
  expect([next, after]).toEqual([
    { payday: "2027-01-08", from: "2026-12-27", to: "2027-01-02" },
    { payday: "2027-01-15", from: "2027-01-03", to: "2027-01-09" },
  ]);
  expect(payPeriods({ date: "2027-01-08", repeat: "biweekly" }, pay, today)[0]).toEqual({ payday: "2027-01-08", from: "2026-12-20", to: "2027-01-02" });
  expect(payPeriods({ date: "2026-10-31", repeat: "monthly" }, { ...pay, lag: 0 }, "2027-02-10")[0]).toEqual({ payday: "2027-02-28", from: "2027-02-01", to: "2027-02-28" });
});

it("counts shifts, minus lunch, and leaves the rest of the calendar alone", () => {
  const shifts = payShifts(
    [
      shift("2026-12-26", "10:00", "18:00"), // the check before
      shift("2026-12-28", "10:15", "18:45"), // no slip
      shift("2026-12-29", "12:00", "17:00"), // short, no lunch
      shift("2026-12-31", "14:00", "22:00"),
      shift("2026-12-31", "17:30", "18:15", { id: "l", title: "Lunch", shiftBreak: true, calendarId: "cal-work" }),
      shift("2026-12-31", "19:00", "19:20", { id: "b", title: "Break", shiftBreak: true, calendarId: "cal-work" }),
      shift("2026-12-30", "10:00", "11:00", { title: "Dentist" }),
      { id: "x", title: "Work shift", start: "2026-12-30" },
      shift("2027-01-03", "10:00", "18:00"), // the check after
    ],
    next, pay,
  );
  expect(shifts.map((item) => [item.day, item.minutes, item.lunch])).toEqual([["2026-12-28", 480, 30], ["2026-12-29", 300, 0], ["2026-12-31", 435, 45]]);
});
it("counts a shift that's on there twice once, and repeats and late nights right", () => {
  const twice = [shift("2026-12-28", "10:00", "15:00"), shift("2026-12-28", "10:00", "15:00", { id: "google-1", title: "Work", source: "Google" }), shift("2026-12-28", "14:30", "16:00", { id: "o" })];
  expect(payShifts(twice, next, pay).map((item) => item.minutes)).toEqual([330]);
  expect(payShifts([shift("2026-12-01", "10:00", "14:00", { repeat: "weekly" })], next, pay).map((item) => item.day)).toEqual(["2026-12-29"]);
  expect(payShifts([{ ...shift("2027-01-02", "20:00", ""), end: "2027-01-03T01:00" }], next, pay).map((item) => item.minutes)).toEqual([300]);
});

it("gives longer shifts longer lunches, and a slip wins", () => {
  const varied: Pay = { ...pay, lunches: [0, 30, 45, 60] };
  const lunch = (end: string, ...more: ReturnType<typeof shift>[]) => payShifts([shift("2026-12-28", "08:00", end), ...more], next, varied)[0].lunch;
  // 5, just under 6, 6, 6:45, 7, 8:30, just under 10, 10, 12
  expect(["13:00", "13:45", "14:00", "14:45", "15:00", "16:30", "17:45", "18:00", "20:00"].map((end) => lunch(end))).toEqual([0, 0, 30, 30, 45, 45, 45, 60, 60]);
  expect(lunch("16:30", shift("2026-12-28", "12:00", "12:30", { id: "l", title: "Lunch", shiftBreak: true }))).toBe(30);
  expect(readPay({ rate: 1750, lag: 6, lunches: [0, 7] })).toEqual(varied);
  const form = payForm(today, { payday: weekly, pay: varied });
  expect(form.submit(form.initial)).toEqual({ patch: { "settings/pay": varied } });
});

it("does the money", () => {
  const shifts = payShifts([shift("2026-12-28", "10:00", "15:00"), shift("2026-12-29", "10:00", "15:00")], next, pay);
  expect(paycheck(pay, next, shifts)).toEqual({ minutes: 600, overtime: 0, gross: 17500, net: 14700 });
  expect(paycheck({ ...pay, keep: 9000 }, next, shifts, 60)).toMatchObject({ gross: 19250, net: 17325 });
  expect(paycheck(pay, next, [], 0)).toEqual({ minutes: 0, overtime: 0, gross: 0, net: 0 });
  expect(paycheckText(pay, paycheck(pay, next, shifts))).toBe("$175.00 before taxes. 10 hours at $17.50.");
});
it("pays time and a half over 40, one week at a time", () => {
  const two = payPeriods({ date: "2027-01-08", repeat: "biweekly" }, pay, today)[0];
  const day = (key: string) => ({ id: key, day: key, start: "", end: "", minutes: 600, lunch: 0 });
  const heavy = ["2026-12-20", "2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24"].map(day);
  expect(paycheck(pay, two, [...heavy, day("2026-12-28")])).toMatchObject({ minutes: 3600, overtime: 600, gross: 1750 * 65 });
});

it("says what a number of hours a week would bring in", () => {
  expect(weekOfHours(pay, "32")).toEqual({ week: { minutes: 1920, overtime: 0, gross: 56000, net: 47040 }, month: 203840 });
  expect(weekOfHours(pay, "42")!.week).toMatchObject({ overtime: 120, gross: 1750 * 43 });
  expect(weekOfHours(pay, "22.5")!.week.gross).toBe(39375);
  expect(weekOfHours(pay, "0")!.week.net).toBe(0);
  expect(["", ".", "abc", "-5", "101"].map((typed) => weekOfHours(pay, typed))).toEqual([null, null, null, null, null]);
});

it("sets up in a couple of taps, payday included", () => {
  const first = payForm(today, {});
  expect(first.fields.map((field) => field.key)).toEqual(["rate", "date", "repeat", "lunch0", "lunch1", "lunch2", "lunch3"]);
  expect(first.submit({ ...first.initial, rate: "17.50", date: "2027-01-08" })).toEqual({ patch: { "settings/pay": { rate: 1750, lag: 6, lunches: [0, 30, 45, 60] }, "settings/payday": { date: "2027-01-08", repeat: "weekly" } } });
  expect(first.submit({ ...first.initial, rate: "" })).toHaveProperty("error");
  const form = payForm(today, { payday: weekly, pay: { ...pay, keep: 8000 } });
  expect(form.initial).toMatchObject({ rate: "17.50", to: "2027-01-02" });
  expect(form.submit({ ...form.initial, to: "2027-01-05" })).toEqual({ patch: { "settings/pay": { rate: 1750, lag: 3, lunches: [0, 30, 30, 30], keep: 8000 } } });
  expect(form.submit({ ...form.initial, to: "2027-02-05" })).toHaveProperty("error");
});
it("learns taxes from a real stub", () => {
  const form = stubForm(pay);
  const result = form.submit({ gross: "500", net: "412.50" });
  expect(result).toEqual({ patch: { "settings/pay/keep": 8250 } });
  expect(form.submit({ gross: "400", net: "500" })).toHaveProperty("error");
  const saved = normalizeFinance(applyPatch({ settings: { pay } }, (result as { patch: Record<string, unknown> }).patch)).settings.pay!;
  expect(saved.keep).toBe(8250);
  expect([taxText(pay), taxText(saved)]).toEqual(["I'm guessing 16% comes out. Your last stub makes it real.", "17.5% comes out, like your last stub."]);
});
it("ignores a broken setting", () => {
  expect([readPay(null), readPay({ rate: "x", lag: 1 }), readPay({ rate: 0, lag: 1 })]).toEqual([undefined, undefined, undefined]);
  expect(hoursText(465)).toBe("7.75 hours");
});
