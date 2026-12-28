import {
  clearPendingIcsImport,
  editIcsImportEvent,
  nameAllIcsImportEvents,
  getPendingIcsImport,
  selectedIcsImportEvents,
  stageIcsImport,
  toggleIcsImportSelection,
} from "../lifeos-mobile/src/lib/icsImportQueue";
import type { CalendarEvent } from "../lifeos-mobile/src/types";

function event(partial: Partial<CalendarEvent> & Pick<CalendarEvent, "id" | "title" | "start">): CalendarEvent {
  return { source: "iCal", ...partial };
}

describe("icsImportQueue", () => {
  afterEach(() => {
    clearPendingIcsImport();
  });

  it("stages parsed events without writing the calendar", () => {
    const staged = stageIcsImport(
      [
        event({ id: "ical-a", title: "Lecture", start: "2026-10-14T09:00" }),
        event({ id: "ical-b", title: "Lab", start: "2026-10-14T13:00" }),
      ],
      { sourceLabel: "uml.ics" },
    );
    expect(staged?.events).toHaveLength(2);
    expect(getPendingIcsImport()?.sourceLabel).toBe("uml.ics");
    expect(selectedIcsImportEvents()).toHaveLength(2);
  });

  it("leaves already-on-calendar events unchecked by default", () => {
    stageIcsImport(
      [
        event({ id: "ical-a", title: "Lecture", start: "2026-10-14T09:00" }),
        event({ id: "ical-b", title: "Lab", start: "2026-10-14T13:00" }),
      ],
      { existingIds: ["ical-a"] },
    );
    expect(selectedIcsImportEvents().map((item) => item.id)).toEqual(["ical-b"]);
  });

  it("toggles selection before approval", () => {
    stageIcsImport([event({ id: "ical-a", title: "Lecture", start: "2026-10-14T09:00" })]);
    toggleIcsImportSelection("ical-a");
    expect(selectedIcsImportEvents()).toHaveLength(0);
    toggleIcsImportSelection("ical-a");
    expect(selectedIcsImportEvents()).toHaveLength(1);
  });
});

describe("names for events read from a photo or PDF", () => {
  const shifts = ["a", "b", "c"].map((id) => ({ id, title: "Work shift", start: `2026-12-2${id === "a" ? 8 : 9}T11:00` }));
  const titles = () => selectedIcsImportEvents().map((event) => event.title);

  it("puts one name on all of them, and goes back when it's cleared", () => {
    stageIcsImport(shifts, { askNames: true });
    nameAllIcsImportEvents("Macy's");
    expect(titles()).toEqual(["Macy's", "Macy's", "Macy's"]);
    nameAllIcsImportEvents("  ");
    expect(titles()).toEqual(["Work shift", "Work shift", "Work shift"]);
  });

  it("changes one event, keeps its id, and never saves a blank name", () => {
    stageIcsImport(shifts, { askNames: true });
    editIcsImportEvent("b", { id: "other", title: "Inventory night", location: "Boston" });
    editIcsImportEvent("c", { title: " " });
    expect(titles()).toEqual(["Work shift", "Inventory night", "Work shift"]);
    expect(selectedIcsImportEvents()[1]).toMatchObject({ id: "b", location: "Boston" });
  });

  it("leaves everything unchecked when it's all on the calendar already", () => {
    expect(stageIcsImport(shifts, { askNames: true, existingIds: ["a", "b", "c"] })?.selectedIds).toEqual([]);
    expect(stageIcsImport(shifts, { existingIds: ["a", "b", "c"] })?.selectedIds).toHaveLength(3);
  });
});
