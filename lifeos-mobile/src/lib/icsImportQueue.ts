import type { CalendarEvent } from "../types";

export type IcsImportBatch = {
  id: string;
  sourceLabel: string;
  events: CalendarEvent[];
  /** Event ids selected for approval (subset of events). */
  selectedIds: string[];
  createdAt: string;
  /** Read from a photo or PDF, so the names are a best guess. The review sheet asks about them. */
  askNames: boolean;
  /** Name each event came in with, by id. Used when a name is left blank. */
  foundNames: Record<string, string>;
};

type Listener = (batch: IcsImportBatch | null) => void;

let pending: IcsImportBatch | null = null;
const listeners = new Set<Listener>();

function emit() {
  for (const listener of listeners) listener(pending);
}

export function subscribeIcsImportQueue(listener: Listener) {
  listeners.add(listener);
  listener(pending);
  return () => {
    listeners.delete(listener);
  };
}

export function getPendingIcsImport() {
  return pending;
}

export function clearPendingIcsImport() {
  pending = null;
  emit();
}

export function stageIcsImport(
  events: CalendarEvent[],
  options?: { sourceLabel?: string; existingIds?: Set<string> | string[]; askNames?: boolean },
): IcsImportBatch | null {
  const cleaned = events.filter((event) => event?.id && event.title && event.start);
  if (!cleaned.length) return null;

  const existing = options?.existingIds
    ? options.existingIds instanceof Set
      ? options.existingIds
      : new Set(options.existingIds)
    : new Set<string>();

  // Prefer newly seen events; duplicates stay visible but unchecked.
  const selectedIds = cleaned.filter((event) => !existing.has(event.id)).map((event) => event.id);
  pending = {
    id: `ics-batch-${Date.now()}`,
    sourceLabel: options?.sourceLabel?.trim() || "ICS import",
    events: cleaned,
    // Adding a photo's events again would undo names you've changed, so those stay unchecked.
    selectedIds: selectedIds.length || options?.askNames ? selectedIds : cleaned.map((event) => event.id),
    createdAt: new Date().toISOString(),
    askNames: Boolean(options?.askNames),
    foundNames: Object.fromEntries(cleaned.map((event) => [event.id, event.title])),
  };
  emit();
  return pending;
}

export function setIcsImportSelection(selectedIds: string[]) {
  if (!pending) return;
  const allowed = new Set(pending.events.map((event) => event.id));
  pending = {
    ...pending,
    selectedIds: selectedIds.filter((id) => allowed.has(id)),
  };
  emit();
}

export function toggleIcsImportSelection(eventId: string) {
  if (!pending) return;
  const selected = new Set(pending.selectedIds);
  if (selected.has(eventId)) selected.delete(eventId);
  else selected.add(eventId);
  setIcsImportSelection(Array.from(selected));
}

/** Change one waiting event. Its id stays, so importing the same file again still spots it. */
export function editIcsImportEvent(eventId: string, changes: Partial<CalendarEvent>) {
  if (!pending) return;
  pending = {
    ...pending,
    events: pending.events.map((event) => (event.id === eventId ? { ...event, ...changes, id: eventId } : event)),
  };
  emit();
}

/** One name for every event. Blank brings back the names from the file. */
export function nameAllIcsImportEvents(name: string) {
  if (!pending) return;
  const { foundNames } = pending;
  pending = {
    ...pending,
    events: pending.events.map((event) => ({ ...event, title: name.trim() ? name : foundNames[event.id] })),
  };
  emit();
}

export function selectedIcsImportEvents(batch: IcsImportBatch | null = pending): CalendarEvent[] {
  if (!batch) return [];
  const selected = new Set(batch.selectedIds);
  return batch.events
    .filter((event) => selected.has(event.id))
    .map((event) => ({ ...event, title: event.title.trim() || batch.foundNames[event.id] }));
}
