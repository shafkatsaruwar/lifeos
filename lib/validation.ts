import { z } from 'zod';
import { MAX_FOCUS_MINUTES, MIN_FOCUS_MINUTES } from './constants';

const AcademicTypeSchema = z.enum([
  'Assignment',
  'Project',
  'Exam',
  'Quiz',
  'Lab',
  'Reading',
  'Discussion',
]);

// Zod schemas for runtime validation of Firebase data.
// School assignments are normal tasks with classId/academicType — stripping those
// on load made SchoolOS show "0 due" and then sync wrote the stripped list back.
export const TaskSchema = z.object({
  id: z.number(),
  title: z.string().min(1, 'Task title required'),
  project: z.string(),
  color: z.string(),
  due: z.string(), // ISO date format
  startTime: z.string().optional(), // HH:MM format, e.g., "14:30"
  priority: z.enum(['High', 'Medium', 'Low']),
  focusMinutes: z.number().min(5).max(240),
  energy: z.enum(['Low', 'Medium', 'High']),
  status: z.string().optional(),
  notes: z.string().optional(),
  checklist: z.array(z.string()).optional(),
  checklistProgress: z.array(z.boolean()).optional(),
  handoffNote: z.string().optional(),
  nextAction: z.string().optional(),
  followUpDate: z.string().optional(),
  recurringDays: z.number().optional(),
  completedAt: z.string().optional(),
  done: z.boolean().optional(),
  canceled: z.boolean().optional(),
  classId: z.string().optional(),
  academicType: AcademicTypeSchema.or(z.string()).optional(),
  gradeCategoryId: z.string().optional(),
  gradeWeight: z.number().optional(),
  pointsEarned: z.number().min(0).optional(),
  pointsPossible: z.number().min(0).optional(),
  submission: z.string().optional(),
  calendarEventId: z.string().optional(),
  // Keep loose — malformed props must not drop the whole assignment.
  customProperties: z.array(z.any()).optional(),
  focusRemainingSeconds: z.number().optional(),
  focusSessionStarted: z.boolean().optional(),
  focusSessionRunning: z.boolean().optional(),
  focusHalfwayPrompted: z.boolean().optional(),
  focusUpdatedAt: z.string().optional(),
}).passthrough();

export const ProjectSchema = z.object({
  name: z.string().min(1),
  kind: z.enum(['maintenance', 'finishable']),
  // Older LifeOS records store `iconName` because React icon components cannot
  // be persisted. Accept both shapes so a harmless UI update never makes a
  // user's existing spaces look like invalid/missing cloud data.
  icon: z.enum(['Zap', 'Aperture', 'Sparkles', 'FileText', 'UserRound', 'FolderKanban', 'BriefcaseBusiness', 'Camera', 'Code2', 'HeartPulse', 'Utensils', 'BookOpen']).optional(),
  iconName: z.enum(['Zap', 'Aperture', 'Sparkles', 'FileText', 'UserRound', 'FolderKanban', 'BriefcaseBusiness', 'Camera', 'Code2', 'HeartPulse', 'Utensils', 'BookOpen']).optional(),
  color: z.string(),
  desc: z.string().optional(),
}).refine(project => Boolean(project.icon || project.iconName), {
  message: 'A project icon is required',
});

export const CalendarEventSchema = z.object({
  id: z.string(),
  title: z.string(),
  start: z.string(), // ISO datetime
  end: z.string().optional(),
  source: z.enum(['LifeOS', 'iCal', 'Google', 'Outlook', 'Work', 'Synapse']),
  color: z.string(),
  notes: z.string().optional(),
  location: z.string().optional(),
  /** Meeting / join link (Zoom, Teams, Webex, etc.). */
  url: z.string().optional(),
  /** When true, a multi-day range only appears Mon–Fri. */
  weekdaysOnly: z.boolean().optional(),
  /**
   * Optional reverse link to a LifeOS task for scheduled work sessions.
   * Complements Task.calendarEventId (primary Route-to-Task link).
   */
  linkedTaskId: z.number().optional(),
  // The website saves this list back, so fields only the phone uses (repeat,
  // repeatUntil, calendarId…) must survive the round trip.
}).passthrough();

