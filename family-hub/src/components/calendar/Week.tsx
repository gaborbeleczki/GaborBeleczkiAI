import Link from "next/link";
import { Sparkles } from "lucide-react";
import { Icon, type IconName } from "@/components/icons/pastel";
import { OwnerAvatars } from "@/components/home/AdultAgenda";
import { EVENT_CATEGORY, type EventCategory, type OwnerTag } from "@/lib/events/classify";
import { huDate, huWeekday } from "@/lib/time";
import { cx } from "@/lib/ui";

export type CalEntry = {
  key: string;
  date: string;
  time: string | null;
  end: string | null;
  title: string;
  /** the bar / block colour: the kid's, the owner's, or neutral */
  color: string;
  /** "Anna" for a kid's event */
  kid?: string;
  /** created by Family Hub (practice slot, packing reminder …) */
  fh: boolean;
  /** a Family Hub item that isn't on the calendar */
  unsynced: boolean;
  owners: OwnerTag[];
  category: EventCategory | null;
};

export type CalTraining = { id: string; date: string; title: string; meta: string; icon: IconName; tint: string; done: boolean };
export type CalWeather = { icon: IconName; label: string; max: number; min: number; precipProb: number };

const HOUR = 46; // px per hour in the time grid
const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const deg = (n: number) => `${Math.round(n) === 0 ? 0 : Math.round(n)}°`;

function span(e: CalEntry): [number, number] {
  const s = toMin(e.time!);
  let end = e.end ? toMin(e.end) : s + 60;
  if (end <= s) end = Math.min(24 * 60, s + 60);
  return [s, Math.max(end, s + 25)];
}

/** Side-by-side lanes for overlapping events: each event gets a lane and its cluster's lane count. */
function lanes(list: CalEntry[]): Map<string, { lane: number; of: number }> {
  const out = new Map<string, { lane: number; of: number }>();
  const sorted = [...list].sort((a, b) => span(a)[0] - span(b)[0] || span(b)[1] - span(a)[1]);
  let cluster: { e: CalEntry; lane: number }[] = [];
  let ends: number[] = [];
  let clusterEnd = -1;
  const flush = () => {
    const of = Math.max(1, ends.length);
    for (const c of cluster) out.set(c.e.key, { lane: c.lane, of });
    cluster = [];
    ends = [];
  };
  for (const e of sorted) {
    const [s, en] = span(e);
    if (s >= clusterEnd) {
      flush();
      clusterEnd = en;
    }
    let lane = ends.findIndex((x) => x <= s);
    if (lane === -1) {
      lane = ends.length;
      ends.push(en);
    } else ends[lane] = en;
    cluster.push({ e, lane });
    clusterEnd = Math.max(clusterEnd, en);
  }
  flush();
  return out;
}

const timeLabel = (e: CalEntry) => (e.time ? `${e.time}${e.end ? `–${e.end}` : ""}` : "egész nap");

function Dots({ list }: { list: CalEntry[] }) {
  const shown = list.slice(0, 4);
  return (
    <span className="flex h-2 items-center justify-center gap-0.5">
      {shown.map((e) => (
        <span key={e.key} className="h-1.5 w-1.5 rounded-full" style={{ background: e.color }} />
      ))}
      {list.length > 4 && <span className="text-[9px] font-bold leading-none text-stone-400">+{list.length - 4}</span>}
    </span>
  );
}

