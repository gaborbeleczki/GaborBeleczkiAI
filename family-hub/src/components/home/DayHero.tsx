import Link from "next/link";
import { ArrowRight, Backpack, CalendarDays, Flame, NotebookPen, PiggyBank, Sparkles, Sun } from "lucide-react";
import type { Item } from "@/lib/db/schema";
import type { Kid } from "@/lib/family/types";
import { formatHuf, huDate, huRelative, huWeekday } from "@/lib/time";
import { ASSESSMENT_KIND, KID_STYLES, cx } from "@/lib/ui";
import { DoneCheckbox } from "@/components/items/client";

export type AgendaEntry = {
  key: string;
  time: string | null;
  endTime?: string | null;
  title: string;
  sub?: string | null;
  kind: "calendar" | "item";
  kidIds: string[];
};

export type KidLane = {
  kid: Kid;
  today: Item[];
  bag: Item[];
  nextExam: Item | null;
};

type Mood = { name: string; base: string; glows: [string, string, string] };

/** The panel's light follows the time of day in Budapest. */
function moodFor(hour: number): Mood {
  if (hour >= 5 && hour < 10) return { name: "reggel", base: "bg-[#1b1020]", glows: ["bg-amber-400/35", "bg-rose-500/30", "bg-orange-300/20"] };
  if (hour >= 10 && hour < 17) return { name: "nappal", base: "bg-[#0d1424]", glows: ["bg-sky-400/30", "bg-teal-400/25", "bg-indigo-400/20"] };
  if (hour >= 17 && hour < 21) return { name: "este", base: "bg-[#160f24]", glows: ["bg-violet-500/35", "bg-rose-500/25", "bg-amber-400/15"] };
  return { name: "éjszaka", base: "bg-[#0a0c18]", glows: ["bg-indigo-600/30", "bg-violet-700/25", "bg-sky-500/10"] };
}