export const SettingsSchema = z.object({
  accent: z.string().optional(),
  workspaceColors: z.object({
    life: z.string().optional(),
    school: z.string().optional(),
    work: z.string().optional(),
    studyAbroad: z.string().optional(),
    treasuryOS: z.string().optional(),
    masterOS: z.string().optional(),
  }).optional(),
  compactMode: z.boolean().optional(),
  reduceMotion: z.boolean().optional(),
  dailyDigest: z.boolean().optional(),
  focusReminders: z.boolean().optional(),
  calendarAlerts: z.boolean().optional(),
  soundEffects: z.boolean().optional(),
  defaultFocusMinutes: z.number().optional(),
  defaultEnergy: z.enum(['Low', 'Medium', 'High']).optional(),
  weekStartsMonday: z.boolean().optional(),
  nowTaskId: z.number().nullable().optional(),
  spaceContext: z.record(z.string(), z.object({
    lastTaskId: z.number().optional(),
    lastFilter: z.string().optional(),
    updatedAt: z.string().optional(),
  })).optional(),
  ambientActivity: z.object({
    title: z.string(),
    startedAt: z.string(),
    note: z.string().optional(),
    spaceName: z.string().optional(),
    spaceColor: z.string().optional(),
  }).nullable().optional(),
  currentEnergy: z.enum(['Low', 'Medium', 'High']).optional(),
  dailyReviewDate: z.string().optional(),
  weeklyReviewDate: z.string().optional(),
  momentumLog: z.array(z.object({
    id: z.string(),
    at: z.string(),
    type: z.enum(['done', 'focus', 'capture']),
    title: z.string(),
  })).optional(),
  showCaptureCommands: z.boolean().optional(),
  showTimesheet: z.boolean().optional(),
  nowQueueIds: z.array(z.number()).optional(),
  enableLifeOS: z.boolean().optional(),
  enableSchoolOS: z.boolean().optional(),
  enableWorkOS: z.boolean().optional(),
  enableCareerOS: z.boolean().optional(),
  enableStudyAbroad: z.boolean().optional(),
  enableTreasuryOS: z.boolean().optional(),
  enableMasterOS: z.boolean().optional(),
  preferredName: z.string().optional(),
  defaultCalendarView: z.enum(['upcoming', 'month', 'day']).optional(),
  /** Calendar layer visibility (events / task deadlines / scheduled tasks). */
  calendarLayerVisibility: z.object({
    events: z.boolean().optional(),
    deadlines: z.boolean().optional(),
    scheduledTasks: z.boolean().optional(),
  }).optional(),
  /** Mobile first-run onboarding — preserve across web sync. */
  onboardingStartedAt: z.string().optional(),
  onboardingCompletedAt: z.string().optional(),
  onboardingVersion: z.number().optional(),
  themeMode: z.enum(['system', 'light', 'dark']).optional(),
  /** Named Atelier personality (Studio-ready). Optional; UX may still say Light/Dark. */
  personality: z.enum(['atelier-light', 'atelier-dark']).optional(),
  /** Appearance Studio wallpaper (Phase 3). */
  wallpaperId: z.enum(['none', 'solid', 'midnight', 'aurora', 'ember', 'mist']).optional(),
  wallpaperSolid: z.string().optional(),
  glassLevel: z.enum(['off', 'subtle', 'balanced', 'high']).optional(),
  /** Now dashboard widget layout (Phase 4) — show/hide + order. */
  nowWidgetLayout: z.object({
    order: z.array(z.enum(['weather', 'quote', 'today', 'focus', 'rings', 'hubs', 'copilot'])).optional(),
    hidden: z.array(z.enum(['weather', 'quote', 'today', 'focus', 'rings', 'hubs', 'copilot'])).optional(),
  }).optional(),
  /** Activity rings goals (Phase 5) — completed tasks + focus minutes vs targets. */
  activityRingsGoals: z.object({
    period: z.enum(['daily', 'weekly']).optional(),
    tasksTarget: z.number().optional(),
    focusMinutesTarget: z.number().optional(),
  }).optional(),
  /** Tasks page view mode (Phase 6) — list | board; calendar hands off to Calendar view. */
  tasksViewMode: z.enum(['list', 'board', 'calendar']).optional(),
  /** FocusMode appearance (Phase 7) — same timer; immersive is presentation only. */
  focusAppearance: z.enum(['standard', 'immersive']).optional(),
  /** Saved webcal / .ics subscription feeds (multi-calendar subscribe). */
  icalSubscriptions: z.array(z.object({
    id: z.string(),
    url: z.string(),
    name: z.string(),
    color: z.string(),
    lastSyncedAt: z.string().optional(),
    lastError: z.string().optional(),
  })).optional(),
  /** Access entitlement — promo year or paid Pro. */
  entitlement: z.object({
    status: z.enum(['none', 'promo', 'pro']),
    expiresAt: z.string().optional(),
    unlockedAt: z.string().optional(),
    source: z.enum(['promo', 'stripe', 'app_store']).optional(),
    promoCode: z.string().optional(),
  }).optional().nullable(),
}).passthrough();

