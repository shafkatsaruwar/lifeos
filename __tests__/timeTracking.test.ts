import {
  addManualEntry,
  clockIn,
  clockOut,
  emptyTimeTracking,
  entriesForWeek,
  entryDurationMinutes,
  exportTimesheetCsv,
  getActiveEntry,
  isActiveEntry,
  normalizeTimeTracking,
  saveContractor,
  updateTimeEntry,
  updateWorkHours,
  weekStartKey,
  shouldShowTimesheetStrip,
} from "../lib/timeTracking";

describe("timeTracking", () => {
  const base = new Date("2026-08-31T09:00:00.000Z");

  it("clocks in and out with duration", () => {
    let state = emptyTimeTracking();
    state = clockIn(state, { clientName: "Acme", title: "Design" }, base);
    expect(getActiveEntry(state)?.title).toBe("Design");
    state = clockOut(state, new Date("2026-08-31T11:30:00.000Z"));
    expect(getActiveEntry(state)).toBeUndefined();
    const entry = state.entries[0];
    expect(entry.durationMinutes).toBe(150);
    expect(entry.clientName).toBe("Acme");
    expect(state.defaultClientName).toBe("Acme");
  });

  it("treats empty clockOutAt as still active", () => {
    const entry = {
      id: "e1",
      clockInAt: "2026-08-31T09:00:00.000Z",
      clockOutAt: "   ",
      source: "clock" as const,
      createdAt: "",
      updatedAt: "",
    };
    expect(isActiveEntry(entry)).toBe(true);
    expect(getActiveEntry({ entries: [entry], savedClients: [] })?.id).toBe("e1");
  });

  it("prevents double clock-in", () => {
    let state = clockIn(emptyTimeTracking(), { title: "First" }, base);
    state = clockIn(state, { title: "Second" }, new Date("2026-08-31T10:00:00.000Z"));
    expect(state.entries).toHaveLength(1);
    expect(state.entries[0].title).toBe("First");
  });

  it("adds manual entries and supports edits", () => {
    let state = addManualEntry(emptyTimeTracking(), {
      clockInAt: "2026-08-30T13:00:00.000Z",
      clockOutAt: "2026-08-30T14:00:00.000Z",
      title: "Retro",
      clientName: "ClientCo",
    });
    expect(state.entries[0].source).toBe("manual");
    state = updateTimeEntry(state, state.entries[0].id, { note: "Billable" });
    expect(state.entries[0].note).toBe("Billable");
    expect(state.entries[0].source).toBe("manual");
  });

  it("filters entries by week", () => {
    const state = addManualEntry(
      addManualEntry(emptyTimeTracking(), {
        clockInAt: "2026-08-25T09:00:00.000Z",
        clockOutAt: "2026-08-25T10:00:00.000Z",
        title: "Last week",
      }),
      {
        clockInAt: "2026-08-31T09:00:00.000Z",
        clockOutAt: "2026-08-31T10:00:00.000Z",
        title: "This week",
      },
    );
    const weekKey = weekStartKey(new Date("2026-08-31T12:00:00.000Z"), false);
    const weekEntries = entriesForWeek(state, weekKey);
    expect(weekEntries).toHaveLength(1);
    expect(weekEntries[0].title).toBe("This week");
  });

  it("exports contractor-ready CSV", () => {
    const state = addManualEntry(emptyTimeTracking(), {
      clockInAt: "2026-08-31T09:00:00.000Z",
      clockOutAt: "2026-08-31T10:30:00.000Z",
      title: "Implementation",
      clientName: "Acme",
      projectId: "proj-1",
    });
    const csv = exportTimesheetCsv(state.entries, (id) => (id === "proj-1" ? "Website" : ""));
    expect(csv).toContain('"Date","Client","Project","Title"');
    expect(csv).toContain("Acme");
    expect(csv).toContain("Website");
    expect(csv).toContain("1.50");
  });

  it("normalizes invalid payloads", () => {
    expect(normalizeTimeTracking(null)).toEqual(emptyTimeTracking());
    expect(normalizeTimeTracking({ entries: [{ id: "x", clockInAt: "2026-01-01T00:00:00.000Z", source: "manual", createdAt: "", updatedAt: "" }] }).entries).toHaveLength(1);
    expect(normalizeTimeTracking({ entries: [{ bad: true }] }).entries).toHaveLength(0);
  });

  it("saves contractor as default and remembers saved clients", () => {
    const state = saveContractor(emptyTimeTracking(), "UML");
    expect(state.defaultClientName).toBe("UML");
    expect(state.savedClients).toEqual(["UML"]);
    const again = saveContractor(saveContractor(state, "Acme Corp"), "UML");
    expect(again.savedClients).toEqual(["UML", "Acme Corp"]);
  });

  it("infers default contractor from existing entries", () => {
    const state = normalizeTimeTracking({
      entries: [{
        id: "e1",
        clockInAt: "2026-08-31T09:00:00.000Z",
        clockOutAt: "2026-08-31T17:00:00.000Z",
        clientName: "UML",
        source: "manual",
        createdAt: "",
        updatedAt: "",
      }],
    });
    expect(state.defaultClientName).toBe("UML");
    expect(state.savedClients).toEqual(["UML"]);
  });

  it("recalculates hours when clock times are edited", () => {
    let state = addManualEntry(emptyTimeTracking(), {
      clockInAt: "2026-08-31T13:00:00.000Z",
      clockOutAt: "2026-08-31T14:00:00.000Z",
      title: "Manual entry",
    });
    expect(entryDurationMinutes(state.entries[0])).toBe(60);
    state = updateTimeEntry(state, state.entries[0].id, {
      clockInAt: "2026-08-31T13:00:00.000Z",
      clockOutAt: "2026-08-31T21:00:00.000Z",
    });
    expect(entryDurationMinutes(state.entries[0])).toBe(480);
    expect(state.entries[0].durationMinutes).toBe(480);
  });

  it("computes live duration for open entries", () => {
    const entry = {
      id: "e1",
      clockInAt: "2026-08-31T09:00:00.000Z",
      source: "clock" as const,
      createdAt: "",
      updatedAt: "",
    };
    expect(entryDurationMinutes(entry, Date.parse("2026-08-31T10:00:00.000Z"))).toBe(60);
  });

  it("is off until it is turned on", () => {
    const state = emptyTimeTracking();
    const night = new Date(2026, 7, 31, 22, 0, 0);
    expect(shouldShowTimesheetStrip(state, undefined, night)).toBe(false);
    expect(shouldShowTimesheetStrip(state, false, night)).toBe(false);
    expect(shouldShowTimesheetStrip(state, true, night)).toBe(true);
    // Work hours only narrow it down. They don't turn it on.
    const nine = updateWorkHours(state, { enabled: true, start: "21:00", end: "23:00" });
    expect(shouldShowTimesheetStrip(nine, undefined, night)).toBe(false);
    expect(shouldShowTimesheetStrip(nine, true, night)).toBe(true);
    // A clock you just started shows, unless you switched the bar off. One left running for days doesn't.
    const running = clockIn(state, {}, night);
    expect(shouldShowTimesheetStrip(running, undefined, night)).toBe(true);
    expect(shouldShowTimesheetStrip(running, false, night)).toBe(false);
    expect(shouldShowTimesheetStrip(running, undefined, new Date(2026, 8, 3))).toBe(false);
  });

  it("hides timesheet strip outside padded work hours when enabled", () => {
    let state = updateWorkHours(emptyTimeTracking(), { enabled: true, start: "09:00", end: "17:00", paddingMinutes: 60 });
    const beforeWindow = new Date(2026, 7, 31, 7, 30, 0);
    const duringWindow = new Date(2026, 7, 31, 8, 30, 0);
    const afterWindow = new Date(2026, 7, 31, 18, 30, 0);
    expect(shouldShowTimesheetStrip(state, true, beforeWindow)).toBe(false);
    expect(shouldShowTimesheetStrip(state, true, duringWindow)).toBe(true);
    expect(shouldShowTimesheetStrip(state, true, afterWindow)).toBe(false);
  });

  it("always shows timesheet strip while clocked in", () => {
    let state = updateWorkHours(emptyTimeTracking(), { enabled: true, start: "09:00", end: "17:00" });
    state = clockIn(state, { title: "Late shift" }, new Date(2026, 7, 31, 22, 0, 0));
    expect(shouldShowTimesheetStrip(state, undefined, new Date(2026, 7, 31, 22, 0, 0))).toBe(true);
  });
});
