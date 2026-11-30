import Link from "next/link";
import { CalendarDays, ChevronLeft, ChevronRight, Sparkles } from "lucide-react";
import { Banner, PageHeader } from "@/components/ui/primitives";
import { pageContext } from "@/lib/page-context";
import { mailParticipants } from "@/lib/queries";
import { listItems } from "@/lib/items/repo";
import { calendarsToRead, listEventsMany, type GEvent } from "@/lib/google/calendar";
import { readCalendarEvent, readItem } from "@/lib/events/agenda";
import { canonicalEmail, EVENT_CATEGORY, ownerTags, type EventCategory, type OwnerTag } from "@/lib/events/classify";
import { Icon } from "@/components/icons/pastel";
import { OwnerAvatars } from "@/components/home/AdultAgenda";
import { addDaysISO, huDate, huWeekday, localToDate, mondayOf, todayISO, toLocal } from "@/lib/time";
import { KID_STYLES, cx } from "@/lib/ui";

export const metadata = { title: "Naptár" };

type Entry = {
  key: string;
  date: string;
  time: string | null;
  end: string | null;
  title: string;
  tone: string;
  fh: boolean;
  role?: string;
  kids: boolean;
  owners: OwnerTag[];
  category: EventCategory | null;
};

export default async function CalendarPage({ searchParams }: { searchParams: Promise<{ w?: string; ki?: string }> }) {
  const sp = await searchParams;
  const ctx = await pageContext();
  const { kids, prefs, google } = ctx;
  const today = todayISO();
  const offset = Number(sp.w) || 0;
  const monday = addDaysISO(mondayOf(today), offset * 7);
  const days = Array.from({ length: 7 }, (_, i) => addDaysISO(monday, i));

  const [{ events, error: calError }, items] = await Promise.all([
    google.hasCalendar
      ? calendarsToRead(prefs, ctx.family.parents.map((p) => p.email)).then((ids) => listEventsMany(ids, localToDate(monday), localToDate(addDaysISO(monday, 7))))
      : { events: [] as GEvent[], error: null },
    listItems({ statuses: ["open", "waiting"], from: monday, to: addDaysISO(monday, 6), types: ["task", "event", "reminder", "assessment", "payment", "bill"] }),
  ]);

  const readCtx = { family: ctx.family, selfEmail: google.account };
  const mails = await mailParticipants(items.filter((i) => !i.kidIds.length && i.sourceEmailId).map((i) => i.sourceEmailId!));
  const itemReading = (i: (typeof items)[number]) => readItem(i, readCtx, i.sourceEmailId ? mails.get(i.sourceEmailId) : undefined);

  const entries: Entry[] = [];
  const syncedIds = new Set<string>();
  for (const e of events) {
    const fh = Boolean(e.extendedProperties?.private?.familyHub);
    if (fh && e.extendedProperties?.private?.itemId) syncedIds.add(e.extendedProperties.private.itemId);
    const start = e.start.dateTime ? toLocal(new Date(e.start.dateTime)) : { date: e.start.date!, time: null };
    const end = e.end.dateTime ? toLocal(new Date(e.end.dateTime)).time : null;
    const itemId = e.extendedProperties?.private?.itemId;
    const item = itemId ? items.find((i) => i.id === itemId) : undefined;
    const kid = item ? kids.find((k) => k.id === item.kidIds[0]) : undefined;
    const r = item ? itemReading(item) : readCalendarEvent(e, readCtx);
    entries.push({
      key: `${e.calendarId}-${e.id ?? `${e.summary}-${start.date}-${start.time}`}`,
      date: start.date,
      time: start.time,
      end,
      title: e.summary ?? "(esemény)",
      tone: fh ? (kid ? cx(KID_STYLES[kid.color].soft, KID_STYLES[kid.color].ring, "ring-1 ring-inset") : "bg-accent-soft/60") : "bg-white/60 ring-1 ring-white ring-inset",
      fh,
      role: e.extendedProperties?.private?.role,
      kids: r.kidRelated,
      owners: r.kidRelated ? [] : ownerTags(r.owners, ctx.family.parents),
      category: r.kidRelated ? null : r.category,
    });
  }
  // items that are not (yet) on the calendar
  for (const i of items) {
    if (syncedIds.has(i.id) || !i.date || i.datePrecision !== "exact") continue;
    const kid = kids.find((k) => k.id === i.kidIds[0]);
    const r = itemReading(i);
    entries.push({
      key: `item-${i.id}`,
      date: i.date,
      time: i.time,
      end: i.endTime,
      title: kid ? `${kid.name}: ${i.title}` : i.title,
      tone: "border border-dashed border-line bg-surface",
      fh: false,
      role: "unsynced",
      kids: r.kidRelated,
      owners: r.kidRelated ? [] : ownerTags(r.owners, ctx.family.parents),
      category: r.kidRelated ? null : r.category,
    });
  }

  // who filter: everyone · the kids · one parent · shared
  const parentTags = ownerTags(
    ctx.family.parents.map((p) => canonicalEmail(p.email)),
    ctx.family.parents,
  );
  const slug = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const filters = [
    { key: "", label: "Mindenki" },
    { key: "gyerekek", label: "Gyerekek" },
    ...parentTags.map((p) => ({ key: slug(p.label), label: p.label, color: p.color })),
    ...(parentTags.length > 1 ? [{ key: "kozos", label: "Közös" }] : []),
  ];
  const ki = filters.some((f) => f.key === sp.ki) ? (sp.ki ?? "") : "";
  const visible = entries.filter((e) => {
    if (!ki) return true;
    if (ki === "gyerekek") return e.kids;
    if (ki === "kozos") return e.owners.length > 1;
    return e.owners.some((o) => slug(o.label) === ki);
  });
  const qs = (patch: Record<string, string | number | undefined>) => {
    const p = new URLSearchParams();
    const merged = { w: offset || undefined, ki: ki || undefined, ...patch };
    for (const [k, v] of Object.entries(merged)) if (v !== undefined && v !== "" && v !== 0) p.set(k, String(v));
    const str = p.toString();
    return str ? `/naptar?${str}` : "/naptar";
  };

  return (
    <div className="rise">
      <PageHeader
        eyebrow="Naptár"
        title={`${huDate(monday, { long: true })} – ${huDate(addDaysISO(monday, 6), { long: true })}`}
        subtitle="A Google Naptár eseményei és a Family Hub által időblokkolt teendők egy nézetben."
        actions={
          <div className="flex items-center gap-1">
            <Link href={qs({ w: offset - 1 })} className="rounded-full p-2 ring-1 ring-line ring-inset hover:bg-surface" aria-label="Előző hét">
              <ChevronLeft className="h-5 w-5" />
            </Link>
            <Link href={qs({ w: undefined })} className="rounded-full px-3 py-2 text-sm ring-1 ring-line ring-inset hover:bg-surface">
              Ma
            </Link>
            <Link href={qs({ w: offset + 1 })} className="rounded-full p-2 ring-1 ring-line ring-inset hover:bg-surface" aria-label="Következő hét">
              <ChevronRight className="h-5 w-5" />
            </Link>
          </div>
        }
      />
      {!google.hasCalendar && (
        <Banner tone="warn">
          A Google Naptár nincs összekapcsolva – csak a Family Hub tételei látszanak. <Link href="/beallitasok" className="font-semibold underline">Összekapcsolás</Link>
        </Banner>
      )}
      {calError && <Banner tone="warn">A Google Naptár egy része most nem tölthető be – a lenti lista hiányos lehet. Próbáld újra később, vagy kapcsold újra a Google-t a Beállításokban.</Banner>}

      <div className="mb-4 flex flex-wrap gap-1.5" aria-label="Kié">
        {filters.map((f) => (
          <Link
            key={f.key || "all"}
            href={qs({ ki: f.key || undefined })}
            className={cx(
              "inline-flex min-h-9 items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition active:scale-95",
              ki === f.key ? "bg-stone-900 text-white shadow" : "glass-strong text-stone-600 hover:bg-white",
            )}
          >
            {"color" in f && f.color && <span className="h-2.5 w-2.5 rounded-full" style={{ background: f.color }} />}
            {f.label}
          </Link>
        ))}
      </div>

      <div className="grid gap-3 md:grid-cols-7">
        {days.map((d) => {
          const list = visible.filter((e) => e.date === d).sort((a, b) => (a.time ?? "").localeCompare(b.time ?? ""));
          return (
            <div key={d} className={cx("card flex min-h-40 flex-col p-3", d === today && "ring-2 ring-accent/50")}>
              <div className="mb-2 flex items-baseline justify-between">
                <span className={cx("text-xs font-semibold uppercase tracking-wider", d === today ? "text-accent" : "text-muted")}>{huWeekday(d, true)}</span>
                <span className="font-display text-xl font-semibold">{Number(d.slice(8))}</span>
              </div>
              <ul className="space-y-1.5">
                {list.map((e) => (
                  <li key={e.key} className={cx("flex items-start gap-1.5 rounded-lg px-2 py-1.5 text-[12px] leading-snug", e.tone)}>
                    {e.category && <Icon name={EVENT_CATEGORY[e.category].icon} className="mt-0.5 h-5 w-5 shrink-0" title={EVENT_CATEGORY[e.category].label} />}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-1 font-mono text-[10px] text-muted">
                        {e.time ? `${e.time}${e.end ? `–${e.end}` : ""}` : "egész nap"}
                        {e.fh && <Sparkles className="h-3 w-3 text-accent" aria-label="Family Hub" />}
                        {e.role === "unsynced" && <span className="font-sans">nincs naptárban</span>}
                      </div>
                      <div className="text-ink">{e.title}</div>
                    </div>
                    <OwnerAvatars owners={e.owners} size="sm" />
                  </li>
                ))}
                {!list.length && <li className="pt-4 text-center text-xs text-muted/60">—</li>}
              </ul>
            </div>
          );
        })}
      </div>
      <p className="mt-4 flex items-center gap-2 text-xs text-muted">
        <CalendarDays className="h-3.5 w-3.5" /> <Sparkles className="h-3 w-3 text-accent" /> = a Family Hub hozta létre (pl. gyakorlás témazáró előtt, bepakolás előző este, fizetési idősáv).
      </p>
    </div>
  );
}