export const ResourceSchema = z.object({
  id: z.string(),
  name: z.string(),
  type: z.string(),
  size: z.number(),
  url: z.string(),
  uploadedAt: z.string(),
  classId: z.string().optional(),
  projectName: z.string().optional(),
  storagePath: z.string().optional(),
  storage: z.enum(['cloud', 'local']).optional(),
});

/**
 * Firebase RTDB stores dense 0..n arrays as arrays, but any hole (or some
 * client writes) turns the path into an object map `{ "0": ..., "2": ... }`.
 * Treating that as "no data" is how a full task list can disappear on load.
 */
export function coerceFirebaseList(data: unknown): unknown[] | null {
  if (data == null) return null;
  if (Array.isArray(data)) return data;
  if (typeof data === 'object') return Object.values(data as Record<string, unknown>);
  return null;
}

function softRepairTask(raw: unknown): unknown {
  if (!raw || typeof raw !== 'object') return raw;
  const task = { ...(raw as Record<string, unknown>) };

  if (typeof task.focusMinutes === 'number' && Number.isFinite(task.focusMinutes)) {
    task.focusMinutes = Math.min(
      MAX_FOCUS_MINUTES,
      Math.max(MIN_FOCUS_MINUTES, Math.round(task.focusMinutes)),
    );
  } else if (task.focusMinutes != null) {
    const parsed = Number(task.focusMinutes);
    task.focusMinutes = Number.isFinite(parsed)
      ? Math.min(MAX_FOCUS_MINUTES, Math.max(MIN_FOCUS_MINUTES, Math.round(parsed)))
      : 45;
  }

  if (task.priority !== 'High' && task.priority !== 'Medium' && task.priority !== 'Low') {
    task.priority = 'Medium';
  }
  if (task.energy !== 'Low' && task.energy !== 'Medium' && task.energy !== 'High') {
    task.energy = 'Medium';
  }
  if (typeof task.title !== 'string' || !task.title.trim()) {
    task.title = typeof task.title === 'string' && task.title.length ? task.title : 'Untitled task';
  }
  if (typeof task.project !== 'string') task.project = 'Inbox';
  if (typeof task.color !== 'string' || !task.color) task.color = '#625af6';
  if (typeof task.due !== 'string') task.due = '';
  if (typeof task.id !== 'number' || !Number.isFinite(task.id)) {
    const asNum = Number(task.id);
    task.id = Number.isFinite(asNum) ? asNum : Date.now();
  }

  return task;
}

export type ParsedCloudTasks = {
  success: boolean;
  /** Valid (or soft-repaired) tasks. Empty when the cloud value was empty. */
  data: z.infer<typeof TaskSchema>[];
  dropped: number;
  /** True when the payload was not array-shaped and not an object map. */
  invalidShape: boolean;
};