/** Mon–Sun as tappable day cards: date, weather, one dot per event. On phones it jumps to the day. */
export function DayStrip({ days, today, entries, weather }: { days: string[]; today: string; entries: CalEntry[]; weather: Record<string, CalWeather> }) {
  return (
    <div className="grid grid-cols-7 gap-1 lg:grid-cols-[3.25rem_repeat(7,minmax(0,1fr))] lg:gap-2">
      <span className="hidden lg:block" />
      {days.map((d) => {
        const list = entries.filter((e) => e.date === d);
        const w = weather[d];
        const isToday = d === today;
        return (
          <a
            key={d}
            href={`#nap-${d}`}
            className={cx(
              "flex min-w-0 flex-col items-center gap-0.5 rounded-2xl px-0.5 py-2 text-center transition active:scale-95 lg:pointer-events-none lg:flex-row lg:justify-between lg:px-3 lg:py-2.5 lg:text-left",
              isToday ? "bg-stone-900 text-white shadow-lg" : "glass-strong text-stone-700 hover:bg-white",
            )}
            aria-label={`${huWeekday(d)}, ${huDate(d)}: ${list.length} program${w ? `, ${w.label}, ${deg(w.max)}` : ""}`}
          >
            <span className="lg:min-w-0">
              <span className={cx("block text-[10px] font-bold uppercase tracking-[0.08em] sm:text-[11px]", isToday ? "text-white/70" : "text-stone-500")}>{huWeekday(d, true)}</span>
              <span className="block font-display text-xl font-semibold leading-tight tabular-nums sm:text-2xl">{Number(d.slice(8))}</span>
            </span>
            {w ? (
              <span className="flex flex-col items-center lg:flex-row lg:gap-1.5">
                <Icon name={w.icon} className="h-6 w-6 sm:h-7 sm:w-7" title={w.label} />
                <span className="text-[10px] font-semibold tabular-nums sm:text-xs">
                  {deg(w.max)}
                  <span className={cx("hidden font-normal sm:inline", isToday ? "text-white/60" : "text-stone-400")}> / {deg(w.min)}</span>
                </span>
              </span>
            ) : (
              <span className="h-6 sm:h-7 lg:hidden" />
            )}
            <span className="lg:hidden">
              <Dots list={list} />
            </span>
          </a>
        );
      })}
    </div>
  );
}

