import { applySettings, changedSettings, missingHubs, ownChanges, settingsWrites, unsavedSwitches, withHubs } from "../lib/settingsPatch";
import { mergeSettingsWithEnvironmentDefaults } from "../lib/settingsDefaults";

it("saves only what changed, so an old copy can't turn Finance back off", () => {
  const oldTab = { enableTreasuryOS: false, accent: "#fff", icalSubscriptions: [{ id: "a", lastSyncedAt: "1" }] };
  let cloud: object = oldTab;
  cloud = applySettings(cloud, changedSettings(oldTab, { ...oldTab, enableTreasuryOS: true }));
  const refreshed = changedSettings(oldTab, { ...oldTab, icalSubscriptions: [{ id: "a", lastSyncedAt: "2" }] });
  expect(refreshed).toEqual({ icalSubscriptions: [{ id: "a", lastSyncedAt: "2" }] });
  expect(applySettings(cloud, refreshed)).toMatchObject({ enableTreasuryOS: true, icalSubscriptions: [{ lastSyncedAt: "2" }] });
});

it("ignores what Firebase drops or reorders, and removes with null", () => {
  expect(changedSettings({ a: 1, colors: { life: "x", work: "y" } }, { a: 1, colors: { work: "y", life: "x" }, nowTaskId: null, log: [], gone: undefined })).toEqual({});
  expect(changedSettings({ name: "Sam", on: true }, { name: undefined, on: true })).toEqual({ name: null });
  expect(changedSettings({ on: true }, {})).toEqual({ on: null });
  expect(applySettings({ name: "Sam", on: true }, { name: null })).toEqual({ on: true });
});

it("keeps a new account's other hubs off after its first change", () => {
  const cloud = {};
  const shown = mergeSettingsWithEnvironmentDefaults({}, cloud);
  const saved = applySettings(cloud, { ...unsavedSwitches(cloud, shown), ...changedSettings(shown, { ...shown, enableTreasuryOS: true }) });
  expect(mergeSettingsWithEnvironmentDefaults({}, saved)).toMatchObject({ enableTreasuryOS: true, enableWorkOS: false });
  expect(unsavedSwitches(saved, shown)).toEqual({});
});

it("an old copy of the app saving everything can't turn Finance off", () => {
  const cloud: Record<string, Record<string, unknown>> = { settings: { enableTreasuryOS: false, accent: "#fff" }, hubs: {} };
  for (const [path, value] of Object.entries(settingsWrites({ enableTreasuryOS: true, accent: "#000" }))) {
    const [home, key] = path.split("/");
    cloud[home][key] = value;
  }
  expect(cloud).toEqual({ settings: { enableTreasuryOS: true, accent: "#000" }, hubs: { enableTreasuryOS: true } });
  cloud.settings = { enableTreasuryOS: false, accent: "#fff" }; // The old copy overwrites the lot.
  expect(withHubs(cloud.settings, cloud.hubs)).toEqual({ enableTreasuryOS: true, accent: "#fff" });
});

it("reads plain settings when hubs is empty, and off stays off", () => {
  expect(withHubs({ enableTreasuryOS: true }, null)).toEqual({ enableTreasuryOS: true });
  expect(withHubs({ enableTreasuryOS: true }, { enableTreasuryOS: false, accent: "x" })).toEqual({ enableTreasuryOS: false });
});

it("a tab that's a beat behind doesn't save over a change from the phone", () => {
  const old = { enableTreasuryOS: false, accent: "#fff" };
  const cloud = { enableTreasuryOS: true, accent: "#fff" };
  expect(ownChanges(cloud, old, old)).toEqual({});
  expect(ownChanges(cloud, old, { ...old, accent: "#000" })).toEqual({ accent: "#000" });
  expect(ownChanges(cloud, cloud, old)).toEqual({ enableTreasuryOS: false });
  expect(ownChanges({ accent: "#fff" }, old, old)).toEqual({ enableTreasuryOS: false });
});

it("copies over only hub settings that aren't protected yet", () => {
  expect(missingHubs({ enableTreasuryOS: false, enableWorkOS: true, entitlement: { status: "pro" }, accent: "x" }, { enableTreasuryOS: true })).toEqual({ enableWorkOS: true, entitlement: { status: "pro" } });
  expect(missingHubs({ enableWorkOS: true, entitlement: null }, { enableWorkOS: false })).toEqual({});
});
test("an old copy of the app can't bring the timesheet back", () => {
  const cloud = settingsWrites({ showTimesheet: false });
  expect(cloud).toEqual({ "settings/showTimesheet": false, "hubs/showTimesheet": false });
  // It saves every setting it knows about, and it doesn't know this one.
  expect(withHubs({ accent: "x" }, { showTimesheet: false })).toEqual({ accent: "x", showTimesheet: false });
  expect(withHubs({ showTimesheet: true }, { showTimesheet: false }).showTimesheet).toBe(false);
});
