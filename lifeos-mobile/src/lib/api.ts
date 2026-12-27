// Thin client for the deployed LifeOS Next.js backend.
// Prefer EXPO_PUBLIC_LIFEOS_URL; otherwise production / localhost fallbacks in lifeosUrl.ts.

import { resolveLifeosApiBase } from "./lifeosUrl";

export const API_BASE = resolveLifeosApiBase();

async function postJson<T>(path: string, body: unknown): Promise<T> {
  if (!API_BASE) {
    throw new Error("Set EXPO_PUBLIC_LIFEOS_URL to your LifeOS web app URL.");
  }
  const response = await fetch(`${API_BASE}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error((data && data.error) || "The request failed. Try again in a moment.");
  }
  return data as T;
}

// Generic iCal URL import — fetch + parse a public calendar subscription link.
// Mirrors POST /api/ical { url } -> { ics }. The ICS text parsing itself is
// done client-side (parseIcsEvents below), matching web's app/page.tsx logic.
export async function fetchIcsFromUrl(url: string): Promise<string> {
  const data = await postJson<{ ics: string }>("/api/ical", { url });
  return data.ics;
}

// --- ICS parsing, ported verbatim from app/page.tsx so mobile produces
// identical CalendarEvent objects from the same feed. ---
import type { CalendarEvent } from "../types";
import { eventPlaceLabel, extractMeetingUrl, locationLooksLikeMeetingUrl } from "./meetingLinks";

const unfoldIcs = (text: string) => text.replace(/\r?\n[ \t]/g, "");
const cleanIcsText = (value = "") => value.replace(/\\n/g, "\n").replace(/\\,/g, ",").replace(/\\;/g, ";").trim();
const getIcsValue = (block: string, field: string) => {
  const match = block.match(new RegExp(`^${field}(?:;[^:]*)?:(.*)$`, "m"));
  return match ? cleanIcsText(match[1]) : "";
};
const parseIcsDate = (value: string) => {
  if (!value) return "";
  const raw = value.trim();
  if (/^\d{8}$/.test(raw)) return `${raw.slice(0, 4)}-${raw.slice(4, 6)}-${raw.slice(6, 8)}T09:00`;
  const match = raw.match(/^(\d{4})(\d{2})(\d{2})T?(\d{2})?(\d{2})?/);
  if (!match) return "";
  const [, year, month, day, hour = "09", minute = "00"] = match;
  const suffix = raw.endsWith("Z") ? "Z" : "";
  const parsed = new Date(`${year}-${month}-${day}T${hour}:${minute}:00${suffix}`);
  if (Number.isNaN(parsed.getTime())) return `${year}-${month}-${day}T${hour}:${minute}`;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${parsed.getFullYear()}-${pad(parsed.getMonth() + 1)}-${pad(parsed.getDate())}T${pad(parsed.getHours())}:${pad(parsed.getMinutes())}`;
};

/** Stable id for a subscription URL — mirrors web `hashIcalUrl` in app/page.tsx. */
export function hashIcalUrl(url: string) {
  let hash = 2166136261;
  for (let i = 0; i < url.length; i += 1) {
    hash ^= url.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `f${(hash >>> 0).toString(36)}`;
}

const icalEventPrefix = (subscriptionId?: string) =>
  subscriptionId ? `ical-${subscriptionId}-` : "ical-";

export function parseIcsEvents(
  ics: string,
  options?: { subscriptionId?: string; color?: string },
): CalendarEvent[] {
  const text = unfoldIcs(ics);
  const blocks = text.match(/BEGIN:VEVENT[\s\S]*?END:VEVENT/g) ?? [];
  const prefix = icalEventPrefix(options?.subscriptionId);
  const color = options?.color || "#47a47b";
  return blocks
    .map((block, index) => {
      const start = parseIcsDate(getIcsValue(block, "DTSTART"));
      if (!start) return null;
      const uidValue = getIcsValue(block, "UID") || `${getIcsValue(block, "SUMMARY")}-${start}-${index}`;
      const locationRaw = getIcsValue(block, "LOCATION");
      const description = getIcsValue(block, "DESCRIPTION");
      const urlRaw = getIcsValue(block, "URL");
      const meetingUrl =
        extractMeetingUrl(urlRaw) ||
        extractMeetingUrl(locationRaw) ||
        extractMeetingUrl(description) ||
        undefined;
      const place =
        eventPlaceLabel(locationRaw) ||
        (locationRaw && !locationLooksLikeMeetingUrl(locationRaw) ? locationRaw : undefined);
      return {
        id: `${prefix}${uidValue}`,
        title: getIcsValue(block, "SUMMARY") || "Untitled calendar event",
        start,
        end: parseIcsDate(getIcsValue(block, "DTEND")) || undefined,
        source: "iCal" as const,
        color,
        location: place || undefined,
        url: meetingUrl || (urlRaw.startsWith("http") ? urlRaw : undefined),
        notes: description || undefined,
      };
    })
    .filter(Boolean) as CalendarEvent[];
}

export function replaceIcalSubscriptionEvents(
  calendar: CalendarEvent[],
  subscriptionId: string,
  events: CalendarEvent[],
): CalendarEvent[] {
  const prefix = icalEventPrefix(subscriptionId);
  return [...calendar.filter((event) => !event.id.startsWith(prefix)), ...events];
}

export function removeIcalSubscriptionEvents(
  calendar: CalendarEvent[],
  subscriptionId: string,
): CalendarEvent[] {
  const prefix = icalEventPrefix(subscriptionId);
  return calendar.filter((event) => !event.id.startsWith(prefix));
}

/** Update baked-in event colors for an existing feed without re-fetching ICS. */
export function recolorIcalSubscriptionEvents(
  calendar: CalendarEvent[],
  subscriptionId: string,
  color: string,
): CalendarEvent[] {
  const prefix = icalEventPrefix(subscriptionId);
  return calendar.map((event) =>
    event.id.startsWith(prefix) ? { ...event, color } : event,
  );
}

export function mergeCalendarEvents(existing: CalendarEvent[], incoming: CalendarEvent[]): CalendarEvent[] {
  const byId = new Map<string, CalendarEvent>();
  for (const event of existing) byId.set(event.id, event);
  for (const event of incoming) byId.set(event.id, event);
  return Array.from(byId.values());
}
