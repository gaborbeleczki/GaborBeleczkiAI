import ICAL from "ical.js";
import type { GEvent } from "../google/calendar";
import { localToDate } from "../time";

/**
 * Turns the iCalendar text of CalDAV objects into Google-shaped events for one time window,
 * expanding repeating events (with their moved or cancelled occurrences). Pure: no network.
 */

type Window = { from: Date; to: Date };
const MAX_OCCURRENCES = 1500;

const pad = (n: number) => String(n).padStart(2, "0");
const dateOf = (t: ICAL.Time) => `${t.year}-${pad(t.month)}-${pad(t.day)}`;

function isFloating(t: ICAL.Time): boolean {
  const tzid = t.zone?.tzid;
  return !tzid || tzid === "floating" || t.zone === ICAL.Timezone.localTimezone;
}

/** An instant for a date-time; times without a known zone are read as Budapest time. */
function instant(t: ICAL.Time): Date {
  if (!isFloating(t)) return t.toJSDate();
  return localToDate(dateOf(t), `${pad(t.hour)}:${pad(t.minute)}`);
}

function toGTime(t: ICAL.Time): { date?: string; dateTime?: string } {
  return t.isDate ? { date: dateOf(t) } : { dateTime: instant(t).toISOString() };
}

function mail(v: unknown): string | undefined {
  if (typeof v !== "string") return undefined;
  const m = v.replace(/^mailto:/i, "").trim();
  return m.includes("@") ? m.toLowerCase() : undefined;
}

function textProp(c: ICAL.Component, name: string): string | undefined {
  const v = c.getFirstPropertyValue(name);
  return typeof v === "string" && v.trim() ? v : undefined;
}

function baseFields(c: ICAL.Component): Omit<GEvent, "start" | "end"> {
  const attendees = c.getAllProperties("attendee").map((p) => ({
    email: mail(p.getFirstValue()),
    displayName: (p.getParameter("cn") as string | undefined) ?? undefined,
    responseStatus: ({ ACCEPTED: "accepted", DECLINED: "declined", TENTATIVE: "tentative" } as Record<string, string>)[String(p.getParameter("partstat") ?? "").toUpperCase()] ?? "needsAction",
  }));
  const org = c.getFirstProperty("organizer");
  return {
    summary: textProp(c, "summary") ?? "(esemény)",
    description: textProp(c, "description"),
    location: textProp(c, "location"),
    status: String(c.getFirstPropertyValue("status") ?? "").toUpperCase() === "CANCELLED" ? "cancelled" : "confirmed",
    transparency: String(c.getFirstPropertyValue("transp") ?? "").toUpperCase() === "TRANSPARENT" ? "transparent" : "opaque",
    organizer: org ? { email: mail(org.getFirstValue()), displayName: (org.getParameter("cn") as string | undefined) ?? undefined } : undefined,
    attendees: attendees.length ? attendees : undefined,
  };
}

function overlaps(start: ICAL.Time, end: ICAL.Time, w: Window): boolean {
  const s = start.isDate ? localToDate(dateOf(start)) : instant(start);
  const e = end.isDate ? localToDate(dateOf(end)) : instant(end);
  return s < w.to && (e > w.from || (e.getTime() === s.getTime() && s >= w.from));
}

/** Events of one iCalendar object (one VCALENDAR, possibly a repeating series) inside the window. */
export function expandIcs(ics: string, w: Window): GEvent[] {
  let root: ICAL.Component;
  try {
    root = new ICAL.Component(ICAL.parse(ics));
  } catch {
    return [];
  }
  for (const tz of root.getAllSubcomponents("vtimezone")) {
    try {
      const id = String(tz.getFirstPropertyValue("tzid") ?? "");
      if (id && !ICAL.TimezoneService.has(id)) ICAL.TimezoneService.register(tz);
    } catch {
      // a broken zone falls back to Budapest time
    }
  }

  const vevents = root.getAllSubcomponents("vevent");
  const byUid = new Map<string, { master?: ICAL.Component; exceptions: ICAL.Component[] }>();
  for (const v of vevents) {
    const uid = String(v.getFirstPropertyValue("uid") ?? Math.random());
    const g = byUid.get(uid) ?? { exceptions: [] };
    if (v.hasProperty("recurrence-id")) g.exceptions.push(v);
    else g.master = v;
    byUid.set(uid, g);
  }

  const out: GEvent[] = [];
  for (const [uid, g] of byUid) {
    if (!g.master) {
      // moved occurrences whose series lies outside what the server sent
      for (const x of g.exceptions) {
        const ev = new ICAL.Event(x);
        if (ev.startDate && overlaps(ev.startDate, ev.endDate ?? ev.startDate, w)) {
          out.push({ ...baseFields(x), id: `${uid}@${toGTime(ev.startDate).dateTime ?? toGTime(ev.startDate).date}`, start: toGTime(ev.startDate), end: toGTime(ev.endDate ?? ev.startDate) });
        }
      }
      continue;
    }
    const event = new ICAL.Event(g.master);
    for (const x of g.exceptions) {
      try {
        event.relateException(new ICAL.Event(x));
      } catch {
        // an exception that doesn't fit the series is ignored
      }
    }
    if (!event.startDate) continue;

    if (!event.isRecurring()) {
      const end = event.endDate ?? event.startDate;
      if (overlaps(event.startDate, end, w)) out.push({ ...baseFields(g.master), id: uid, start: toGTime(event.startDate), end: toGTime(end) });
      continue;
    }

    const it = event.iterator();
    for (let n = 0, next = it.next(); next && n < MAX_OCCURRENCES; n++, next = it.next()) {
      const d = event.getOccurrenceDetails(next);
      const startAt = d.startDate.isDate ? localToDate(dateOf(d.startDate)) : instant(d.startDate);
      if (startAt >= w.to) break;
      if (!overlaps(d.startDate, d.endDate, w)) continue;
      const comp = d.item.component;
      const start = toGTime(d.startDate);
      out.push({ ...baseFields(comp), id: `${uid}@${start.dateTime ?? start.date}`, start, end: toGTime(d.endDate) });
    }
  }
  return out.filter((e) => e.status !== "cancelled");
}
