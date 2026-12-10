import Link from "next/link";
import { ArrowRight, ChevronRight } from "lucide-react";
import type { Item } from "@/lib/db/schema";
import type { Kid, KidColor } from "@/lib/family/types";
import { formatHuf, huDate, huRelative, huWeekday } from "@/lib/time";
import { ASSESSMENT_KIND, KID_HEX, KID_STYLES, cx } from "@/lib/ui";
import { CountUp, QuickDone, QuickTomorrow } from "./visual";
import { Icon, type IconName } from "@/components/icons/pastel";
import { DaySky } from "./DaySky";
import { WeatherBadge } from "@/components/weather/Weather";
import { describeWeather } from "@/lib/weather/codes";
import type { Forecast } from "@/lib/weather/types";
import { OwnerAvatars } from "./AdultAgenda";
import type { OwnerTag } from "@/lib/events/classify";
import type { GEvent } from "@/lib/google/calendar";
import { DetailSheet } from "@/components/ui/DetailSheet";
import { EventDetail, ItemDetail } from "./EntryDetail";
import type { PayLink } from "@/lib/items/pay-links";

export type AgendaEntry = {
  key: string;
  time: string | null;
  endTime?: string | null;
  title: string;
  sub?: string | null;
  kind: "calendar" | "item";
  type?: string;
  kidIds: string[];
  /** Whose (parents) – set for grown-up events. */
  owners?: OwnerTag[];
  /** the source, for the detail sheet */
  item?: Item;
  event?: GEvent;
};

export type KidLane = {
  kid: Kid;
  today: Item[];
  doneToday: number;
  bag: Item[];
  /** school homework and to-dos still open, until ticked off or dismissed in the task decider */
  todo: Item[];
  nextExam: Item | null;
};

/** Soft pastel light that follows the time of day in Budapest. */
const MOODS = {
  reggel: { icon: "sunrise" as IconName, bg: "from-[#fff3ea]/60 via-[#fdeef4]/50 to-[#f3efff]/60", blobs: ["bg-[#ffd6b8]", "bg-[#ffc8dd]", "bg-[#d9d4ff]"] },
  nappal: { icon: "sun" as IconName, bg: "from-[#eef8ff]/60 via-[#f1fbf6]/50 to-[#fff8ec]/60", blobs: ["bg-[#bfe3ff]", "bg-[#c4f1dc]", "bg-[#ffe7b3]"] },
  este: { icon: "sunset" as IconName, bg: "from-[#f6efff]/60 via-[#fdeef6]/50 to-[#fff1e8]/60", blobs: ["bg-[#dccdff]", "bg-[#ffc9e3]", "bg-[#ffd9bf]"] },
  éjszaka: { icon: "moon" as IconName, bg: "from-[#eef0ff]/60 via-[#f1f0fb]/50 to-[#eaf3ff]/60", blobs: ["bg-[#c9cffc]", "bg-[#dcd2f7]", "bg-[#c6e0fb]"] },
} as const;

function moodFor(hour: number): keyof typeof MOODS {
  if (hour >= 5 && hour < 10) return "reggel";
  if (hour >= 10 && hour < 17) return "nappal";
  if (hour >= 17 && hour < 21) return "este";
  return "éjszaka";
}


function typeIcon(a: AgendaEntry): IconName {
  if (a.kind === "calendar") return "calendar";
  if (a.type === "assessment") return "pencil";
  if (a.type === "payment" || a.type === "bill") return "card";
  if (a.type === "event") return "pin";
  if (a.type === "reminder") return "bell";
  return "check";
}

/* ---------- small pieces ---------- */
function Ring({ done, total, color }: { done: number; total: number; color: KidColor }) {
  const r = 18;
  const c = 2 * Math.PI * r;
  const pct = total ? done / total : 0;
  return (
    <svg viewBox="0 0 44 44" className="h-11 w-11 -rotate-90">
      <circle cx="22" cy="22" r={r} fill="none" stroke="#efeaf5" strokeWidth="5" />
      <circle cx="22" cy="22" r={r} fill="none" stroke={KID_HEX[color]} strokeWidth="5" strokeLinecap="round" strokeDasharray={`${c * pct} ${c}`} className="ring-draw transition-all duration-700" />
    </svg>
  );
}

