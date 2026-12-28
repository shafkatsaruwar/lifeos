const get = jest.fn();
const set = jest.fn(async (..._args: unknown[]) => {});
jest.mock("firebase/database", () => ({
  get: (...args: unknown[]) => get(...args),
  set: (...args: unknown[]) => set(...args),
  ref: (_db: unknown, path: string) => path,
  onValue: jest.fn(),
}));
jest.mock("../lib/firebase", () => ({ getClientDatabase: () => ({}) }));
// No waiting between retries.
jest.mock("../lib/firebaseErrors", () => ({
  ...jest.requireActual("../lib/firebaseErrors"),
  retryOperation: (operation: () => Promise<unknown>) => operation(),
}));

import {
  clearUserId,
  loadCalendarFromFirebase,
  loadDataFromFirebase,
  loadTasksFromFirebase,
  setUserId,
  subscribeFailedKeys,
  syncDataToFirebase,
} from "../lib/dataSync";

const has = (value: unknown) => ({ exists: () => value != null, val: () => value });
const load = (key: string) =>
  key === "tasks" ? loadTasksFromFirebase() : key === "calendar" ? loadCalendarFromFirebase() : loadDataFromFirebase(key);

const SECTIONS = [
  "tasks", "projects", "calendar", "brain", "classes", "notes", "resources", "life", "school", "work",
  "timeTracking", "studyAbroad", "career", "guided", "weeklyPlan", "settings", "dark", "kept",
];

describe("the save lock", () => {
  let failed: string[] = [];
  let stop: () => void;
  beforeEach(() => {
    process.env.NEXT_PUBLIC_FIREBASE_DB_URL = "https://test";
    jest.spyOn(console, "error").mockImplementation(() => {});
    jest.spyOn(console, "warn").mockImplementation(() => {});
    clearUserId();
    setUserId("u1");
    get.mockReset();
    set.mockClear();
    stop = subscribeFailedKeys((keys) => (failed = keys));
  });
  afterEach(() => {
    stop();
    jest.restoreAllMocks();
  });

  it.each(SECTIONS)("%s: a failed load can't be saved over, a good one can", async (key) => {
    await syncDataToFirebase(key, []);
    expect(set).not.toHaveBeenCalled();

    get.mockRejectedValue(new Error("Client is offline"));
    await load(key);
    expect(failed).toEqual([key]);
    await syncDataToFirebase(key, []);
    expect(set).not.toHaveBeenCalled();

    // Nothing there yet is fine: that's a new user.
    get.mockResolvedValue(has(null));
    await load(key);
    expect(failed).toEqual([]);
    await syncDataToFirebase(key, []);
    expect(set).toHaveBeenCalledWith(`users/u1/${key}`, []);
  });

  it("locks everything again after signing out and back in", async () => {
    get.mockResolvedValue(has([{ id: "n1" }]));
    await loadDataFromFirebase("notes");
    clearUserId();
    setUserId("u1");
    await syncDataToFirebase("notes", []);
    expect(set).not.toHaveBeenCalled();
  });

  it("ignores a load that finishes after switching accounts", async () => {
    let finish = (_value: unknown) => {};
    get.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const arrived = jest.fn();
    void loadDataFromFirebase("notes").then(arrived);
    setUserId("u2");
    finish(has([{ id: "someone else's" }]));
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(arrived).not.toHaveBeenCalled();
    await syncDataToFirebase("notes", []);
    expect(set).not.toHaveBeenCalled();
  });

  it.each(["notes", "tasks", "calendar"])("%s: warns when a load hangs, and clears if it gets through", async (key) => {
    jest.useFakeTimers();
    let finish = (_value: unknown) => {};
    get.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const loading = load(key);
    jest.advanceTimersByTime(12_000);
    expect(failed).toEqual([key]);
    finish(has(null));
    await loading;
    expect(failed).toEqual([]);
    jest.useRealTimers();
  });

  it("still lets you restore a backup", async () => {
    get.mockRejectedValue(new Error("offline"));
    await loadDataFromFirebase("notes");
    await syncDataToFirebase("notes", [{ id: "n1" }], { replace: true });
    expect(set).toHaveBeenCalledTimes(1);
    expect(failed).toEqual([]);
  });
});
