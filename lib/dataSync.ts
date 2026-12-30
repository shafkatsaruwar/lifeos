import { ref, set, get, onValue, update, Unsubscribe } from 'firebase/database';
import { getClientDatabase } from './firebase';
import { logger } from './logger';
import { withErrorHandling, retryOperation } from './firebaseErrors';
import { FIREBASE_PATHS } from './constants';
import { parseCalendarFromCloud, parseTasksFromCloud, parseProjectsFromCloud, validateSettings, type CalendarEvent } from './validation';
import { settingsWrites, withHubs } from './settingsPatch';
import { writeTaskBackup } from './taskBackup';

const listeners: Map<string, Unsubscribe> = new Map();

/**
 * Every save replaces the whole cloud copy of a section. So a section can only be
 * saved after it has loaded for this user; otherwise a failed load, which looks
 * just like an empty section, would erase the real one.
 */
const loadedKeys = new Set<string>();
let failedKeys: string[] = [];
const failedKeyListeners = new Set<(keys: string[]) => void>();

function setFailedKeys(next: string[]) {
  failedKeys = next;
  failedKeyListeners.forEach((listener) => listener(failedKeys));
}

function markLoaded(key: string) {
  loadedKeys.add(key);
  if (failedKeys.includes(key)) setFailedKeys(failedKeys.filter((item) => item !== key));
}

function markFailed(key: string) {
  loadedKeys.delete(key);
  if (!failedKeys.includes(key)) setFailedKeys([...failedKeys, key]);
}

function resetLoadedKeys() {
  loadedKeys.clear();
  if (failedKeys.length) setFailedKeys([]);
}

/** Signed out or switched accounts while loading: the result is for someone else, so it never arrives. */
const superseded = () => new Promise<never>(() => {});

const SLOW_LOAD_MS = 12_000;

/** With no connection Firebase waits forever instead of failing, so say something. Clears itself if the load gets through. */
function flagIfSlow(key: string) {
  const userAtStart = getUserId();
  const timer = setTimeout(() => {
    if (getUserId() === userAtStart) markFailed(key);
  }, SLOW_LOAD_MS);
  return () => clearTimeout(timer);
}

/** Tells the UI which sections didn't load, and so won't save. */
export function subscribeFailedKeys(listener: (keys: string[]) => void): () => void {
  failedKeyListeners.add(listener);
  listener(failedKeys);
  return () => {
    failedKeyListeners.delete(listener);
  };
}

export function setUserId(userId: string) {
  if (typeof window !== 'undefined') {
    if (getUserId() !== userId) resetLoadedKeys();
    sessionStorage.setItem('lifeos-user-id', userId);
  }
}

export function clearUserId() {
  resetLoadedKeys();
  if (typeof window !== 'undefined') {
    sessionStorage.removeItem('lifeos-user-id');
  }
}

export function getUserId(): string | null {
  if (typeof window === 'undefined') return null;
  return sessionStorage.getItem('lifeos-user-id');
}

function cleanUndefined(obj: any): any {
  if (Array.isArray(obj)) {
    return obj.map(item => cleanUndefined(item));
  }
  if (obj !== null && typeof obj === 'object') {
    return Object.fromEntries(
      Object.entries(obj)
        .filter(([, value]) => value !== undefined)
        .map(([key, value]) => [key, cleanUndefined(value)])
    );
  }
  return obj;
}

/** `replace` is only for restoring a backup, where the user chose to overwrite the cloud copy. */
export async function syncDataToFirebase(key: string, data: any, options: { replace?: boolean } = {}) {
  if (!process.env.NEXT_PUBLIC_FIREBASE_DB_URL) return;
  if (typeof window === 'undefined') return; // Don't sync on server
  if (!options.replace && !loadedKeys.has(key)) {
    logger.warn(`Not saving ${key}: it hasn't loaded`);
    return;
  }

  return withErrorHandling(async () => {
    const database = getClientDatabase();
    if (!database) {
      throw new Error('Database not initialized');
    }

    const userId = getUserId();
    if (!userId) {
      throw new Error('No user ID available');
    }

    const cleanedData = cleanUndefined(data);
    const path = FIREBASE_PATHS[key as keyof typeof FIREBASE_PATHS]?.(userId) || `users/${userId}/${key}`;

    // Retry on network errors
    await retryOperation(
      () => set(ref(database, path), cleanedData),
      3,
      1000
    );

    // Mirror tasks locally so a future bad cloud read can be recovered.
    if (key === 'tasks' && Array.isArray(cleanedData)) {
      writeTaskBackup(userId, cleanedData);
    }

    if (options.replace) markLoaded(key);
    logger.info(`Synced ${key} to Firebase`);
  }, `syncDataToFirebase[${key}]`);
}