/** Parse tasks from Firebase without all-or-nothing rejection. */
export function parseTasksFromCloud(data: unknown): ParsedCloudTasks {
  const list = coerceFirebaseList(data);
  if (list === null) {
    return { success: false, data: [], dropped: 0, invalidShape: data != null };
  }

  const parsed: z.infer<typeof TaskSchema>[] = [];
  let dropped = 0;

  for (const item of list) {
    const direct = TaskSchema.safeParse(item);
    if (direct.success) {
      parsed.push(direct.data);
      continue;
    }
    const repaired = TaskSchema.safeParse(softRepairTask(item));
    if (repaired.success) {
      parsed.push(repaired.data);
      continue;
    }
    dropped += 1;
  }

  return { success: true, data: parsed, dropped, invalidShape: false };
}

// Parse and validate data from Firebase
export const validateTasks = (data: unknown) => {
  const parsed = parseTasksFromCloud(data);
  if (parsed.invalidShape) {
    return {
      success: false as const,
      error: { errors: [{ message: 'Tasks payload must be an array or object map' }] },
    };
  }
  // Soft-parse: keep valid/repaired items so one bad record cannot wipe the list.
  return { success: true as const, data: parsed.data };
};

/**
 * Load projects one by one, filling in what's missing. The phone makes projects
 * without an icon, and one of those must never cost the rest.
 */
export function parseProjectsFromCloud(data: unknown): { projects: Record<string, unknown>[]; invalidShape: boolean } {
  const list = coerceFirebaseList(data);
  if (list === null) return { projects: [], invalidShape: data != null };
  const projects = list
    .filter((raw): raw is Record<string, unknown> => Boolean(raw && typeof raw === 'object'))
    .filter((project) => typeof project.name === 'string' && Boolean(project.name.trim()));
  return { projects, invalidShape: false };
}

/**
 * Load events one by one, filling in what's missing. One odd event must never cost
 * the rest: the website saves whatever it loaded back over the cloud copy.
 */
export function parseCalendarFromCloud(data: unknown): { events: CalendarEvent[]; dropped: number; invalidShape: boolean } {
  const list = coerceFirebaseList(data);
  if (list === null) return { events: [], dropped: 0, invalidShape: data != null };
  const events: CalendarEvent[] = [];
  for (const raw of list) {
    const event = raw && typeof raw === 'object' ? { ...(raw as Record<string, unknown>) } : {};
    if (typeof event.title !== 'string' || !event.title.trim()) event.title = 'Untitled event';
    if (typeof event.color !== 'string' || !event.color) event.color = '#0C758A';
    if (!CalendarEventSchema.shape.source.safeParse(event.source).success) event.source = 'LifeOS';
    for (const key of ['end', 'notes', 'location', 'url', 'weekdaysOnly', 'linkedTaskId'] as const) {
      if (!CalendarEventSchema.shape[key].safeParse(event[key]).success) delete event[key];
    }
    // Without an id or a start there is no event to show.
    const parsed = CalendarEventSchema.safeParse(event);
    if (parsed.success) events.push(parsed.data);
  }
  return { events, dropped: list.length - events.length, invalidShape: false };
}

export const validateSettings = (data: unknown) => {
  const parsed = SettingsSchema.safeParse(data);
  if (parsed.success) return parsed;
  // Soft-parse: a single bad known field must not drop onboardingCompletedAt
  // (or other mobile-only keys). The web client writes this object back.
  if (data && typeof data === 'object') {
    const loose = SettingsSchema.partial().passthrough().safeParse(data);
    if (loose.success) return { success: true as const, data: loose.data };
  }
  return parsed;
};

export const validateResources = (data: unknown) => {
  return z.array(ResourceSchema).safeParse(data);
};

// Type exports
export type Task = z.infer<typeof TaskSchema>;
export type Project = z.infer<typeof ProjectSchema>;
export type CalendarEvent = z.infer<typeof CalendarEventSchema>;
export type Settings = z.infer<typeof SettingsSchema>;
export type Resource = z.infer<typeof ResourceSchema>;