/** Desktop: a real week — all-day band, then hours with events placed by time, overlaps side by side. */
export function TimeGrid({ days, today, now, entries, training }: { days: string[]; today: string; now: string; entries: CalEntry[]; training: CalTraining[] }) {
  const timed = entries.filter((e) => e.time);
  const first = timed.length ? Math.min(...timed.map((e) => span(e)[0])) : 8 * 60;
  const last = timed.length ? Math.max(...timed.map((e) => span(e)[1])) : 20 * 60;
  const from = Math.max(0, Math.min(7, Math.floor(first / 60)));
  const to = Math.min(24, Math.max(21, Math.ceil(last / 60)));
  const hours = Array.from({ length: to - from }, (_, i) => from + i);
  const height = (to - from) * HOUR;
  const nowMin = toMin(now);
  const allDay = (d: string) => entries.filter((e) => e.date === d && !e.time);
  const hasBand = days.some((d) => allDay(d).length || training.some((t) => t.date === d));

  return (
    <div className="glass mt-3 hidden overflow-hidden rounded-[28px] p-2 lg:block">
      {hasBand && (
        <div className="grid grid-cols-[3.25rem_repeat(7,minmax(0,1fr))] gap-2 border-b border-white/70 pb-2">
          <span className="self-center text-right text-[10px] font-semibold uppercase text-stone-400">egész nap</span>
          {days.map((d) => (
            <div key={d} className="min-w-0 space-y-1">
              {training
                .filter((t) => t.date === d)
                .map((t) => (
                  <Link key={t.id} href={`/edzes/${t.id}`} className={cx("flex items-center gap-1 rounded-lg px-1.5 py-1 text-[11px] font-medium text-stone-700 ring-1 ring-white hover:brightness-95", t.tint, t.done && "opacity-60")} title={`${t.title} · ${t.meta}`}>
                    <Icon name={t.icon} className="h-4 w-4 shrink-0" />
                    <span className="truncate">{t.title}</span>
                  </Link>
                ))}
              {allDay(d).map((e) => (
                <div key={e.key} className="flex items-center gap-1 rounded-lg px-1.5 py-1 text-[11px] font-medium text-stone-800" style={{ background: `${e.color}33` }} title={e.title}>
                  {e.category && <Icon name={EVENT_CATEGORY[e.category].icon} className="h-4 w-4 shrink-0" />}
                  <span className="truncate">{e.title}</span>
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
      <div className="relative grid grid-cols-[3.25rem_repeat(7,minmax(0,1fr))] gap-2 pt-2" style={{ height: height + 8 }}>
        <div className="relative">
          {hours.map((h) => (
            <span key={h} className="absolute right-1 -translate-y-1/2 text-[10px] font-medium tabular-nums text-stone-400" style={{ top: (h - from) * HOUR }}>
              {String(h).padStart(2, "0")}:00
            </span>
          ))}
        </div>
        {days.map((d) => {
          const list = timed.filter((e) => e.date === d);
          const lane = lanes(list);
          const isToday = d === today;
          return (
            <div
              key={d}
              className={cx("relative rounded-xl", isToday ? "bg-orange-50/50" : "bg-white/25")}
              style={{ height, backgroundImage: "linear-gradient(to bottom, rgba(120,113,108,0.13) 1px, transparent 1px)", backgroundSize: `100% ${HOUR}px` }}
            >
              {list.map((e) => {
                const [s, en] = span(e);
                const l = lane.get(e.key) ?? { lane: 0, of: 1 };
                const top = ((s - from * 60) / 60) * HOUR;
                const h = Math.max(22, ((Math.min(en, to * 60) - s) / 60) * HOUR - 2);
                const tall = h >= 44;
                return (
                  <div
                    key={e.key}
                    className={cx("absolute overflow-hidden rounded-lg border-l-[3px] px-1.5 py-1 text-[11px] leading-tight shadow-sm", e.unsynced && "border border-dashed border-stone-300")}
                    style={{ top, height: h, left: `calc(${(l.lane / l.of) * 100}% + 1px)`, width: `calc(${100 / l.of}% - 3px)`, background: `color-mix(in srgb, ${e.color} 22%, white)`, borderLeftColor: e.color }}
                    title={`${timeLabel(e)} · ${e.title}${e.kid ? ` · ${e.kid}` : ""}${e.owners.length ? ` · ${e.owners.map((o) => o.label).join(", ")}` : ""}`}
                  >
                    <p className="flex items-center gap-1 font-mono text-[10px] text-stone-500">
                      {e.time}
                      {e.fh && <Sparkles className="h-2.5 w-2.5 text-accent" aria-label="Family Hub" />}
                    </p>
                    <p className={cx("font-semibold text-stone-800", tall ? "line-clamp-2" : "truncate")}>{e.title}</p>
                    {tall && (e.owners.length > 0 || e.category || e.kid) && (
                      <p className="mt-0.5 flex items-center gap-1 text-[10px] text-stone-500">
                        {e.category && <Icon name={EVENT_CATEGORY[e.category].icon} className="h-3.5 w-3.5" />}
                        {e.kid && <span className="truncate">{e.kid}</span>}
                        <OwnerAvatars owners={e.owners} size="sm" />
                      </p>
                    )}
                  </div>
                );
              })}
              {isToday && nowMin >= from * 60 && nowMin <= to * 60 && (
                <div className="pointer-events-none absolute inset-x-0 z-10 flex items-center" style={{ top: ((nowMin - from * 60) / 60) * HOUR }} aria-label={`Most ${now}`}>
                  <span className="-ml-1 h-2.5 w-2.5 rounded-full bg-rose-500 ring-2 ring-white" />
                  <span className="h-[2px] flex-1 bg-rose-500/80" />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Phones and tablets: one roomy section per day, in time order; empty days fold into one line. */
export function DayAgenda({ days, today, now, entries, training, weather }: { days: string[]; today: string; now: string; entries: CalEntry[]; training: CalTraining[]; weather: Record<string, CalWeather> }) {
  return (
    <ol className="mt-4 space-y-3 lg:hidden">
      {days.map((d) => {
        const list = entries.filter((e) => e.date === d).sort((a, b) => (a.time ?? "").localeCompare(b.time ?? ""));
        const tr = training.filter((t) => t.date === d);
        const isToday = d === today;
        const w = weather[d];
        const empty = !list.length && !tr.length;
        return (
          <li key={d} id={`nap-${d}`} className={cx("scroll-mt-24 rounded-[24px] p-3", isToday ? "bg-white/80 ring-2 ring-orange-200" : "glass", empty && "py-2")}>
            <div className="flex items-center gap-2 px-1">
              <p className={cx("font-display font-semibold", empty ? "text-base text-stone-500" : "text-lg text-stone-900")}>
                {huWeekday(d).charAt(0).toUpperCase() + huWeekday(d).slice(1)}
                <span className="ml-1.5 text-sm font-medium text-stone-500">{huDate(d)}</span>
              </p>
              {isToday && <span className="rounded-full bg-orange-100 px-2 py-0.5 text-[10px] font-bold uppercase text-orange-700">ma</span>}
              {w && (
                <span className="ml-auto inline-flex items-center gap-1 text-xs tabular-nums text-stone-600">
                  <Icon name={w.icon} className="h-5 w-5" title={w.label} />
                  {deg(w.max)}
                  <span className="text-stone-400">/ {deg(w.min)}</span>
                </span>
              )}
              {empty && !w && <span className="ml-auto text-xs text-stone-400">szabad</span>}
            </div>
            {empty && w && <p className="px-1 text-xs text-stone-400">Nincs program.</p>}
            {!empty && (
              <ul className="mt-2 space-y-1.5">
                {tr.map((t) => (
                  <li key={t.id}>
                    <Link href={`/edzes/${t.id}`} className={cx("flex items-center gap-3 rounded-2xl px-3 py-2.5 ring-1 ring-white", t.tint, t.done && "opacity-60")}>
                      <span className="w-14 shrink-0 text-[11px] font-semibold text-stone-500">edzés</span>
                      <Icon name={t.icon} className="h-6 w-6 shrink-0" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold text-stone-800">{t.title}</span>
                        <span className="block truncate text-[11px] text-stone-500">{t.meta}</span>
                      </span>
                      {t.done && <span className="text-xs font-bold text-emerald-700">✓</span>}
                    </Link>
                  </li>
                ))}
                {list.map((e) => {
                  const past = isToday && e.time && (e.end ?? e.time) <= now;
                  return (
                    <li key={e.key} className={cx("flex items-center gap-3 rounded-2xl bg-white/70 px-3 py-2.5 ring-1 ring-white", e.unsynced && "border border-dashed border-stone-300 ring-0", past && "opacity-50")}>
                      <span className="w-14 shrink-0 font-mono text-[11px] leading-tight text-stone-500">
                        {e.time ?? "egész nap"}
                        {e.end && <span className="block text-stone-400">{e.end}</span>}
                      </span>
                      <span className="w-1 self-stretch rounded-full" style={{ background: e.color }} />
                      {e.category && <Icon name={EVENT_CATEGORY[e.category].icon} className="h-6 w-6 shrink-0" title={EVENT_CATEGORY[e.category].label} />}
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-medium leading-snug text-stone-800">{e.title}</span>
                        {(e.kid || e.fh || e.unsynced) && (
                          <span className="mt-0.5 flex items-center gap-1.5 text-[11px] text-stone-500">
                            {e.kid && <span>{e.kid}</span>}
                            {e.fh && (
                              <span className="inline-flex items-center gap-0.5 text-accent">
                                <Sparkles className="h-3 w-3" /> Family Hub
                              </span>
                            )}
                            {e.unsynced && <span>nincs a naptárban</span>}
                          </span>
                        )}
                      </span>
                      <OwnerAvatars owners={e.owners} size="sm" />
                    </li>
                  );
                })}
              </ul>
            )}
          </li>
        );
      })}
    </ol>
  );
}