export async function loadDataFromFirebase(key: string) {
  if (!process.env.NEXT_PUBLIC_FIREBASE_DB_URL) return null;
  if (typeof window === 'undefined') return null; // Don't load on server

  const userAtStart = getUserId();
  const settled = flagIfSlow(key);
  let ok = false;
  const result = await withErrorHandling(async () => {
    const value = await readSection(key);
    ok = true;
    return value;
  }, `loadDataFromFirebase[${key}]`);
  settled();
  if (getUserId() !== userAtStart) return superseded();
  if (ok) markLoaded(key);
  else markFailed(key);
  return result;
}

/** Throws when the section can't be read. Null means it doesn't exist yet. */
async function readSection(key: string) {
  const database = getClientDatabase();
  if (!database) throw new Error('Database not initialized');

  const userId = getUserId();
  if (!userId) throw new Error('No user ID available');

  const path = FIREBASE_PATHS[key as keyof typeof FIREBASE_PATHS]?.(userId) || `users/${userId}/${key}`;
  const snapshot = await retryOperation(
    () => get(ref(database, path)),
    3,
    1000
  );

  if (!snapshot.exists()) {
    logger.info(`No data found for ${key}`);
    return null;
  }

  const data = snapshot.val();

  // Validate data based on key
  switch (key) {
    case 'tasks': {
      // Soft-parse + coerce object maps. Never all-or-nothing reject — that
      // used to return null, which the UI treated as "empty" and then wrote
      // [] back to Firebase, wiping the user's list.
      const parsed = parseTasksFromCloud(data);
      if (parsed.invalidShape) {
        logger.warn('Invalid tasks shape from Firebase', { type: typeof data });
        throw new Error('Invalid tasks payload shape');
      }
      if (parsed.dropped > 0) {
        logger.warn(`Dropped ${parsed.dropped} unreadable task(s) from Firebase`);
      }
      logger.info(`Loaded tasks from Firebase (${parsed.data.length})`);
      return parsed.data;
    }
    case 'projects': {
      const parsed = parseProjectsFromCloud(data);
      if (parsed.invalidShape) throw new Error('Invalid projects payload shape');
      logger.info('Loaded projects from Firebase');
      return parsed.projects;
    }
    case 'calendar': {
      const parsed = parseCalendarFromCloud(data);
      if (parsed.invalidShape) {
        throw new Error('Invalid calendar payload shape');
      }
      logger.info('Loaded calendar from Firebase');
      return parsed.events;
    }
    case 'settings': {
      const hubs = await retryOperation(() => get(ref(database, `users/${userId}/hubs`)), 3, 1000);
      const validation = validateSettings(withHubs(data, hubs.val()));
      if (!validation.success) {
        throw new Error('Invalid settings payload');
      }
      logger.info('Loaded settings from Firebase');
      return validation.data;
    }
    default:
      logger.info(`Loaded ${key} from Firebase`);
      return data;
  }
}

/** Discriminated task load so the UI never confuses "error" with "empty workspace". */
export type TaskCloudLoad =
  | { status: 'ok'; tasks: unknown[] }
  | { status: 'missing' }
  | { status: 'error'; message: string };

