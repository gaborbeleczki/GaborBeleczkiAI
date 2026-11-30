import Link from "next/link";
import { ArrowRight } from "lucide-react";
import type { Item } from "@/lib/db/schema";
import type { Kid, KidColor } from "@/lib/family/types";
import { formatHuf, huDate, huRelative, huWeekday } from "@/lib/time";
import { ASSESSMENT_KIND, KID_STYLES, cx } from "@/lib/ui";
import { CountUp, QuickDone, QuickTomorrow } from "./visual";
import { Icon, type IconName } from "@/components/icons/pastel";

export type AgendaEntry = {
  key: string;
  time: string | null;
  endTime?: string | null;
  title: string;
  sub?: string | null;
  kind: "calendar" | "item";
  type?: string;
  kidIds: string[];
};

export type KidLane = {
  kid: Kid;
  today: Item[];
  doneToday: number;
  bag: Item[];
  nextExam: Item | null;
};

/** Soft pastel light that follows the time of day in Budapest. */
const MOODS = {
  reggel: { icon: "sunrise" as IconName, bg: "from-[#fff3ea] via-[#fdeef4] to-[#f3efff]", blobs: ["bg-[#ffd6b8]", "bg-[#ffc8dd]", "bg-[#d9d4ff]"] },
  nappal: { icon: "sun" as IconName, bg: "from-[#eef8ff] via-[#f1fbf6] to-[#fff8ec]", blobs: ["bg-[#bfe3ff]", "bg-[#c4f1dc]", "bg-[#ffe7b3]"] },
  este: { icon: "sunset" as IconName, bg: "from-[#f6efff] via-[#fdeef6] to-[#fff1e8]", blobs: ["bg-[#dccdff]", "bg-[#ffc9e3]", "bg-[#ffd9bf]"] },
  éjszaka: { icon: "moon" as IconName, bg: "from-[#eef0ff] via-[#f1f0fb] to-[#eaf3ff]", blobs: ["bg-[#c9cffc]", "bg-[#dcd2f7]", "bg-[#c6e0fb]"] },
} as const;

function moodFor(hour: number): keyof typeof MOODS {
  if (hour >= 5 && hour < 10) return "reggel";
  if (hour >= 10 && hour < 17) return "nappal";
  if (hour >= 17 && hour < 21) return "este";
  return "éjszaka";
}

const KID_HEX: Record<KidColor, string> = { sky: "#7cc8f8", rose: "#f9a1b4", violet: "#b9a6fb", amber: "#fbcf6a", emerald: "#7fdcb0", teal: "#6ed6cf" };

function typeIcon(a: AgendaEntry): IconName {
  if (a.kind === "calendar") return "calendar";
  if (a.type === "assessment") return "pencil";
  if (a.type === "payment" || a.type === "bill") return "card";
  if (a.type === "event") return "pin";
  if (a.type === "reminder") return "bell";
  return "check";
}

/* ---------- sun path ---------- */
const ARC = { cx: 300, cy: 196, rx: 262, ry: 160, from: 6, to: 22 };
function arcPoint(hhmm: string) {
  const h = Number(hhmm.slice(0, 2)) + Number(hhmm.slice(3, 5)) / 60;
  const t = Math.min(1, Math.max(0, (h - ARC.from) / (ARC.to - ARC.from)));
  const th = Math.PI * (1 - t);
  return { x: ARC.cx + ARC.rx * Math.cos(th), y: ARC.cy - ARC.ry * Math.sin(th), t };
}