function Tile({ icon, tint, label, children, href, glow }: { icon: IconName; tint: string; label: string; children: React.ReactNode; href?: string; glow?: boolean }) {
  const body = (
    <div
      className={cx(
        "glass group h-full rounded-3xl p-4 transition hover:-translate-y-0.5 active:scale-[0.97]",
        glow && "ring-2 ring-amber-200",
      )}
    >
      <span className={cx("grid h-11 w-11 place-items-center rounded-2xl transition group-hover:-rotate-6 group-hover:scale-110", tint)}>
        <Icon name={icon} className="icon-float h-7 w-7" />
      </span>
      <p className="mt-2.5 font-display text-[28px] font-semibold leading-none text-stone-800">{children}</p>
      <p className="mt-1 truncate text-xs text-stone-500">{label}</p>
    </div>
  );
  if (!href) return body;
  return href.startsWith("#") ? (
    <a href={href} className="block">
      {body}
    </a>
  ) : (
    <Link href={href} className="block">
      {body}
    </Link>
  );
}

function kidDots(ids: string[], kids: Kid[]) {
  return (ids.map((id) => kids.find((k) => k.id === id)).filter(Boolean) as Kid[]).map((k) => (
    <span key={k.id} className="inline-flex items-center gap-1">
      <span className="h-2 w-2 rounded-full" style={{ background: KID_HEX[k.color] }} />
      {k.name}
    </span>
  ));
}