export async function loadTasksFromFirebase(): Promise<TaskCloudLoad> {
  if (!process.env.NEXT_PUBLIC_FIREBASE_DB_URL) return { status: 'missing' };
  if (typeof window === 'undefined') return { status: 'missing' };

  const settled = flagIfSlow('tasks');
  try {
    const database = getClientDatabase();
    if (!database) return { status: 'error', message: 'Database not initialized' };

    const userId = getUserId();
    if (!userId) return { status: 'error', message: 'No user ID available' };

    const path = FIREBASE_PATHS.tasks(userId);
    const snapshot = await retryOperation(() => get(ref(database, path)), 3, 1000);
    if (getUserId() !== userId) return superseded();

    if (!snapshot.exists()) {
      logger.info('No data found for tasks');
      markLoaded('tasks');
      return { status: 'missing' };
    }

    const parsed = parseTasksFromCloud(snapshot.val());
    if (parsed.invalidShape) {
      markFailed('tasks');
      return { status: 'error', message: 'Invalid tasks payload shape' };
    }
    if (parsed.dropped > 0) {
      logger.warn(`Dropped ${parsed.dropped} unreadable task(s) from Firebase`);
    }
    markLoaded('tasks');
    return { status: 'ok', tasks: parsed.data };
  } catch (error) {
    markFailed('tasks');
    const message = error instanceof Error ? error.message : String(error);
    logger.error('loadTasksFromFirebase failed', error instanceof Error ? error : new Error(message));
    return { status: 'error', message };
  } finally {
    settled();
  }
}

export type CalendarCloudLoad =
  | { status: 'ok'; events: CalendarEvent[] }
  | { status: 'missing' }
  | { status: 'error' };

/** Like loadTasksFromFirebase: a failed load must not look like an empty calendar, or the empty list gets saved. */
export async function loadCalendarFromFirebase(): Promise<CalendarCloudLoad> {
  if (!process.env.NEXT_PUBLIC_FIREBASE_DB_URL) return { status: 'missing' };
  if (typeof window === 'undefined') return { status: 'missing' };

  const settled = flagIfSlow('calendar');
  try {
    const database = getClientDatabase();
    const userId = getUserId();
    if (!database || !userId) return { status: 'error' };

    const snapshot = await retryOperation(() => get(ref(database, FIREBASE_PATHS.calendar(userId))), 3, 1000);
    if (getUserId() !== userId) return superseded();
    if (!snapshot.exists()) {
      markLoaded('calendar');
      return { status: 'missing' };
    }

    const parsed = parseCalendarFromCloud(snapshot.val());
    if (parsed.invalidShape) throw new Error('Invalid calendar payload shape');
    if (parsed.dropped > 0) logger.warn(`Skipped ${parsed.dropped} unreadable event(s) from Firebase`);
    markLoaded('calendar');
    return { status: 'ok', events: parsed.events };
  } catch (error) {
    markFailed('calendar');
    logger.error('loadCalendarFromFirebase failed', error instanceof Error ? error : new Error(String(error)));
    return { status: 'error' };
  } finally {
    settled();
  }
}

export function listenToFirebaseChanges(key: string, callback: (data: any) => void) {
  if (!process.env.NEXT_PUBLIC_FIREBASE_DB_URL) return () => {};
  if (typeof window === 'undefined') return () => {};

  try {
    const database = getClientDatabase();
    if (!database) {
      console.warn('Firebase database not initialized for listener');
      return () => {};
    }

    console.log(`Setting up listener for ${key}`);

    // Unsubscribe from previous listener if exists
    if (listeners.has(key)) {
      const unsubscribe = listeners.get(key);
      if (unsubscribe) {
        console.log(`Unsubscribing from previous ${key} listener`);
        unsubscribe();
      }
    }

    // Set up real-time listener
    const userId = getUserId();
    if (!userId) return () => {};
    const unsubscribe = onValue(
      ref(database, `users/${userId}/${key}`),
      (snapshot) => {
        try {
          console.log(`Listener fired for ${key}`, snapshot.exists());
          if (snapshot.exists()) {
            const data = snapshot.val();
            console.log(`Received ${key} update:`, data);
            callback(data);
          }
        } catch (err) {
          console.error(`Error processing ${key} update:`, err);
        }
      },
      (error) => {
        console.error(`Firebase listener error for ${key}:`, error);
      }
    );

    listeners.set(key, unsubscribe);
    console.log(`Listener for ${key} set up successfully`);
    return unsubscribe;
  } catch (error) {
    console.error(`Failed to set up listener for ${key}:`, error);
    return () => {};
  }
}