function SunPath({ now, entries, kids }: { now: string; entries: AgendaEntry[]; kids: Kid[] }) {
  const start = { x: ARC.cx - ARC.rx, y: ARC.cy };
  const end = { x: ARC.cx + ARC.rx, y: ARC.cy };
  const sun = arcPoint(now);
  const full = `M ${start.x} ${start.y} A ${ARC.rx} ${ARC.ry} 0 0 1 ${end.x} ${end.y}`;
  const done = `M ${start.x} ${start.y} A ${ARC.rx} ${ARC.ry} 0 0 1 ${sun.x.toFixed(1)} ${sun.y.toFixed(1)}`;
  const night = sun.t <= 0 || sun.t >= 1;
  return (
    <svg viewBox="0 0 600 230" className="h-auto w-full" role="img" aria-label={`A nap íve, most ${now}`}>
      <defs>
        <linearGradient id="sunTrail" x1="0" x2="1">
          <stop offset="0" stopColor="#ffd0a8" />
          <stop offset="0.5" stopColor="#ffb3cf" />
          <stop offset="1" stopColor="#c7b8ff" />
        </linearGradient>
        <radialGradient id="sunBody">
          <stop offset="0" stopColor="#fff6d6" />
          <stop offset="0.6" stopColor="#ffd27a" />
          <stop offset="1" stopColor="#ffb26b" />
        </radialGradient>
      </defs>
      <path d={full} fill="none" stroke="#e9e3f3" strokeWidth="10" strokeLinecap="round" strokeDasharray="2 14" />
      <path d={done} fill="none" stroke="url(#sunTrail)" strokeWidth="10" strokeLinecap="round" className="draw-arc" style={{ ["--arc-len" as string]: 900 }} />
      {entries
        .filter((e) => e.time)
        .map((e) => {
          const p = arcPoint(e.time!);
          const kid = kids.find((k) => k.id === e.kidIds[0]);
          const past = (e.endTime ?? e.time!) <= now;
          return (
            <g key={e.key} opacity={past ? 0.45 : 1}>
              <circle cx={p.x} cy={p.y} r="11" fill="white" />
              <circle cx={p.x} cy={p.y} r="7" fill={kid ? KID_HEX[kid.color] : e.kind === "calendar" ? "#93c5fd" : "#c4b5fd"} />
              <title>{`${e.time} ${e.title}`}</title>
            </g>
          );
        })}
      {[6, 12, 18, 22].map((h) => {
        const p = arcPoint(`${String(h).padStart(2, "0")}:00`);
        return (
          <text key={h} x={h === 18 ? p.x + 34 : p.x} y={h === 6 || h === 22 ? p.y + 26 : h === 18 ? p.y - 6 : p.y - 32} textAnchor="middle" fontSize="13" fill="#a8a2b8" fontFamily="inherit">
            {h}:00
          </text>
        );
      })}
      {night ? (
        <g transform={`translate(${(sun.x - 16).toFixed(1)} ${(sun.y - 16).toFixed(1)}) scale(1.35)`}>
          <path d="M19.5 14.6A8 8 0 1 1 9.4 4.5a6.4 6.4 0 0 0 10.1 10.1z" fill="#e3e7ff" stroke="#5b6de0" strokeWidth="1.6" strokeLinejoin="round" />
        </g>
      ) : (
        <g className="sun-pulse">
          <circle cx={sun.x} cy={sun.y} r="20" fill="url(#sunBody)" />
          <circle cx={sun.x} cy={sun.y} r="27" fill="none" stroke="#ffd9a8" strokeWidth="2" opacity="0.7" />
        </g>
      )}
    </svg>
  );
}

/* ---------- small pieces ---------- */
function Ring({ done, total, color }: { done: number; total: number; color: KidColor }) {
  const r = 18;
  const c = 2 * Math.PI * r;
  const pct = total ? done / total : 0;
  return (
    <svg viewBox="0 0 44 44" className="h-11 w-11 -rotate-90">
      <circle cx="22" cy="22" r={r} fill="none" stroke="#efeaf5" strokeWidth="5" />
      <circle cx="22" cy="22" r={r} fill="none" stroke={KID_HEX[color]} strokeWidth="5" strokeLinecap="round" strokeDasharray={`${c * pct} ${c}`} className="transition-all duration-700" />
    </svg>
  );
}

