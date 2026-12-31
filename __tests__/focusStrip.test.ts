import { buildFocusStripKeys, enabledFocusStripHubs } from "@/lib/focusStrip";

describe("focus strip", () => {
  it("uses Library when no hubs are enabled", () => {
    expect(buildFocusStripKeys({})).toEqual(["home", "calendar", "tasks", "library"]);
  });

  it("includes every enabled hub between Home and Calendar/Tasks", () => {
    expect(
      buildFocusStripKeys({
        enableWorkOS: true,
        enableCareerOS: true,
        enableSchoolOS: true,
        enableStudyAbroad: true,
        enableTreasuryOS: true,
      }),
    ).toEqual([
      "home",
      "work",
      "career",
      "school",
      "study-abroad",
      "treasury",
      "calendar",
      "tasks",
    ]);
  });

  it("follows sidebar Environments order", () => {
    expect(
      enabledFocusStripHubs({
        enableCareerOS: true,
        enableWorkOS: true,
        enableSchoolOS: true,
      }),
    ).toEqual(["work", "career", "school"]);
  });

  it("omits disabled hubs only", () => {
    expect(
      buildFocusStripKeys({
        enableCareerOS: true,
        enableSchoolOS: false,
        enableWorkOS: true,
      }),
    ).toEqual(["home", "work", "career", "calendar", "tasks"]);
  });
});