/** Settings as they should be read, whenever they change here or on another device. */
export function listenToSettings(callback: (settings: Record<string, unknown>) => void): () => void {
  const database = getClientDatabase();
  const userId = getUserId();
  if (!process.env.NEXT_PUBLIC_FIREBASE_DB_URL || !database || !userId) return () => {};
  const seen: { settings?: Record<string, unknown> | null; hubs?: unknown } = {};
  // One without the other could show a hub as off for a moment, so wait for both.
  const follow = (key: 'settings' | 'hubs') =>
    onValue(
      ref(database, `users/${userId}/${key}`),
      (snapshot) => {
        seen[key] = snapshot.val();
        if (seen.settings && seen.hubs !== undefined) callback(withHubs(seen.settings, seen.hubs));
      },
      (error) => logger.warn(`Settings listener stopped: ${error.message}`),
    );
  const stops = [follow('settings'), follow('hubs')];
  return () => stops.forEach((stop) => stop());
}

export function stopListeningToFirebaseChanges(key: string) {
  const unsubscribe = listeners.get(key);
  if (unsubscribe) {
    unsubscribe();
    listeners.delete(key);
  }
}

/** Writes only these fields, leaving the rest as the cloud has it. Null removes one. */
export async function patchFirebase(key: string, patch: Record<string, unknown>) {
  if (!process.env.NEXT_PUBLIC_FIREBASE_DB_URL || typeof window === 'undefined') return;
  if (!loadedKeys.has(key)) {
    logger.warn(`Not saving ${key}: it hasn't loaded`);
    return;
  }
  return withErrorHandling(async () => {
    const database = getClientDatabase();
    const userId = getUserId();
    if (!database || !userId) throw new Error('Not signed in');
    const writes = key === 'settings' ? settingsWrites(patch) : Object.fromEntries(Object.entries(patch).map(([field, value]) => [`${key}/${field}`, value]));
    await retryOperation(() => update(ref(database, `users/${userId}`), cleanUndefined(writes)), 3, 1000);
  }, `patchFirebase[${key}]`);
}
export async function syncAllData(tasks: any, projects: any, events: any, brainItems: any, settings: any, dark: boolean, classes: any[] = [], notes: any[] = [], resources: any[] = [], life: any = null, school: any = null, work: any = null, studyAbroad: any = null, career: any = null, guided: any = null) {
  await Promise.all([
    syncDataToFirebase('tasks', tasks),
    syncDataToFirebase('projects', projects),
    syncDataToFirebase('calendar', events),
    syncDataToFirebase('brain', brainItems),
    syncDataToFirebase('settings', settings),
    syncDataToFirebase('dark', dark),
    syncDataToFirebase('classes', classes),
    syncDataToFirebase('notes', notes),
    syncDataToFirebase('resources', resources),
    ...(life ? [syncDataToFirebase('life', life)] : []),
    ...(school ? [syncDataToFirebase('school', school)] : []),
    ...(work ? [syncDataToFirebase('work', work)] : []),
    ...(studyAbroad ? [syncDataToFirebase('studyAbroad', studyAbroad)] : []),
    ...(career ? [syncDataToFirebase('career', career)] : []),
    ...(guided ? [syncDataToFirebase('guided', guided)] : []),
  ]);
}

export async function pullAllDataFromFirebase() {
  if (!process.env.NEXT_PUBLIC_FIREBASE_DB_URL) return null;
  if (typeof window === 'undefined') return null;

  try {
    const [tasks, projects, calendar, brain, settings, dark, classes, notes, resources, life, school, work, timeTracking, studyAbroad, career, guided] = await Promise.all([
      loadDataFromFirebase('tasks'),
      loadDataFromFirebase('projects'),
      loadDataFromFirebase('calendar'),
      loadDataFromFirebase('brain'),
      loadDataFromFirebase('settings'),
      loadDataFromFirebase('dark'),
      loadDataFromFirebase('classes'),
      loadDataFromFirebase('notes'),
      loadDataFromFirebase('resources'),
      loadDataFromFirebase('life'),
      loadDataFromFirebase('school'),
      loadDataFromFirebase('work'),
      loadDataFromFirebase('timeTracking'),
      loadDataFromFirebase('studyAbroad'),
      loadDataFromFirebase('career'),
      loadDataFromFirebase('guided'),
    ]);

    return { tasks, projects, calendar, brain, settings, dark, classes, notes, resources, life, school, work, timeTracking, studyAbroad, career, guided };
  } catch (error) {
    console.error('Failed to pull data from Firebase:', error);
    return null;
  }
}