function kidDots(ids: string[], kids: Kid[]) {
  const list = ids.map((id) => kids.find((k) => k.id === id)).filter(Boolean) as Kid[];
  return list.map((k) => (
    <span key={k.id} className="inline-flex items-center gap-1">
      <span className={cx("h-1.5 w-1.5 rounded-full", KID_STYLES[k.color].dot)} />
      {k.name}
    </span>
  ));
}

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
  now: string; // HH:MM, Budapest
  greeting: string;
  headline: string;
  agenda: AgendaEntry[];
  top: { item: Item; reason: string }[];
  lanes: KidLane[];
  stats: { events: number; exams: number; unpaidTotal: number; unpaidCount: number; toDecide: number };
  bagLabel: string;
  kids: Kid[];
}) {
  const mood = moodFor(Number(now.slice(0, 2)));
  const allDay = agenda.filter((a) => !a.time);
  const timed = agenda.filter((a) => a.time);
  const nowIdx = timed.findIndex((a) => (a.endTime ?? a.time!) > now);
  const nowAt = nowIdx === -1 ? timed.length : nowIdx;

  return (
    <section className={cx("relative mb-8 overflow-hidden rounded-[28px] text-white shadow-2xl ring-1 ring-white/5 sm:rounded-[36px]", mood.base)}>
      {/* atmosphere: time-of-day light, vignette and a little film grain */}
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <div className={cx("aurora absolute -left-24 -top-32 h-[440px] w-[440px] rounded-full blur-[110px]", mood.glows[0])} />
        <div className={cx("aurora-slow absolute -right-24 top-0 h-[400px] w-[400px] rounded-full blur-[120px]", mood.glows[1])} />
        <div className={cx("aurora absolute -bottom-40 left-1/3 h-[380px] w-[560px] rounded-full blur-[120px]", mood.glows[2])} />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_40%,rgba(0,0,0,0.5)_100%)]" />
        <div
          className="absolute inset-0 opacity-[0.07] mix-blend-overlay"
          style={{
            backgroundImage:
              "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>\")",
          }}
        />
      </div>

      <div className="relative p-5 sm:p-8 lg:p-10">
        {/* header */}
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div className="min-w-0 max-w-2xl">
            <p className="text-[11px] font-semibold uppercase tracking-[0.28em] text-white/55">
              {huWeekday(today)} · {huDate(today, { long: true })}
              <span className="sm:hidden"> · {now}</span>
            </p>
            <h1 className="mt-3 font-display text-4xl font-semibold leading-[1.05] tracking-tight text-balance sm:text-5xl lg:text-6xl">{greeting}</h1>
            <p className="mt-4 text-[15px] leading-relaxed text-white/75 sm:text-base">{headline}</p>
          </div>
          <div className="hidden text-right sm:block">
            <p className="font-display text-5xl font-semibold leading-none tabular-nums text-white/90 sm:text-6xl">{now}</p>
            <p className="mt-1 text-[11px] uppercase tracking-[0.25em] text-white/45">{mood.name}</p>
          </div>
        </div>

        {/* quick stats */}
        <div className="mt-7 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Stat icon={<CalendarDays className="h-4 w-4" />} label="Ma napirenden" value={String(stats.events)} />
          <Stat icon={<NotebookPen className="h-4 w-4" />} label="Számonkérés" value={String(stats.exams)} href="/szamonkeresek" />
          <Stat icon={<PiggyBank className="h-4 w-4" />} label={`Fizetendő · ${stats.unpaidCount} tétel`} value={formatHuf(stats.unpaidTotal)} href="/befizetesek" />
          <Stat icon={<Sparkles className="h-4 w-4" />} label="Új tétel döntésre" value={String(stats.toDecide)} href="#dontesre" highlight={stats.toDecide > 0} />
        </div>

        <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
          {/* timeline of the day */}
          <div className="min-w-0">
            <SectionLabel icon={<Sun className="h-3.5 w-3.5 text-amber-300" />}>A napod</SectionLabel>
            {allDay.length > 0 && (
              <div className="mb-3 flex flex-wrap gap-2">
                {allDay.map((a) => (
                  <span key={a.key} className="inline-flex max-w-full items-center gap-2 rounded-full bg-white/[0.07] px-3 py-1 text-xs text-white/85 ring-1 ring-white/10">
                    <span className="text-white/45">egész nap</span>
                    <span className="truncate font-medium">{a.title}</span>
                  </span>
                ))}
              </div>
            )}
            {timed.length ? (
              <ol className="relative space-y-1.5 pl-6">
                <span aria-hidden className="absolute bottom-2 left-[7px] top-2 w-px bg-gradient-to-b from-white/30 via-white/15 to-transparent" />
                {timed.map((a, i) => {
                  const past = (a.endTime ?? a.time!) <= now;
                  const kid = kids.find((k) => k.id === a.kidIds[0]);
                  return (
                    <li key={a.key}>
                      {i === nowAt && <NowLine now={now} />}
                      <div className={cx("relative flex items-start gap-3 rounded-2xl px-3 py-2.5 transition-colors", past ? "opacity-45" : "bg-white/[0.05] ring-1 ring-white/10")}>
                        <span
                          className={cx(
                            "absolute -left-[22px] top-4 h-2.5 w-2.5 rounded-full ring-4 ring-black/20",
                            a.kind === "calendar" ? "bg-sky-300" : kid ? KID_STYLES[kid.color].dot : "bg-amber-300",
                          )}
                        />
                        <span className="w-[86px] shrink-0 pt-0.5 font-mono text-xs text-white/60">
                          {a.time}
                          {a.endTime ? `–${a.endTime}` : ""}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="font-medium leading-snug text-white">{a.title}</p>
                          {(a.sub || a.kidIds.length > 0) && (
                            <p className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-white/55">
                              {kidDots(a.kidIds, kids)}
                              {a.sub && <span className="truncate">{a.sub}</span>}
                            </p>
                          )}
                        </div>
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
              <div className="rounded-2xl bg-white/[0.04] px-4 py-6 text-center ring-1 ring-white/10">
                <p className="font-display text-xl">Nincs időponthoz kötött program ma</p>
                <p className="mt-1 text-sm text-white/55">{allDay.length ? "Csak egész napos tételek vannak fent." : "Szabadon alakíthatod a napot."}</p>
              </div>
            )}
          </div>

          {/* priorities */}
          <div className="min-w-0">
            <SectionLabel icon={<Flame className="h-3.5 w-3.5 text-rose-300" />}>Ma a legfontosabb</SectionLabel>
            {top.length ? (
              <ol className="space-y-2">
                {top.map(({ item, reason }, n) => (
                  <li key={item.id} className="flex items-center gap-3 rounded-2xl bg-white/[0.05] px-3.5 py-2.5 ring-1 ring-white/10 backdrop-blur">
                    <span className="w-5 shrink-0 font-display text-2xl font-semibold leading-none text-white/25 tabular-nums">{n + 1}</span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-white">{item.title}</p>
                      <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-white/55">
                        <span className={cx("rounded-full px-1.5 py-px font-bold uppercase tracking-wider", reason === "lejárt" || reason === "ma" ? "bg-rose-500/90 text-white" : "bg-white/10 text-white/80")}>
                          {reason}
                        </span>
                        {kidDots(item.kidIds, kids)}
                        {item.amount != null && <span className="font-semibold text-white/80">{formatHuf(item.amount, item.currency ?? "HUF")}</span>}
                      </p>
                    </div>
                    {item.type !== "event" && item.type !== "assessment" && (
                      <div className="shrink-0 rounded-full bg-white/90 p-0.5">
                        <DoneCheckbox id={item.id} done={false} label={item.title} tone={item.type === "payment" || item.type === "bill" ? "money" : "default"} />
                      </div>
                    )}
                  </li>
                ))}
              </ol>
            ) : (
              <p className="rounded-2xl bg-white/[0.04] px-4 py-3 text-sm text-white/60 ring-1 ring-white/10">Ma nincs sürgős tennivaló – élvezzétek a napot.</p>
            )}
            <Link href="/teendok" className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-white/55 hover:text-white">
              Összes teendő <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>

        {/* one lane per child */}
        {lanes.length > 0 && (
          <div className="mt-8 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {lanes.map((l) => (
              <div key={l.kid.id} className="relative overflow-hidden rounded-2xl bg-white/[0.05] p-4 ring-1 ring-white/10 backdrop-blur">
                <span className={cx("absolute inset-x-0 top-0 h-1", KID_STYLES[l.kid.color].band)} />
                <p className="flex items-center gap-2 font-display text-lg font-semibold">
                  <span className={cx("h-2.5 w-2.5 rounded-full", KID_STYLES[l.kid.color].dot)} />
                  {l.kid.name}
                  {l.kid.className && <span className="font-sans text-xs font-normal text-white/45">{l.kid.className}</span>}
                </p>
                <LaneRow label="Ma">{l.today.length ? l.today.map((i) => i.title).join(" · ") : <span className="text-white/45">semmi különös</span>}</LaneRow>
                <LaneRow label={bagLabel} icon={<Backpack className="h-3 w-3" />}>
                  {l.bag.length ? l.bag.map((i) => i.title).join(" · ") : <span className="text-white/45">nincs extra</span>}
                </LaneRow>
                <LaneRow label="Következő számonkérés" icon={<NotebookPen className="h-3 w-3" />}>
                  {l.nextExam ? (
                    <>
                      <span className="font-medium text-white">{(ASSESSMENT_KIND[l.nextExam.assessmentKind ?? "egyeb"] ?? ASSESSMENT_KIND.egyeb).label}</span> · {l.nextExam.subject ?? l.nextExam.title} ·{" "}
                      {l.nextExam.datePrecision === "exact" ? huRelative(l.nextExam.date!, today) : `${huDate(l.nextExam.date!)}–${l.nextExam.endDate ? huDate(l.nextExam.endDate) : ""} között`}
                    </>
                  ) : (
                    <span className="text-white/45">nincs kiírva</span>
                  )}
                </LaneRow>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

function SectionLabel({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) {
  return <p className="mb-3 inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.22em] text-white/55">{icon}{children}</p>;
}

function NowLine({ now }: { now: string }) {
  return (
    <div className="relative my-2 flex items-center gap-2" aria-label={`Most: ${now}`}>
      <span className="absolute -left-[25px] h-3.5 w-3.5 rounded-full bg-rose-400 shadow-[0_0_18px_4px_rgba(251,113,133,0.6)]" />
      <span className="rounded-full bg-rose-500 px-2 py-px text-[10px] font-bold uppercase tracking-wider">most · {now}</span>
      <span className="h-px flex-1 bg-gradient-to-r from-rose-400/80 to-transparent" />
    </div>
  );
}

function Stat({ icon, label, value, href, highlight }: { icon: React.ReactNode; label: string; value: string; href?: string; highlight?: boolean }) {
  const body = (
    <div
      className={cx(
        "h-full rounded-2xl px-3.5 py-3 ring-1 backdrop-blur transition-colors",
        highlight ? "bg-amber-300/15 ring-amber-200/30 hover:bg-amber-300/25" : "bg-white/[0.06] ring-white/10",
        href && !highlight && "hover:bg-white/[0.1]",
      )}
    >
      <p className="flex items-center gap-1.5 text-[11px] text-white/55">
        {icon}
        <span className="truncate">{label}</span>
      </p>
      <p className={cx("mt-1 font-display text-2xl font-semibold tabular-nums", highlight && "text-amber-100")}>{value}</p>
    </div>
  );
  if (!href) return body;
  // in-page anchors must be plain links so the browser fires "hashchange" (opens the deck)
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

function LaneRow({ label, icon, children }: { label: string; icon?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="mt-2.5">
      <p className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-white/45">
        {icon}
        {label}
      </p>
      <p className="mt-0.5 text-sm leading-snug text-white/85">{children}</p>
    </div>
  );
}
