import "server-only";
import { gfetch } from "./oauth";
import { TZ } from "../time";
import { ALL_CALENDARS, type Preferences } from "../family/types";

const BASE = "https://www.googleapis.com/calendar/v3";

export type CalendarListEntry = { id: string; summary: string; primary?: boolean; backgroundColor?: string; accessRole?: string; hidden?: boolean };

export type GEventTime = { date?: string; dateTime?: string; timeZone?: string };
export type GEvent = {
  id?: string;
  summary?: string;
  description?: string;
  location?: string;
  start: GEventTime;
  end: GEventTime;
  colorId?: string;
  htmlLink?: string;
  status?: string;
  transparency?: "opaque" | "transparent";
  reminders?: { useDefault: boolean; overrides?: { method: "popup" | "email"; minutes: number }[] };
  extendedProperties?: { private?: Record<string, string> };
  source?: { title: string; url: string };
  organizer?: { email?: string; displayName?: string; self?: boolean };
  creator?: { email?: string; displayName?: string; self?: boolean };
  attendees?: { email?: string; displayName?: string; self?: boolean; responseStatus?: string }[];
  /** Not from Google: the calendar this event was read from (set by listEventsMany). */
  calendarId?: string;
  /** Not from Google: the parent whose calendar this is (iCloud calendars). */
  calendarOwner?: string;
};

export async function listCalendars(): Promise<CalendarListEntry[]> {
  const res = await gfetch<{ items?: CalendarListEntry[] }>(`${BASE}/users/me/calendarList?minAccessRole=reader`);
  return res.items ?? [];
}

// The calendar list and "can I read X's calendar?" change rarely – remember them for a few minutes
// per server instance instead of asking Google on every page view.
const LIST_TTL = 10 * 60_000;
const PROBE_TTL = 30 * 60_000;
let listMemo: { at: number; list: CalendarListEntry[] } | null = null;
const probeMemo = new Map<string, { at: number; ok: boolean; summary: string | null }>();

export async function cachedCalendarList(): Promise<CalendarListEntry[]> {
  if (listMemo && Date.now() - listMemo.at < LIST_TTL) return listMemo.list;
  const list = await listCalendars();
  listMemo = { at: Date.now(), list };
  return list;
}

/** Whether a calendar that is not in the user's list (e.g. a spouse's shared calendar) is readable. */
export async function probeCalendar(id: string): Promise<{ ok: boolean; summary: string | null }> {
  const hit = probeMemo.get(id);
  if (hit && Date.now() - hit.at < PROBE_TTL) return hit;
  let res: { ok: boolean; summary: string | null };
  try {
    const cal = await gfetch<{ summary?: string }>(`${BASE}/calendars/${encodeURIComponent(id)}`);
    res = { ok: true, summary: cal?.summary ?? null };
  } catch {
    res = { ok: false, summary: null };
  }
  probeMemo.set(id, { at: Date.now(), ...res });
  return res;
}

/**
 * Which calendars to read for the agenda. With "*" (the default) that is every calendar on the account
 * plus the other parents' calendars once they are shared – nothing to configure.
 */
export async function calendarsToRead(prefs: Preferences, parentEmails: string[] = []): Promise<string[]> {
  const ids = new Set<string>([prefs.calendarId]);
  if (!prefs.readCalendarIds.includes(ALL_CALENDARS)) {
    for (const id of prefs.readCalendarIds) ids.add(id);
    return Array.from(ids);
  }
  const known = new Set<string>();
  try {
    for (const c of await cachedCalendarList()) {
      known.add(c.id.toLowerCase());
      if (!c.hidden) ids.add(c.primary ? "primary" : c.id);
    }
  } catch {
    ids.add("primary");
  }
  for (const id of ids) known.add(id.toLowerCase());
  const probes = await Promise.all(parentEmails.filter((e) => e && !known.has(e.toLowerCase())).map(async (e) => ((await probeCalendar(e)).ok ? e : null)));
  for (const e of probes) if (e) ids.add(e);
  return Array.from(ids);
}

export async function listEvents(calendarId: string, timeMin: Date, timeMax: Date): Promise<GEvent[]> {
  const p = new URLSearchParams({
    timeMin: timeMin.toISOString(),
    timeMax: timeMax.toISOString(),
    singleEvents: "true",
    orderBy: "startTime",
    maxResults: "250",
    timeZone: TZ,
  });
  const res = await gfetch<{ items?: GEvent[] }>(`${BASE}/calendars/${encodeURIComponent(calendarId)}/events?${p}`);
  return (res.items ?? []).filter((e) => e.status !== "cancelled");
}

/** Events of several calendars at once (deduplicated); one failing calendar doesn't hide the others. */
export async function listEventsMany(calendarIds: string[], timeMin: Date, timeMax: Date): Promise<{ events: GEvent[]; error: string | null }> {
  let error: string | null = null;
  const res = await Promise.all(
    Array.from(new Set(calendarIds)).map((id) =>
      listEvents(id, timeMin, timeMax).then(
        (evs) => evs.map((ev) => ({ ...ev, calendarId: id })),
        (e: Error) => {
          error ??= e.message;
          return [] as GEvent[];
        },
      ),
    ),
  );
  const seen = new Set<string>();
  const events = res.flat().filter((e) => {
    const k = e.id ?? `${e.summary}|${e.start.dateTime ?? e.start.date}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  return { events, error };
}

export async function insertEvent(calendarId: string, ev: GEvent): Promise<GEvent> {
  return gfetch<GEvent>(`${BASE}/calendars/${encodeURIComponent(calendarId)}/events`, {
    method: "POST",
    body: JSON.stringify(ev),
  });
}

export async function patchEvent(calendarId: string, eventId: string, ev: Partial<GEvent>): Promise<GEvent> {
  return gfetch<GEvent>(`${BASE}/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`, {
    method: "PATCH",
    body: JSON.stringify(ev),
  });
}

/** Moves an event to another calendar, keeping its id. False when it is no longer in the source calendar. */
export async function moveEvent(from: string, eventId: string, to: string): Promise<boolean> {
  try {
    await gfetch<GEvent>(`${BASE}/calendars/${encodeURIComponent(from)}/events/${encodeURIComponent(eventId)}/move?${new URLSearchParams({ destination: to })}`, {
      method: "POST",
    });
    return true;
  } catch (e) {
    const status = (e as { status?: number }).status;
    if (status === 404 || status === 410) return false;
    throw e;
  }
}

export async function deleteEvent(calendarId: string, eventId: string): Promise<void> {
  try {
    await gfetch<void>(`${BASE}/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`, {
      method: "DELETE",
    });
  } catch (e) {
    const status = (e as { status?: number }).status;
    if (status !== 404 && status !== 410) throw e;
  }
}