/* ---------- the overview ---------- */
export function DayHero({
  today,
  day = today,
  now,
  greeting,
  headline,
  agenda,
  top,
  lanes,
  stats,
  bagLabel,
  kids,
  forecast,
  training,
  account = null,
  calendarEnabled = false,
  payLinks = {},
}: {
  today: string;
  /** The day the hero is about: today, or tomorrow late in the evening. */
  day?: string;
  now: string;
  greeting: string;
  headline: string;
  agenda: AgendaEntry[];
  top: { item: Item; reason: string }[];
  lanes: KidLane[];
  stats: { events: number; exams: number; unpaidTotal: number; unpaidCount: number; toDecide: number; unpaidHref: string };
  bagLabel: string;
  kids: Kid[];
  forecast?: Forecast | null;
  /** Today's training sessions (rendered by the page), shown at the top of the day. */
  training?: React.ReactNode;
  /** Gmail account for "open the original email" links */
  account?: string | null;
  calendarEnabled?: boolean;
  /** payment pages found in the emails of money items, by item id */
  payLinks?: Record<string, PayLink>;
}) {
  const moodKey = moodFor(Number(now.slice(0, 2)));
  const mood = MOODS[moodKey];
  const allDay = agenda.filter((a) => !a.time);
  const timed = agenda.filter((a) => a.time);
  const ahead = day !== today; // previewing tomorrow: nothing is past yet, no "now" line
  const nowIdx = ahead ? -2 : timed.findIndex((a) => (a.endTime ?? a.time!) > now);
  const nowAt = nowIdx === -2 ? -1 : nowIdx === -1 ? timed.length : nowIdx;
  let step = 0;
  const delay = () => ({ animationDelay: `${(step++) * 55}ms` });
  const detail = (a: AgendaEntry) =>
    a.item ? (
      <ItemDetail item={a.item} icon={typeIcon(a)} owners={a.owners ?? []} kids={kids} today={today} account={account} calendarEnabled={calendarEnabled} payLink={payLinks[a.item.id]} />
    ) : a.event ? (
      <EventDetail event={a.event} owners={a.owners ?? []} kidIds={a.kidIds} kids={kids} today={today} />
    ) : null;
  const eyebrow = (a: AgendaEntry) => (a.time ? `${a.time}${a.endTime ? `–${a.endTime}` : ""} · ${huWeekday(day)}` : `Egész nap · ${huWeekday(day)}`);

  return (
    <section className={cx("relative mb-8 overflow-hidden glass-pane rounded-[32px] bg-gradient-to-br text-stone-800 sm:rounded-[40px]", mood.bg)}>
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <div className={cx("float-a absolute -left-24 -top-24 h-80 w-80 rounded-full opacity-70 blur-3xl", mood.blobs[0])} />
        <div className={cx("float-b absolute -right-16 top-10 h-72 w-72 rounded-full opacity-60 blur-3xl", mood.blobs[1])} />
        <div className={cx("float-a absolute -bottom-24 left-1/3 h-72 w-96 rounded-full opacity-60 blur-3xl", mood.blobs[2])} />
      </div>

      <div className="relative p-5 sm:p-8 lg:p-10">
        {/* header + the day as a little animated world */}
        <div className="grid items-center gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
          <div className="stagger min-w-0" style={delay()}>
            <p className="inline-flex items-center gap-2 glass-strong rounded-full px-3 py-1 text-xs font-semibold text-stone-600">
              <Icon name={mood.icon} className="h-4 w-4" />
              {ahead ? (
                <>
                  Holnap: {huWeekday(day)} · {huDate(day, { long: true })}
                </>
              ) : (
                <>
                  {huWeekday(today)} · {huDate(today, { long: true })} · <span className="tabular-nums">{now}</span>
                </>
              )}
            </p>
            <h1 className="mt-4 font-display text-4xl font-semibold leading-[1.05] tracking-tight text-balance text-stone-900 sm:text-5xl">{greeting}</h1>
            <p className="mt-3 max-w-xl text-[15px] leading-relaxed text-stone-600">{headline}</p>
          </div>
          <div className="stagger" style={delay()}>
            <div className="sky-frame relative overflow-hidden rounded-[28px] shadow-[0_24px_50px_-28px_rgba(80,60,140,0.6)] ring-1 ring-white/80">
              <DaySky now={now} mood={moodKey} entries={agenda} kids={kids} weather={forecast ? describeWeather(forecast.now.code).kind : null} />
              {forecast && <WeatherBadge forecast={forecast} today={today} nowHH={`${now.slice(0, 2)}:00`} />}
            </div>
          </div>
        </div>

        {/* tiles */}
        <div className="tile-grid mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="stagger" style={delay()}>
            <Tile icon="calendar" tint="bg-sky-50" label={ahead ? "holnap napirenden" : "ma napirenden"}>
              <CountUp value={stats.events} />
            </Tile>
          </div>
          <div className="stagger" style={delay()}>
            <Tile icon="pencil" tint="bg-violet-50" label="számonkérés · 7 nap" href="/szamonkeresek">
              <CountUp value={stats.exams} />
            </Tile>
          </div>
          <div className="stagger" style={delay()}>
            <Tile icon="card" tint="bg-emerald-50" label={`fizetendő · ${stats.unpaidCount} tétel`} href={stats.unpaidHref}>
              <CountUp value={Math.round(stats.unpaidTotal)} format="huf" className="text-[24px] sm:text-[28px]" />
            </Tile>
          </div>
          <div className="stagger" style={delay()}>
            <Tile icon="sparkle" tint="bg-amber-50" label="új tétel döntésre" href="#dontesre" glow={stats.toDecide > 0}>
              <CountUp value={stats.toDecide} />
            </Tile>
          </div>
        </div>

        <div className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
          {/* the day */}
          <div className="stagger min-w-0 glass rounded-[28px] p-4 sm:p-5" style={delay()}>
            <h2 className="mb-3 flex items-center gap-2 font-display text-lg font-semibold">
              <span className="grid h-9 w-9 place-items-center rounded-xl bg-orange-50">
                <Icon name="clock" className="h-6 w-6" />
              </span>{" "}
              {ahead ? "Holnapi napod" : "A napod"}
            </h2>
            {training}
            {allDay.length > 0 && (
              <div className="mb-3 flex flex-wrap gap-2">
                {allDay.map((a) => {
                  const chip = (
                    <span className="inline-flex max-w-full items-center gap-1.5 glass-strong rounded-[18px] px-3 py-1 text-xs text-stone-700">
                      <Icon name={typeIcon(a)} className="h-4 w-4 shrink-0" />
                      <span className="line-clamp-2 min-w-0 font-medium leading-snug break-words">{a.title}</span>
                      {a.owners && <OwnerAvatars owners={a.owners} size="sm" />}
                    </span>
                  );
                  const body = detail(a);
                  return body ? (
                    <DetailSheet key={a.key} label={a.title} eyebrow={eyebrow(a)} trigger={chip} className="max-w-full rounded-[18px] transition hover:-translate-y-0.5 active:scale-[0.97]">
                      {body}
                    </DetailSheet>
                  ) : (
                    <span key={a.key} className="max-w-full">
                      {chip}
                    </span>
                  );
                })}
              </div>
            )}
            {timed.length ? (
              <ol className="space-y-2">
                {timed.map((a, i) => {
                  const past = !ahead && (a.endTime ?? a.time!) <= now;
                  const kid = kids.find((k) => k.id === a.kidIds[0]);
                  const body = detail(a);
                  const row = (
                    <span className={cx("flex items-center gap-3 rounded-2xl glass-strong px-3 py-2.5 transition", past && "opacity-60", body && "group-hover/row:-translate-y-0.5 group-hover/row:shadow-md group-active/row:scale-[0.99]")}>
                      <span className="w-1.5 self-stretch rounded-full" style={{ background: kid ? KID_HEX[kid.color] : a.kind === "calendar" ? "#bfdbfe" : "#ddd6fe" }} />
                      <Icon name={typeIcon(a)} className="h-7 w-7 shrink-0" />
                      {/* the title gets the whole width (two lines on a phone); time and people go underneath */}
                      <span className="block min-w-0 flex-1">
                        <span className="line-clamp-2 font-medium leading-snug break-words text-stone-800">{a.title}</span>
                        <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-stone-500">
                          <span className="shrink-0 rounded-full bg-stone-50 px-2 py-0.5 font-mono text-[11px] text-stone-600 ring-1 ring-stone-100">
                            {a.time}
                            {a.endTime ? `–${a.endTime}` : ""}
                          </span>
                          {a.owners && <OwnerAvatars owners={a.owners} size="sm" />}
                          {kidDots(a.kidIds, kids)}
                          {a.sub && <span className="min-w-0 truncate">{a.sub}</span>}
                        </span>
                      </span>
                      {body && <ChevronRight className="-ml-1 h-4 w-4 shrink-0 text-stone-400 transition group-hover/row:translate-x-0.5 group-hover/row:text-stone-600" aria-hidden />}
                    </span>
                  );
                  return (
                    <li key={a.key}>
                      {i === nowAt && <NowLine now={now} />}
                      {body ? (
                        <DetailSheet label={a.title} eyebrow={eyebrow(a)} trigger={row} className="group/row w-full rounded-2xl">
                          {body}
                        </DetailSheet>
                      ) : (
                        row
                      )}
                    </li>
                  );
                })}
                {nowAt === timed.length && (
                  <li>
                    <NowLine now={now} />
                  </li>
                )}
              </ol>
            ) : training ? (
              <p className="px-1 text-sm text-stone-500">Más időponthoz kötött program ma nincs.</p>
            ) : (
              <div className="glass-strong rounded-2xl px-4 py-6 text-center">
                <Icon name="leaf" className="mx-auto h-10 w-10" />
                <p className="mt-1 font-display text-lg">Szabad nap</p>
              </div>
            )}
          </div>

          {/* priorities */}
          <div className="stagger min-w-0 glass rounded-[28px] p-4 sm:p-5" style={delay()}>
            <h2 className="mb-3 flex items-center gap-2 font-display text-lg font-semibold">
              <span className="grid h-9 w-9 place-items-center rounded-xl bg-rose-50">
                <Icon name="target" className="h-6 w-6" />
              </span>{" "}
              Ma a legfontosabb
            </h2>
            {top.length ? (
              <ol className="space-y-2">
                {top.map(({ item, reason }) => {
                  const hot = reason === "lejárt" || reason === "ma";
                  const quick = item.type !== "assessment";
                  return (
                    <li key={item.id} className="relative rounded-2xl glass-strong px-3 py-2.5">
                      <DetailSheet
                        label={item.title}
                        eyebrow={reason}
                        className="group/top block w-full min-w-0 text-left"
                        trigger={
                          <>
                            <span className="line-clamp-2 block font-medium leading-snug break-words text-stone-800 group-hover/top:underline group-hover/top:decoration-stone-300 group-hover/top:underline-offset-4">{item.title}</span>
                            <span className={cx("mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-stone-500", quick && "min-h-11 pr-24")}>
                              <span className={cx("rounded-full px-2 py-px text-[10px] font-bold uppercase tracking-wide", hot ? "bg-rose-100 text-rose-600" : "bg-indigo-50 text-indigo-500")}>{reason}</span>
                              {kidDots(item.kidIds, kids)}
                              {item.amount != null && <span className="font-semibold text-stone-700">{formatHuf(item.amount, item.currency ?? "HUF")}</span>}
                            </span>
                          </>
                        }
                      >
                        <ItemDetail item={item} icon={typeIcon({ kind: "item", type: item.type } as AgendaEntry)} owners={[]} kids={kids} today={today} account={account} calendarEnabled={calendarEnabled} payLink={payLinks[item.id]} />
                      </DetailSheet>
                      {quick && (
                        // sit beside the meta line, so the title above gets the full row width
                        <span className="absolute right-3 bottom-2.5 flex items-center gap-2">
                          <QuickTomorrow id={item.id} label={item.title} />
                          <QuickDone id={item.id} label={item.title} money={item.type === "payment" || item.type === "bill"} />
                        </span>
                      )}
                    </li>
                  );
                })}
              </ol>
            ) : (
              <div className="glass-strong rounded-2xl px-4 py-6 text-center">
                <Icon name="party" className="mx-auto h-10 w-10" />
                <p className="mt-1 font-display text-lg">Nincs sürgős teendő</p>
              </div>
            )}
            <Link href="/teendok" className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-stone-500 hover:text-stone-800">
              Összes teendő <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>

        {/* kids */}
        {lanes.length > 0 && (
          <div className="mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {lanes.map((l) => {
              const total = l.today.length + l.doneToday;
              return (
                <div key={l.kid.id} className="stagger glass rounded-[28px] p-4" style={delay()}>
                  <div className="flex items-center gap-3">
                    <div className="relative">
                      <Ring done={l.doneToday} total={total} color={l.kid.color} />
                      <span className="absolute inset-0 grid place-items-center font-display text-lg font-semibold text-stone-700">{l.kid.name.slice(0, 1)}</span>
                    </div>
                    <div className="min-w-0">
                      <p className="font-display text-lg font-semibold leading-tight">{l.kid.name}</p>
                      <p className="text-xs text-stone-500">{total ? `${l.doneToday}/${total} kész ma` : l.kid.className ?? "ma semmi különös"}</p>
                    </div>
                  </div>
                  <div className="mt-3 space-y-1.5 text-sm">
                    <LaneChip icon="pin" tint={KID_STYLES[l.kid.color].soft}>
                      {l.today.length ? l.today.map((i) => i.title).join(" · ") : <span className="text-stone-400">ma semmi különös</span>}
                    </LaneChip>
                    <LaneChip icon="backpack" tint="bg-amber-50" title={bagLabel}>
                      {l.bag.length ? l.bag.map((i) => i.title).join(" · ") : <span className="text-stone-400">nincs extra</span>}
                    </LaneChip>
                    {l.todo.length > 0 && (
                      <div className="flex items-start gap-2 rounded-2xl bg-sky-50 px-3 py-2 leading-snug text-stone-700" title="Házi feladat, teendő">
                        <Icon name="books" className="h-5 w-5 shrink-0" />
                        <ul className="min-w-0 flex-1 space-y-1">
                          {l.todo.slice(0, 3).map((i) => (
                            <li key={i.id}>
                              <DetailSheet
                                label={i.title}
                                eyebrow={`${l.kid.name} · teendő`}
                                className="group/hw w-full"
                                trigger={
                                  <span className="flex items-baseline gap-1.5">
                                    <span className="min-w-0 flex-1 group-hover/hw:underline group-hover/hw:decoration-stone-300 group-hover/hw:underline-offset-4">{stripKid(i.title, l.kid.name)}</span>
                                    {i.date && (
                                      <span className={cx("shrink-0 text-xs", i.date < today ? "font-semibold text-rose-500" : "text-stone-500")}>{huRelative(i.date, today)}</span>
                                    )}
                                  </span>
                                }
                              >
                                <ItemDetail item={i} icon="books" owners={[]} kids={kids} today={today} account={account} calendarEnabled={calendarEnabled} payLink={payLinks[i.id]} />
                              </DetailSheet>
                            </li>
                          ))}
                          {l.todo.length > 3 && <li className="text-xs text-stone-500">+{l.todo.length - 3} további</li>}
                        </ul>
                      </div>
                    )}
                    <LaneChip icon="pencil" tint="bg-violet-50">
                      {l.nextExam ? (
                        <>
                          <b className="font-semibold">{l.nextExam.subject ?? l.nextExam.title}</b> {(ASSESSMENT_KIND[l.nextExam.assessmentKind ?? "egyeb"] ?? ASSESSMENT_KIND.egyeb).label.toLowerCase()} ·{" "}
                          {l.nextExam.datePrecision === "exact" ? huRelative(l.nextExam.date!, today) : `${huDate(l.nextExam.date!)}–${l.nextExam.endDate ? huDate(l.nextExam.endDate) : ""}`}
                        </>
                      ) : (
                        <span className="text-stone-400">nincs kiírva</span>
                      )}
                    </LaneChip>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}

/** "Anna: rajz házi – …" reads as "rajz házi – …" on that child's own card. */
function stripKid(title: string, name: string) {
  return title.replace(new RegExp(`^${name}\\s*[:–-]\\s*`, "i"), "");
}

function LaneChip({ icon, tint, title, children }: { icon: IconName; tint: string; title?: string; children: React.ReactNode }) {
  return (
    <p className={cx("flex items-start gap-2 rounded-2xl px-3 py-2 leading-snug text-stone-700", tint)} title={title}>
      <Icon name={icon} className="h-5 w-5 shrink-0" />
      <span className="min-w-0">{children}</span>
    </p>
  );
}

function NowLine({ now }: { now: string }) {
  return (
    <div className="my-2 flex items-center gap-2" aria-label={`Most: ${now}`}>
      <span className="relative flex h-3 w-3">
        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-rose-300 opacity-70 motion-reduce:hidden" />
        <span className="relative inline-flex h-3 w-3 rounded-full bg-rose-400" />
      </span>
      <span className="rounded-full bg-rose-100 px-2 py-px text-[10px] font-bold uppercase tracking-wider text-rose-600">most · {now}</span>
      <span className="h-0.5 flex-1 rounded-full bg-gradient-to-r from-rose-200 to-transparent" />
    </div>
  );
}
