import { applySettings, changedSettings, unsavedSwitches } from "../lib/settingsPatch";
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
  expect(mergeSettingsWithEnvironmentDefaults({}, saved)).toMatchObject({ enableTreasuryOS: true, enableWorkOS: false, enableMasterOS: false });
  expect(unsavedSwitches(saved, shown)).toEqual({});
});
