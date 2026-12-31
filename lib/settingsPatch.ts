import { ENVIRONMENT_ENABLE_KEYS } from "./settingsDefaults";

/**
 * Settings are shared by the phone, the website and any tab left open, so a save writes only what
 * changed. Saving the whole thing let an old copy turn things back off.
 */
export type SettingsRecord = Record<string, unknown>;

/** What Firebase would keep: no nulls or empties, and keys in one order. */
function kept(value: unknown): unknown {
  if (value === null || value === undefined) return undefined;
  if (Array.isArray(value)) return value.length ? value.map((item) => kept(item) ?? null) : undefined;
  if (typeof value !== "object") return value;
  const entries = Object.entries(value).map(([key, item]) => [key, kept(item)] as const).filter(([, item]) => item !== undefined).sort(([a], [b]) => (a < b ? -1 : 1));
  return entries.length ? Object.fromEntries(entries) : undefined;
}
const same = (a: unknown, b: unknown) => JSON.stringify(kept(a)) === JSON.stringify(kept(b));

/** Each setting that differs, with its new value. Null means it was removed. */
export function changedSettings(before: object, after: object): SettingsRecord {
  const [from, to] = [before as SettingsRecord, after as SettingsRecord];
  const patch: SettingsRecord = {};
  for (const key of new Set([...Object.keys(from), ...Object.keys(to)])) {
    if (!same(from[key], to[key])) patch[key] = to[key] === undefined ? null : JSON.parse(JSON.stringify(to[key]));
  }
  return patch;
}

export function applySettings<T extends object>(settings: T, patch: SettingsRecord): T {
  const next: SettingsRecord = { ...(settings as SettingsRecord) };
  for (const [key, value] of Object.entries(patch)) {
    if (value === null) delete next[key];
    else next[key] = value;
  }
  return next as T;
}

/**
 * Hub switches the cloud has never stored. The first save has to include them: once any switch is
 * stored, the missing ones are read as on.
 */
export function unsavedSwitches(cloud: object, settings: object): SettingsRecord {
  const missing = ENVIRONMENT_ENABLE_KEYS.filter((key) => typeof (cloud as SettingsRecord)[key] !== "boolean" && typeof (settings as SettingsRecord)[key] === "boolean");
  return Object.fromEntries(missing.map((key) => [key, (settings as SettingsRecord)[key]]));
}

/**
 * Which hubs are on, whether they're unlocked, and the timesheet switch also live on their own at users/{uid}/hubs. Copies
 * of the app from before that (an old Mac app, a phone that hasn't updated) save all their settings at
 * once and don't know about it, so they can't change these here.
 */
const HUB_KEYS: readonly string[] = [...ENVIRONMENT_ENABLE_KEYS, "entitlement", "showTimesheet"];

/** A save split into its two homes, as paths under users/{uid}. */
export function settingsWrites(patch: SettingsRecord): SettingsRecord {
  return Object.fromEntries(Object.entries(patch).flatMap(([key, value]) => [[`settings/${key}`, value], ...(HUB_KEYS.includes(key) ? [[`hubs/${key}`, value]] : [])]));
}

/** Hub settings that aren't in hubs yet, so they get protected without anyone having to flip them. */
export function missingHubs(settings: object, hubs: unknown): SettingsRecord {
  const have = (hubs && typeof hubs === "object" ? hubs : {}) as SettingsRecord;
  return Object.fromEntries(Object.entries(settings).filter(([key, value]) => HUB_KEYS.includes(key) && value !== null && value !== undefined && !(key in have)));
}

/** Settings as they should be read: what's in hubs wins. */
export function withHubs<T extends object>(settings: T, hubs: unknown): T {
  if (!hubs || typeof hubs !== "object") return settings;
  const known = Object.entries(hubs).filter(([key, value]) => HUB_KEYS.includes(key) && value !== null && value !== undefined);
  return { ...settings, ...Object.fromEntries(known) };
}

/** What this tab should save: differences from the cloud, minus any the cloud already has and nobody changed here. */
export function ownChanges(cloud: object, before: object, after: object): SettingsRecord {
  const changedHere = changedSettings(before, after);
  const has = kept(cloud) as SettingsRecord | undefined;
  return Object.fromEntries(Object.entries(changedSettings(cloud, after)).filter(([key]) => key in changedHere || !(has && key in has)));
}
