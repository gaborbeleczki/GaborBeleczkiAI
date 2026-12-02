import Link from "next/link";
import { ChevronLeft, ChevronRight, ExternalLink } from "lucide-react";
import { EmptyState } from "@/components/ui/primitives";
import { Icon } from "@/components/icons/pastel";
import { StructureBar, IntensityLegend } from "@/components/training/Structure";
import { LongRunChart, VolumeChart } from "@/components/training/charts";
import { WorkoutDoneButton } from "@/components/training/client";
import { pageContext } from "@/lib/page-context";
import { getTraining } from "@/lib/training/store";
import { INTENSITY, KIND, type Workout } from "@/lib/training/types";
import {
  actualKmByWeek,
  clampWeek,
  daysUntil,
  formatPace,
  isRun,
  phaseOf,
  plannedKmByWeek,
  weekOf,
  weekStart,
  workoutStatus,
  workoutsInWeek,
  STATUS,
} from "@/lib/training/plan";
import { addDaysISO, huDate, huWeekday, todayISO } from "@/lib/time";
import { cx } from "@/lib/ui";

export const metadata = { title: "Edzésterv" };

const DAY: Record<Workout["day"], string> = { tue: "Kedd", thu: "Csütörtök", sun: "Vasárnap" };

export default async function TrainingPage({ searchParams }: { searchParams: Promise<{ het?: string }> }) {
  const sp = await searchParams;
  await pageContext();
  const { plan, activities, done } = await getTraining();
  const today = todayISO();
  if (!plan) {
    return (
      <EmptyState icon={<Icon name="runner" className="h-8 w-8" />} title="Még nincs betöltve edzésterv">
        Az edzésterv a dokumentumodból kerül ide; kérd meg Claude-ot a betöltésre.
      </EmptyState>
    );
  }

  const curWeek = clampWeek(plan, weekOf(plan, today));
  const week = clampWeek(plan, Number(sp.het) || curWeek);
  const phase = phaseOf(plan, week);
  const ws = workoutsInWeek(plan, week);
  const from = weekStart(plan, week);
  const to = addDaysISO(from, 6);
  const planned = plannedKmByWeek(plan);
  const actual = actualKmByWeek(plan, activities);
  const toRace = daysUntil(plan.race.date, today);
  const runs = activities.filter(isRun);
  const totalKm = Math.round(runs.filter((a) => a.date >= plan.start).reduce((s, a) => s + a.km, 0));
  const past = plan.workouts.filter((w) => w.date < today);
  const doneCount = past.filter((w) => workoutStatus(w, activities, done, today).status === "done").length;
  const longest = Math.round(runs.reduce((m, a) => Math.max(m, a.km), 0) * 10) / 10;
  const weekRuns = runs.filter((a) => a.date >= from && a.date <= to);
  const matched = new Set(ws.map((w) => workoutStatus(w, activities, done, today).run?.id).filter(Boolean));
  const extras = weekRuns.filter((a) => !matched.has(a.id));
  const longRuns = plan.workouts
    .filter((w) => w.day === "sun")
    .map((w) => {
      const r = runs.filter((a) => a.date === w.date || a.date === addDaysISO(w.date, -1)).sort((a, b) => b.km - a.km)[0];
      return { week: w.week, planned: w.km, actual: r && w.date <= today ? Math.round(r.km * 10) / 10 : null, date: w.date };
    });
  const progress = Math.min(1, (curWeek - 1 + (daysUntil(weekStart(plan, curWeek), today) + 1) / 7) / plan.weeks);

  return (
    <div className="rise space-y-6">
      {/* hero: countdown, goal, phase timeline */}
      <section className="glass-pane relative overflow-hidden rounded-[32px] bg-gradient-to-br from-orange-100/70 via-rose-50/50 to-sky-100/70 p-5 sm:p-8">
        <div aria-hidden className="float-a pointer-events-none absolute -right-16 -top-20 h-64 w-64 rounded-full bg-orange-200/60 blur-3xl" />
        <div className="relative grid items-center gap-6 md:grid-cols-[minmax(0,1fr)_auto]">
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-orange-600">Edzésterv · {plan.name}</p>
            <h1 className="mt-2 font-display text-4xl font-semibold leading-tight tracking-tight text-stone-900 sm:text-5xl">{plan.race.name}</h1>
            <p className="mt-2 text-stone-600">
              {huDate(plan.race.date, { long: true })} · cél <b className="text-stone-800">{plan.goal.time}</b> · {plan.goal.pace}/km
            </p>
            <div className="mt-4 grid grid-cols-3 gap-2 sm:max-w-md">
              <Mini label="lefutva a terv óta" value={`${totalKm.toLocaleString("hu-HU")} km`} />
              <Mini label="teljesített edzés" value={`${doneCount}/${past.length}`} />
              <Mini label="leghosszabb" value={`${longest.toLocaleString("hu-HU")} km`} />
            </div>
          </div>
          <Countdown days={toRace} progress={progress} week={curWeek} weeks={plan.weeks} />
        </div>
        {/* phases */}
        <div className="relative mt-6">
          <div className="flex gap-[2px]">
            {plan.phases.map((p) => (
              <div key={p.n} className="min-w-0" style={{ width: `${((p.to - p.from + 1) / plan.weeks) * 100}%` }}>
                <div className={cx("h-2.5 rounded-full", p.n === phaseOf(plan, curWeek).n ? "bg-orange-400" : p.to < curWeek ? "bg-orange-200" : "bg-white/70")} />
                <p className="mt-1 truncate text-[10px] font-semibold text-stone-500">{p.name}</p>
              </div>
            ))}
          </div>
          <span className="absolute -top-1 h-4.5 w-1 rounded-full bg-stone-800" style={{ left: `calc(${progress * 100}% - 2px)` }} aria-label="Most" />
        </div>
      </section>

      {/* week navigator */}
      <section className="glass rounded-[28px] p-4 sm:p-5">
        <div className="flex items-center justify-between gap-2">
          <Link href={`/edzes?het=${week - 1}`} aria-disabled={week <= 1} className={cx("grid h-11 w-11 place-items-center rounded-full glass-strong", week <= 1 && "pointer-events-none opacity-30")} aria-label="Előző hét">
            <ChevronLeft className="h-5 w-5" />
          </Link>
          <div className="text-center">
            <p className="font-display text-xl font-semibold">
              {week}. hét {week === curWeek && <span className="text-orange-600">· ez a hét</span>}
            </p>
            <p className="text-xs text-stone-500">
              {huDate(from)} – {huDate(to)} · {phase.name}
              {ws[0]?.recoveryWeek ? " · regeneráló hét" : ""} · {planned[week - 1]} km terv · {actual[week - 1]} km futva
            </p>
          </div>
          <Link href={`/edzes?het=${week + 1}`} aria-disabled={week >= plan.weeks} className={cx("grid h-11 w-11 place-items-center rounded-full glass-strong", week >= plan.weeks && "pointer-events-none opacity-30")} aria-label="Következő hét">
            <ChevronRight className="h-5 w-5" />
          </Link>
        </div>
        {/* quick week picker */}
        <div className="-mx-1 mt-3 flex gap-1 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {planned.map((p, i) => {
            const n = i + 1;
            const ratio = p ? Math.min(1, (actual[i] ?? 0) / p) : 0;
            return (
              <Link
                key={n}
                href={`/edzes?het=${n}`}
                className={cx(
                  "relative grid h-9 w-9 shrink-0 place-items-center overflow-hidden rounded-xl text-xs font-semibold tabular-nums",
                  n === week ? "bg-stone-900 text-white" : "bg-white/70 text-stone-600 ring-1 ring-white",
                )}
                aria-label={`${n}. hét`}
              >
                {n < curWeek && n !== week && <span className="absolute inset-x-0 bottom-0 bg-sky-200" style={{ height: `${ratio * 100}%` }} aria-hidden />}
                <span className="relative">{n}</span>
                {n === curWeek && n !== week && <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-orange-500" />}
              </Link>
            );
          })}
        </div>

        <div className="mt-4 grid gap-3 md:grid-cols-3">
          {ws.map((w) => {
            const st = workoutStatus(w, activities, done, today);
            const k = KIND[w.kind];
            return (
              <article key={w.date} className={cx("stagger flex flex-col rounded-2xl glass-strong p-3.5", w.date === today && "ring-2 ring-orange-300")}>
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-stone-500">
                    {DAY[w.day]} · {huDate(w.date)}
                  </p>
                  <span className={cx("rounded-full px-2 py-0.5 text-[10px] font-bold uppercase", STATUS[st.status].cls)}>{STATUS[st.status].label}</span>
                </div>
                <Link href={`/edzes/${w.date}`} className="mt-2 flex items-center gap-2.5">
                  <span className={cx("grid h-10 w-10 shrink-0 place-items-center rounded-xl", k.tint)}>
                    <Icon name={k.icon} className="h-7 w-7" />
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate font-display text-base font-semibold leading-tight text-stone-900">{w.title}</span>
                    <span className="text-xs text-stone-500">
                      {k.label} · {w.km.toLocaleString("hu-HU")} km
                    </span>
                  </span>
                </Link>
                <StructureBar segments={w.segments} className="mt-3" />
                <p className="mt-2 text-[11px] leading-snug text-stone-600">{w.pace}</p>
                {w.extra && <p className="mt-1 text-[11px] text-stone-500">+ {w.extra}</p>}
                {st.run && (
                  <p className="mt-2 text-[11px] font-medium text-emerald-700">
                    Strava {huDate(st.run.date)}: {st.run.km.toLocaleString("hu-HU")} km · {formatPace(st.run.paceSec)}/km
                  </p>
                )}
                <div className="mt-auto flex items-center gap-2 pt-3">
                  {w.date <= today && <WorkoutDoneButton date={w.date} done={st.status === "done"} compact />}
                  <Link href={`/edzes/${w.date}`} className="ml-auto inline-flex h-9 items-center gap-1 rounded-full px-3 text-xs font-semibold text-stone-600 hover:bg-white">
                    Részletek <ChevronRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </article>
            );
          })}
        </div>
        {extras.length > 0 && (
          <p className="mt-3 text-xs text-stone-500">
            Extra futás ezen a héten:{" "}
            {extras.map((a) => `${huWeekday(a.date).slice(0, 3)} ${a.km.toLocaleString("hu-HU")} km`).join(" · ")}
          </p>
        )}
        <div className="mt-3">
          <IntensityLegend />
        </div>
      </section>

      {/* charts */}
      <section className="grid gap-6 lg:grid-cols-2">
        <div className="glass rounded-[28px] p-4 sm:p-5">
          <h2 className="font-display text-lg font-semibold">Heti terjedelem</h2>
          <p className="mb-2 text-xs text-stone-500">Koppints egy hétre a megnyitásához.</p>
          <VolumeChart planned={planned} actual={actual} current={curWeek} phases={plan.phases} />
        </div>
        <div className="glass rounded-[28px] p-4 sm:p-5">
          <h2 className="font-display text-lg font-semibold">Hosszú futások</h2>
          <p className="mb-2 text-xs text-stone-500">Vasárnapi terv és amit valóban lefutottál.</p>
          <LongRunChart points={longRuns} />
        </div>
      </section>

      {/* explore */}
      <section className="glass rounded-[28px] p-4 sm:p-5">
        <h2 className="font-display text-lg font-semibold">Tempózónák</h2>
        <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
          {plan.zones.map((z) => (
            <div key={z.intensity} className="rounded-2xl glass-strong p-3">
              <span className="block h-2 w-10 rounded-full" style={{ background: INTENSITY[z.intensity].color }} />
              <p className="mt-2 text-sm font-semibold leading-tight text-stone-800">{z.name}</p>
              <p className="mt-1 font-display text-xl font-semibold tabular-nums">{z.pace}</p>
              <p className="text-[11px] text-stone-500">{z.hr} HRmax</p>
              <p className="mt-1 text-[11px] leading-snug text-stone-600">{z.purpose}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="grid gap-6 lg:grid-cols-2">
        <div className="glass rounded-[28px] p-4 sm:p-5">
          <h2 className="font-display text-lg font-semibold">Frissítés edzésen</h2>
          <ul className="mt-3 space-y-2">
            {plan.fueling.map((f, i) => {
              const cur = i + 1 === phaseOf(plan, curWeek).n;
              return (
                <li key={f.phase} className={cx("grid grid-cols-[1fr_auto] items-center gap-2 rounded-2xl px-3 py-2", cur ? "bg-orange-50 ring-1 ring-orange-200" : "glass-strong")}>
                  <span className="text-sm font-medium text-stone-700">
                    {f.phase}
                    {cur && <span className="ml-1 text-[10px] font-bold uppercase text-orange-600">most</span>}
                    <span className="block text-[11px] font-normal text-stone-500">
                      {f.fluid} · nátrium {f.sodium}
                    </span>
                  </span>
                  <span className="font-display text-lg font-semibold tabular-nums">{f.carbs}</span>
                </li>
              );
            })}
          </ul>
        </div>
        <div className="glass rounded-[28px] p-4 sm:p-5">
          <h2 className="font-display text-lg font-semibold">Verseny-stratégia</h2>
          <div className="mt-3 flex h-7 w-full gap-[2px]" role="img" aria-label="A verseny három szakasza">
            {plan.raceStrategy.map((r, i) => (
              <div key={r.title} className="flex items-center overflow-hidden rounded-[4px] px-1.5" style={{ width: `${((r.to - r.from) / 42.195) * 100}%`, background: INTENSITY[(i === 1 ? 3 : i === 0 ? 2 : 4) as 2 | 3 | 4].color }}>
                {(r.to - r.from) / 42.195 > 0.12 && <span className="truncate text-[11px] font-semibold text-white">{r.from}–{Math.round(r.to)} km</span>}
              </div>
            ))}
          </div>
          <ol className="mt-3 space-y-2">
            {plan.raceStrategy.map((r) => (
              <li key={r.title} className="text-sm">
                <span className="font-semibold text-stone-800">
                  {r.from}–{Math.round(r.to * 10) / 10} km · {r.title}
                </span>
                <span className="block text-[13px] text-stone-600">{r.text}</span>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="glass rounded-[28px] p-4 sm:p-5">
        <h2 className="font-display text-lg font-semibold">Erősítés (csütörtök délután)</h2>
        <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {plan.strength.map((s) => (
            <div key={s.name} className="rounded-2xl glass-strong p-3">
              <p className="font-semibold text-stone-800">{s.name}</p>
              <p className="mt-0.5 font-display text-lg font-semibold tabular-nums">{s.sets}</p>
              <p className="text-[11px] text-stone-500">
                {s.load} · pihenő {s.rest}
              </p>
              <p className="mt-1 text-[12px] leading-snug text-stone-600">{s.why}</p>
            </div>
          ))}
        </div>
        {plan.docUrl && (
          <a href={plan.docUrl} target="_blank" rel="noreferrer" className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-stone-600 hover:text-stone-900">
            <ExternalLink className="h-4 w-4" /> A teljes terv dokumentuma
          </a>
        )}
      </section>
    </div>
  );
}

function Mini({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl bg-white/70 px-3 py-2 ring-1 ring-white">
      <p className="whitespace-nowrap font-display text-base font-semibold leading-tight tabular-nums text-stone-900 sm:text-lg">{value}</p>
      <p className="text-[10px] leading-tight text-stone-500">{label}</p>
    </div>
  );
}

/** Days to race inside a ring that fills as the plan progresses. */
function Countdown({ days, progress, week, weeks }: { days: number; progress: number; week: number; weeks: number }) {
  const r = 62;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative mx-auto grid h-32 w-32 place-items-center sm:h-40 sm:w-40">
      <svg viewBox="0 0 150 150" className="absolute inset-0 h-full w-full -rotate-90" aria-hidden>
        <circle cx="75" cy="75" r={r} fill="none" stroke="rgba(255,255,255,0.75)" strokeWidth="11" />
        <circle cx="75" cy="75" r={r} fill="none" stroke="#f47230" strokeWidth="11" strokeLinecap="round" strokeDasharray={`${c * progress} ${c}`} className="ring-draw" />
      </svg>
      <div className="text-center">
        <p className="font-display text-4xl font-semibold leading-none tabular-nums text-stone-900 sm:text-5xl">{Math.max(0, days)}</p>
        <p className="mt-1 text-xs font-semibold text-stone-500">nap a rajtig</p>
        <p className="text-[11px] text-stone-400">
          {Math.min(week, weeks)}/{weeks}. hét
        </p>
      </div>
    </div>
  );
}