function Tile({ icon, tint, label, children, href, glow }: { icon: IconName; tint: string; label: string; children: React.ReactNode; href?: string; glow?: boolean }) {
  const body = (
    <div
      className={cx(
        "group h-full rounded-3xl bg-white/80 p-4 shadow-[0_12px_30px_-20px_rgba(60,40,120,0.45)] ring-1 ring-white backdrop-blur transition hover:-translate-y-0.5",
        glow && "ring-2 ring-amber-200",
      )}
    >
      <span className={cx("grid h-11 w-11 place-items-center rounded-2xl transition group-hover:-rotate-6 group-hover:scale-110", tint)}>
        <Icon name={icon} className="h-7 w-7" />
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
  now,
  greeting,
  headline,
  agenda,
  top,
  lanes,
  stats,
  bagLabel,
  kids,
}: {
  today: string;
  now: string;
  greeting: string;
  headline: string;
  agenda: AgendaEntry[];
  top: { item: Item; reason: string }[];
  lanes: KidLane[];
  stats: { events: number; exams: number; unpaidTotal: number; unpaidCount: number; toDecide: number };
  bagLabel: string;
  kids: Kid[];
}) {
  const moodKey = moodFor(Number(now.slice(0, 2)));
  const mood = MOODS[moodKey];
  const allDay = agenda.filter((a) => !a.time);
  const timed = agenda.filter((a) => a.time);
  const nowIdx = timed.findIndex((a) => (a.endTime ?? a.time!) > now);
  const nowAt = nowIdx === -1 ? timed.length : nowIdx;
  let step = 0;
  const delay = () => ({ animationDelay: `${(step++) * 55}ms` });

  return (
    <section className={cx("relative mb-8 overflow-hidden rounded-[32px] bg-gradient-to-br text-stone-800 shadow-[0_30px_80px_-40px_rgba(80,60,140,0.45)] ring-1 ring-white sm:rounded-[40px]", mood.bg)}>
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <div className={cx("float-a absolute -left-24 -top-24 h-80 w-80 rounded-full opacity-70 blur-3xl", mood.blobs[0])} />
        <div className={cx("float-b absolute -right-16 top-10 h-72 w-72 rounded-full opacity-60 blur-3xl", mood.blobs[1])} />
        <div className={cx("float-a absolute -bottom-24 left-1/3 h-72 w-96 rounded-full opacity-60 blur-3xl", mood.blobs[2])} />
      </div>

      <div className="relative p-5 sm:p-8 lg:p-10">
        {/* header + sun path */}
        <div className="grid items-center gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
          <div className="stagger min-w-0" style={delay()}>
            <p className="inline-flex items-center gap-2 rounded-full bg-white/70 px-3 py-1 text-xs font-semibold text-stone-600 ring-1 ring-white">
              <Icon name={mood.icon} className="h-4 w-4" />
              {huWeekday(today)} · {huDate(today, { long: true })} · <span className="tabular-nums">{now}</span>
            </p>
            <h1 className="mt-4 font-display text-4xl font-semibold leading-[1.05] tracking-tight text-balance text-stone-900 sm:text-5xl">{greeting}</h1>
            <p className="mt-3 max-w-xl text-[15px] leading-relaxed text-stone-600">{headline}</p>
          </div>
          <div className="stagger -mb-2 sm:px-6 lg:px-0" style={delay()}>
            <SunPath now={now} entries={agenda} kids={kids} />
          </div>
        </div>

        {/* tiles */}
        <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="stagger" style={delay()}>
            <Tile icon="calendar" tint="bg-sky-50" label="ma napirenden">
              <CountUp value={stats.events} />
            </Tile>
          </div>
          <div className="stagger" style={delay()}>
            <Tile icon="pencil" tint="bg-violet-50" label="számonkérés · 7 nap" href="/szamonkeresek">
              <CountUp value={stats.exams} />
            </Tile>
          </div>
          <div className="stagger" style={delay()}>
            <Tile icon="card" tint="bg-emerald-50" label={`fizetendő · ${stats.unpaidCount} tétel`} href="/befizetesek">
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
          <div className="stagger min-w-0 rounded-[28px] bg-white/70 p-4 ring-1 ring-white backdrop-blur sm:p-5" style={delay()}>
            <h2 className="mb-3 flex items-center gap-2 font-display text-lg font-semibold">
              <span className="grid h-9 w-9 place-items-center rounded-xl bg-orange-50">
                <Icon name="clock" className="h-6 w-6" />
              </span>{" "}
              A napod
            </h2>
            {allDay.length > 0 && (
              <div className="mb-3 flex flex-wrap gap-2">
                {allDay.map((a) => (
                  <span key={a.key} className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-white px-3 py-1 text-xs text-stone-700 shadow-sm ring-1 ring-stone-100">
                    <Icon name={typeIcon(a)} className="h-4 w-4" />
                    <span className="truncate font-medium">{a.title}</span>
                  </span>
                ))}
              </div>
            )}
            {timed.length ? (
              <ol className="space-y-2">
                {timed.map((a, i) => {
                  const past = (a.endTime ?? a.time!) <= now;
                  const kid = kids.find((k) => k.id === a.kidIds[0]);
                  return (
                    <li key={a.key}>
                      {i === nowAt && <NowLine now={now} />}
                      <div className={cx("flex items-center gap-3 rounded-2xl bg-white px-3 py-2.5 shadow-sm ring-1 ring-stone-100 transition", past && "opacity-45")}>
                        <span className="w-1.5 self-stretch rounded-full" style={{ background: kid ? KID_HEX[kid.color] : a.kind === "calendar" ? "#bfdbfe" : "#ddd6fe" }} />
                        <Icon name={typeIcon(a)} className="h-7 w-7 shrink-0" />
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-medium text-stone-800">{a.title}</p>
                          <p className="flex flex-wrap items-center gap-x-2 text-xs text-stone-500">
                            {kidDots(a.kidIds, kids)}
                            {a.sub && <span className="truncate">{a.sub}</span>}
                          </p>
                        </div>
                        <span className="shrink-0 rounded-full bg-stone-50 px-2.5 py-1 font-mono text-xs text-stone-500 ring-1 ring-stone-100">
                          {a.time}
                          {a.endTime ? `–${a.endTime}` : ""}
                        </span>
                      </div>
                    </li>
                  );
                })}
                {nowAt === timed.length && (
                  <li>
                    <NowLine now={now} />
                  </li>
                )}
              </ol>
            ) : (
              <div className="rounded-2xl bg-white px-4 py-6 text-center shadow-sm ring-1 ring-stone-100">
                <Icon name="leaf" className="mx-auto h-10 w-10" />
                <p className="mt-1 font-display text-lg">Szabad nap</p>
              </div>
            )}
          </div>

          {/* priorities */}
          <div className="stagger min-w-0 rounded-[28px] bg-white/70 p-4 ring-1 ring-white backdrop-blur sm:p-5" style={delay()}>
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
                  return (
                    <li key={item.id} className="flex items-center gap-3 rounded-2xl bg-white px-3 py-2.5 shadow-sm ring-1 ring-stone-100">
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium text-stone-800">{item.title}</p>
                        <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-stone-500">
                          <span className={cx("rounded-full px-2 py-px text-[10px] font-bold uppercase tracking-wide", hot ? "bg-rose-100 text-rose-600" : "bg-indigo-50 text-indigo-500")}>{reason}</span>
                          {kidDots(item.kidIds, kids)}
                          {item.amount != null && <span className="font-semibold text-stone-700">{formatHuf(item.amount, item.currency ?? "HUF")}</span>}
                        </p>
                      </div>
                      {item.type !== "assessment" && <QuickTomorrow id={item.id} label={item.title} />}
                      {item.type !== "assessment" && <QuickDone id={item.id} label={item.title} money={item.type === "payment" || item.type === "bill"} />}
                    </li>
                  );
                })}
              </ol>
            ) : (
              <div className="rounded-2xl bg-white px-4 py-6 text-center shadow-sm ring-1 ring-stone-100">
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
                <div key={l.kid.id} className="stagger rounded-[28px] bg-white/80 p-4 shadow-[0_12px_30px_-22px_rgba(60,40,120,0.5)] ring-1 ring-white backdrop-blur" style={delay()}>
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
