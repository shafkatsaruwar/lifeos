const get = jest.fn();
jest.mock("firebase/database", () => ({ get: (...args: unknown[]) => get(...args), ref: jest.fn(), set: jest.fn(), onValue: jest.fn() }));
jest.mock("../lib/firebase", () => ({ getClientDatabase: () => ({}) }));

import { loadCalendarFromFirebase, setUserId } from "../lib/dataSync";

const snapshot = (value: unknown) => ({ exists: () => value != null, val: () => value });

describe("loadCalendarFromFirebase", () => {
  beforeEach(() => {
    process.env.NEXT_PUBLIC_FIREBASE_DB_URL = "https://test";
    setUserId("u1");
    get.mockReset();
    jest.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => jest.restoreAllMocks());

  it("tells a failed load apart from an empty calendar", async () => {
    get.mockRejectedValue(new Error("permission denied"));
    expect(await loadCalendarFromFirebase()).toEqual({ status: "error" });
    get.mockResolvedValue(snapshot("oops"));
    expect(await loadCalendarFromFirebase()).toEqual({ status: "error" });
    get.mockResolvedValue(snapshot(null));
    expect(await loadCalendarFromFirebase()).toEqual({ status: "missing" });
  });

  it("loads events that have no color", async () => {
    get.mockResolvedValue(snapshot([{ id: "1", title: "Quiz", start: "2027-02-01T09:00", source: "LifeOS", repeat: "weekly" }]));
    expect(await loadCalendarFromFirebase()).toMatchObject({ status: "ok", events: [{ id: "1", repeat: "weekly" }] });
  });
});
