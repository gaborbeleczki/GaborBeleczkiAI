import "server-only";
import type { Item } from "../db/schema";
import type { FamilyConfig } from "../family/types";
import type { GEvent } from "../google/calendar";
import { addDaysISO, toLocal } from "../time";
import { classifyEvent, ownerTags, type EventCategory, type EventReading, type OwnerTag } from "./classify";

/** One row of the "Felnőtt programok" list – serialisable, so it can go to a client component. */
export type AgendaEvent = {
  key: string;
  date: string;
  endDate: string | null;
  time: string | null;
  endTime: string | null;
  title: string;
  where: string | null;
  category: EventCategory;
  owners: OwnerTag[];
  kidRelated: boolean;
  source: "calendar" | "item";
  href: string | null;
};

type Ctx = { family: FamilyConfig; selfEmail: string | null };

const isHoliday = (calendarId?: string) => Boolean(calendarId && calendarId.includes("#holiday@"));

/** Start/end of a Google event in Budapest local date/time (all-day ends are exclusive in Google). */
export function eventWhen(e: GEvent): { date: string; time: string | null; endDate: string | null; endTime: string | null } {
  if (e.start.dateTime) {
    const s = toLocal(new Date(e.start.dateTime));
    const en = e.end.dateTime ? toLocal(new Date(e.end.dateTime)) : null;
    return { date: s.date, time: s.time, endDate: en && en.date !== s.date ? en.date : null, endTime: en?.time ?? null };
  }
  const date = e.start.date!;
  const last = e.end.date ? addDaysISO(e.end.date, -1) : date;
  return { date, time: null, endDate: last > date ? last : null, endTime: null };
}

export function readCalendarEvent(e: GEvent, ctx: Ctx): EventReading {
  return classifyEvent(
    {
      title: e.summary ?? "",
      text: [e.description, e.location].filter(Boolean).join("\n"),
      calendarId: e.calendarId,
      calendarOwner: e.calendarOwner,
      organizer: e.organizer?.email,
      creator: e.creator?.email,
      attendees: (e.attendees ?? []).filter((a) => a.responseStatus !== "declined").map((a) => a.email ?? "").filter(Boolean),
      holiday: isHoliday(e.calendarId),
    },
    { parents: ctx.family.parents, kids: ctx.family.kids, selfEmail: ctx.selfEmail },
  );
}

export function readItem(i: Item, ctx: Ctx, mail?: { from: string | null; to: string[] }): EventReading {
  return classifyEvent(
    {
      title: i.title,
      text: [i.details, i.sourceQuote, i.category].filter(Boolean).join("\n"),
      participants: mail ? [mail.from ?? "", ...mail.to].filter(Boolean) : [],
      kidIds: i.kidIds,
    },
    { parents: ctx.family.parents, kids: ctx.family.kids, selfEmail: ctx.selfEmail },
  );
}

export function calendarAgendaEvent(e: GEvent, r: EventReading, ctx: Ctx): AgendaEvent {
  const w = eventWhen(e);
  return {
    key: `ev-${e.calendarId ?? ""}-${e.id ?? e.summary}-${w.date}`,
    ...w,
    title: e.summary ?? "(esemény)",
    where: e.location ?? null,
    category: r.category,
    owners: ownerTags(r.owners, ctx.family.parents),
    kidRelated: r.kidRelated,
    source: "calendar",
    href: e.htmlLink ?? null,
  };
}

export function itemAgendaEvent(i: Item, r: EventReading, ctx: Ctx): AgendaEvent {
  return {
    key: `item-${i.id}`,
    date: i.date!,
    endDate: i.endDate && i.endDate !== i.date ? i.endDate : null,
    time: i.time,
    endTime: i.endTime,
    title: i.title,
    where: null,
    category: r.category,
    owners: ownerTags(r.owners, ctx.family.parents),
    kidRelated: r.kidRelated,
    source: "item",
    href: `/teendok?item=${i.id}`,
  };
}

/**
 * Events in [from, from+days) that are NOT about the kids: the parents' own calendar entries (from every
 * calendar we read, except the ones Family Hub wrote) plus dated "event" items without kids.
 */
export function adultAgenda(opts: {
  events: GEvent[];
  items: Item[];
  mails: Map<string, { from: string | null; to: string[] }>;
  from: string;
  days: number;
  ctx: Ctx;
}): AgendaEvent[] {
  const until = addDaysISO(opts.from, opts.days - 1);
  const overlaps = (date: string, end: string | null) => date <= until && (end ?? date) >= opts.from;
  const out: AgendaEvent[] = [];
  for (const e of opts.events) {
    if (e.extendedProperties?.private?.familyHub) continue; // ours – the item itself is listed below
    const a = calendarAgendaEvent(e, readCalendarEvent(e, opts.ctx), opts.ctx);
    if (!a.kidRelated && overlaps(a.date, a.endDate)) out.push(a);
  }
  for (const i of opts.items) {
    if (i.type !== "event" || i.kidIds.length || i.area === "school" || !i.date || i.datePrecision !== "exact") continue;
    if (i.status !== "open" && i.status !== "waiting") continue;
    const a = itemAgendaEvent(i, readItem(i, opts.ctx, i.sourceEmailId ? opts.mails.get(i.sourceEmailId) : undefined), opts.ctx);
    if (!a.kidRelated && overlaps(a.date, a.endDate)) out.push(a);
  }
  // multi-day entries that started earlier are shown on the first day of the window
  return out
    .map((a) => (a.date < opts.from ? { ...a, date: opts.from } : a))
    .sort((a, b) => a.date.localeCompare(b.date) || (a.time ?? "").localeCompare(b.time ?? "") || a.title.localeCompare(b.title, "hu"));
}
