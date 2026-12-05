import Link from "next/link";
import { ChevronLeft, ChevronRight, Sparkles } from "lucide-react";
import { Banner, PageHeader } from "@/components/ui/primitives";
import { pageContext } from "@/lib/page-context";
import { mailParticipants } from "@/lib/queries";
import { listItems } from "@/lib/items/repo";
import { calendarsToRead } from "@/lib/google/calendar";
import { listCalendarEvents } from "@/lib/events/sources";
import { readCalendarEvent, readItem } from "@/lib/events/agenda";
import { canonicalEmail, ownerTags } from "@/lib/events/classify";
import { DayAgenda, DayStrip, TimeGrid, type CalEntry, type CalTraining, type CalWeather } from "@/components/calendar/Week";
import { sessionMeta } from "@/components/training/Session";
import { getTraining } from "@/lib/training/store";
import { workoutStatus } from "@/lib/training/plan";
import { KIND } from "@/lib/training/types";
import { getForecast } from "@/lib/weather/forecast";
import { describeWeather, weatherIconName } from "@/lib/weather/codes";
import { addDaysISO, huDate, localToDate, mondayOf, todayISO, toLocal } from "@/lib/time";
import { KID_HEX, cx } from "@/lib/ui";

export const metadata = { title: "Naptár" };

const NEUTRAL = "#a8a29e";
const FAMILY_HUB = "#f08a4b";

export default async function CalendarPage({ searchParams }: { searchParams: Promise<{ w?: string; ki?: string }> }) {
  const sp = await searchParams;
  const ctx = await pageContext();
  const { kids, prefs, google } = ctx;
  const today = todayISO();
  const offset = Number(sp.w) || 0;
  const monday = addDaysISO(mondayOf(today), offset * 7);
  const days = Array.from({ length: 7 }, (_, i) => addDaysISO(monday, i));

  const [{ events, error: calError }, items, training, forecast] = await Promise.all([
    (google.hasCalendar ? calendarsToRead(prefs, ctx.family.parents.map((p) => p.email)) : Promise.resolve([] as string[])).then((ids) =>
      listCalendarEvents(ids, localToDate(monday), localToDate(addDaysISO(monday, 7))),
    ),
    listItems({ statuses: ["open", "waiting"], from: monday, to: addDaysISO(monday, 6), types: ["task", "event", "reminder", "assessment", "payment", "bill"] }),
    getTraining(),
    getForecast(),
  ]);

  const readCtx = { family: ctx.family, selfEmail: google.account };
  const mails = await mailParticipants(items.filter((i) => !i.kidIds.length && i.sourceEmailId).map((i) => i.sourceEmailId!));
  const itemReading = (i: (typeof items)[number]) => readItem(i, readCtx, i.sourceEmailId ? mails.get(i.sourceEmailId) : undefined);

  const colorOf = (kidId: string | undefined, owners: ReturnType<typeof ownerTags>, fh: boolean) => {
    const kid = kidId ? kids.find((k) => k.id === kidId) : undefined;
    if (kid) return { color: KID_HEX[kid.color], kid: kid.name };
    if (owners.length) return { color: owners[0].color, kid: undefined };
    return { color: fh ? FAMILY_HUB : NEUTRAL, kid: undefined };
  };
  const entries: CalEntry[] = [];
  const syncedIds = new Set<string>();
  for (const e of events) {
    const fh = Boolean(e.extendedProperties?.private?.familyHub);
    if (fh && e.extendedProperties?.private?.itemId) syncedIds.add(e.extendedProperties.private.itemId);
    const start = e.start.dateTime ? toLocal(new Date(e.start.dateTime)) : { date: e.start.date!, time: null };
    const end = e.end.dateTime ? toLocal(new Date(e.end.dateTime)).time : null;
    const itemId = e.extendedProperties?.private?.itemId;
    const item = itemId ? items.find((i) => i.id === itemId) : undefined;
    const r = item ? itemReading(item) : readCalendarEvent(e, readCtx);
    const owners = r.kidRelated ? [] : ownerTags(r.owners, ctx.family.parents);
    entries.push({
      key: `${e.calendarId}-${e.id ?? `${e.summary}-${start.date}-${start.time}`}`,
      date: start.date,
      time: start.time,
      end,
      title: e.summary ?? "(esemény)",
      ...colorOf((item?.kidIds ?? r.kidIds)[0], owners, fh),
      fh,
      unsynced: false,
      owners,
      category: r.kidRelated ? null : r.category,
    });
  }
  // items that are not (yet) on the calendar
  for (const i of items) {
    if (syncedIds.has(i.id) || !i.date || i.datePrecision !== "exact") continue;
    const r = itemReading(i);
    const owners = r.kidRelated ? [] : ownerTags(r.owners, ctx.family.parents);
    entries.push({
      key: `item-${i.id}`,
      date: i.date,
      time: i.time,
      end: i.endTime,
      title: i.title,
      ...colorOf((i.kidIds.length ? i.kidIds : r.kidIds)[0], owners, false),
      fh: false,
      unsynced: true,
      owners,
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
    if (ki === "gyerekek") return Boolean(e.kid) || (!e.owners.length && !e.category);
    if (ki === "kozos") return e.owners.length > 1;
    return e.owners.some((o) => slug(o.label) === ki);
  });
  // the marathon plan belongs to the signed-in parent: shown for everyone / that parent
  const self = google.account ? parentTags.find((p) => p.key === canonicalEmail(google.account!)) : undefined;
  const showTraining = !ki || (self && slug(self.label) === ki);
  const now = toLocal();
  const cal: CalTraining[] =
    training.plan && showTraining
      ? training.plan.workouts
          .filter((w) => w.date >= monday && w.date <= days[6])
          .map((w) => ({
            id: w.id,
            date: w.date,
            title: w.title,
            meta: sessionMeta(w),
            icon: KIND[w.kind].icon,
            tint: KIND[w.kind].tint,
            done: workoutStatus(training.plan!, w, training.activities, training.done, today).status === "done",
          }))
      : [];
  const weather: Record<string, CalWeather> = {};
  for (const d of forecast?.days ?? []) {
    const w = describeWeather(d.code);
    weather[d.date] = { icon: weatherIconName(w.kind), label: w.label, max: d.max, min: d.min, precipProb: d.precipProb };
  }
  const shared = visible.filter((e) => e.owners.length > 1).length;
  const kidCount = visible.filter((e) => e.kid).length;
  const summary = [`${visible.length} program`, kidCount ? `${kidCount} a gyerekeké` : "", shared ? `${shared} közös` : "", cal.length ? `${cal.length} edzés` : ""].filter(Boolean).join(" · ");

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
        subtitle={summary}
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

      <DayStrip days={days} today={today} entries={visible} weather={weather} />
      <TimeGrid days={days} today={today} now={now.time} entries={visible} training={cal} />
      <DayAgenda days={days} today={today} now={now.time} entries={visible} training={cal} weather={weather} />
      <p className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-stone-500">
        <span className="inline-flex items-center gap-1">
          <Sparkles className="h-3 w-3 text-accent" /> a Family Hub hozta létre (gyakorlás, bepakolás, fizetési idősáv)
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-3 w-5 rounded border border-dashed border-stone-400" /> még nincs a naptárban
        </span>
      </p>
    </div>
  );
}
