import Link from "next/link";
import { ChevronLeft, ChevronRight, ExternalLink } from "lucide-react";
import { EmptyState } from "@/components/ui/primitives";
import { Icon } from "@/components/icons/pastel";
import { IntensityLegend } from "@/components/training/Structure";
import { LongRunChart, VolumeChart } from "@/components/training/charts";
import { SessionRow } from "@/components/training/Session";
import { pageContext } from "@/lib/page-context";
import { getTraining } from "@/lib/training/store";
import { INTENSITY } from "@/lib/training/types";
import {
  actualKmByWeek,
  blockOf,
  clampWeek,
  daysUntil,
  isRun,
  phaseOf,
  plannedKmByWeek,
  weekOf,
  weekStart,
  workoutStatus,
  workoutsInWeek,
} from "@/lib/training/plan";
import { addDaysISO, huDate, huWeekday, todayISO } from "@/lib/time";
import { cx } from "@/lib/ui";

export const metadata = { title: "Edzésterv" };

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
  const pastRuns = plan.workouts.filter((w) => w.date < today && w.type === "run" && !w.optional);
  const doneCount = pastRuns.filter((w) => workoutStatus(plan, w, activities, done, today).status === "done").length;
  const longest = Math.round(runs.reduce((m, a) => Math.max(m, a.km), 0) * 10) / 10;
  const weekRuns = runs.filter((a) => a.date >= from && a.date <= to);
  const statuses = new Map(ws.map((w) => [w.id, workoutStatus(plan, w, activities, done, today)]));
  const matched = new Set([...statuses.values()].flatMap((st) => st.acts.map((a) => a.id)));
  const extras = weekRuns.filter((a) => !matched.has(a.id));
  const longRuns = plan.workouts
    .filter((w) => w.day === "sun" && w.type === "run" && w.km >= 16)
    .map((w) => {
      const st = workoutStatus(plan, w, activities, done, today);
      return { week: w.week, planned: w.km, actual: st.acts.length && w.date <= today ? st.km : null, date: w.date };
    });
  const days = Array.from({ length: 7 }, (_, i) => addDaysISO(from, i));
  const block = blockOf(plan, curWeek);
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
              <Mini label="futóedzés kész" value={`${doneCount}/${pastRuns.length}`} />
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
              {ws[0]?.recoveryWeek ? " · könnyített hét" : ""} · {planned[week - 1]} km terv · {actual[week - 1]} km futva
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

        <ol className="mt-4 space-y-2">
          {days.map((d) => {
            const list = ws.filter((w) => w.date === d);
            const isToday = d === today;
            return (
              <li key={d} className={cx("grid grid-cols-[3.25rem_minmax(0,1fr)] gap-2 rounded-2xl p-1.5 sm:grid-cols-[4.5rem_minmax(0,1fr)] sm:gap-3", isToday && "bg-orange-50/70 ring-2 ring-orange-200")}>
                <div className="pt-2 text-center">
                  <p className={cx("text-[11px] font-bold uppercase tracking-[0.1em]", isToday ? "text-orange-600" : "text-stone-500")}>{huWeekday(d).slice(0, 3)}</p>
                  <p className="font-display text-lg font-semibold leading-tight tabular-nums text-stone-800">{Number(d.slice(8))}.</p>
                  {isToday && <p className="text-[10px] font-bold uppercase text-orange-600">ma</p>}
                </div>
                {list.length ? (
                  <div className="min-w-0 space-y-1.5">
                    {list.map((w) => {
                      const st = statuses.get(w.id)!;
                      return <SessionRow key={w.id} w={w} status={st.status} acts={st.acts} km={st.km} today={today} className="stagger" />;
                    })}
                  </div>
                ) : (
                  <p className="self-center rounded-2xl border border-dashed border-stone-300/70 px-3 py-2.5 text-sm text-stone-400">Pihenőnap</p>
                )}
              </li>
            );
          })}
        </ol>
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
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-display text-lg font-semibold">Tempózónák</h2>
          {plan.blocks && (
            <p className="text-xs text-stone-500">
              most: {block}. blokk · VDOT {plan.blocks.find((b) => b.n === block)?.vdot} · a tempók minden felmérő után lépnek
            </p>
          )}
        </div>
        {plan.blocks && (
          <div className="mt-2 flex gap-[2px]" role="img" aria-label="Tempóblokkok a terv hetei mentén">
            {plan.blocks.map((b) => (
              <div key={b.n} className="min-w-0" style={{ width: `${((b.to - b.from + 1) / plan.weeks) * 100}%` }}>
                <div className={cx("h-2 rounded-full", b.n === block ? "bg-sky-600" : b.n < block ? "bg-sky-200" : "bg-white/70")} />
                <p className="mt-0.5 truncate text-[10px] font-semibold text-stone-500">
                  {b.from}–{b.to}. hét · VDOT {b.vdot}
                </p>
              </div>
            ))}
          </div>
        )}
        <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {plan.zones.map((z) => (
            <div key={z.name} className="rounded-2xl glass-strong p-3">
              <span className="block h-2 w-10 rounded-full" style={{ background: INTENSITY[z.intensity].color }} />
              <p className="mt-2 text-sm font-semibold leading-tight text-stone-800">{z.name}</p>
              <p className="mt-1 font-display text-xl font-semibold tabular-nums">{z.paces?.[block - 1] ?? z.pace}</p>
              {z.hr && <p className="text-[11px] text-stone-500">pulzus {z.hr}</p>}
              <p className="mt-1 text-[11px] leading-snug text-stone-600">{z.purpose}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="grid gap-6 lg:grid-cols-2">
        <div className="glass rounded-[28px] p-4 sm:p-5">
          <h2 className="font-display text-lg font-semibold">Frissítés és táplálkozás</h2>
          <p className="mt-0.5 text-xs text-stone-500">Szénhidrát óránként a hosszú futásokon – a bélrendszer is edzhető.</p>
          <ol className="mt-3 space-y-2">
            {plan.fueling.map((f, i) => {
              const nextFrom = plan.fueling[i + 1]?.from;
              const cur = (!f.from || f.from <= today) && (!nextFrom || nextFrom > today);
              return (
                <li key={f.phase} className={cx("grid grid-cols-[1fr_auto] items-center gap-2 rounded-2xl px-3 py-2", cur ? "bg-orange-50 ring-1 ring-orange-200" : "glass-strong")}>
                  <span className="text-sm font-medium text-stone-700">
                    {f.phase}
                    {cur && <span className="ml-1 text-[10px] font-bold uppercase text-orange-600">most</span>}
                    <span className="block text-[11px] font-normal text-stone-500">{f.note ?? [f.fluid, f.sodium && `nátrium ${f.sodium}`].filter(Boolean).join(" · ")}</span>
                  </span>
                  <span className="font-display text-lg font-semibold tabular-nums">{f.carbs}</span>
                </li>
              );
            })}
          </ol>
          {plan.nutrition && plan.nutrition.length > 0 && (
            <>
              <h3 className="mt-4 text-xs font-bold uppercase tracking-[0.12em] text-stone-500">Napi szénhidrát</h3>
              <ul className="mt-2 divide-y divide-white/70">
                {plan.nutrition.map((n) => (
                  <li key={n.days} className="flex items-center justify-between gap-3 py-1.5 text-sm">
                    <span className="min-w-0">
                      <span className="font-medium text-stone-700">{n.days}</span>
                      <span className="block text-[11px] text-stone-500">{n.what}</span>
                    </span>
                    <span className="shrink-0 font-display font-semibold tabular-nums text-stone-800">{n.carbs}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
        <div className="glass rounded-[28px] p-4 sm:p-5">
          <h2 className="font-display text-lg font-semibold">Verseny-stratégia</h2>
          <div className="mt-3 flex h-7 w-full gap-[2px]" role="img" aria-label="A verseny három szakasza">
            {plan.raceStrategy.map((r, i) => (
              <div key={r.title} className="flex items-center overflow-hidden rounded-[4px] px-1.5" style={{ width: `${((r.to - r.from) / 42.195) * 100}%`, background: INTENSITY[([2, 3, 3, 4][i] ?? 4) as 2 | 3 | 4].color }}>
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
          {plan.tiers && plan.tiers.length > 0 && (
            <>
              <h3 className="mt-4 text-xs font-bold uppercase tracking-[0.12em] text-stone-500">Célszint – a félmaraton dönti el</h3>
              <div className="mt-2 overflow-hidden rounded-2xl ring-1 ring-white">
                <table className="w-full text-left text-sm">
                  <thead className="bg-white/70 text-[11px] uppercase tracking-wide text-stone-500">
                    <tr>
                      <th className="px-3 py-1.5 font-semibold">Szint</th>
                      <th className="px-3 py-1.5 font-semibold">Félmaraton</th>
                      <th className="px-3 py-1.5 font-semibold">Maraton</th>
                      <th className="px-3 py-1.5 text-right font-semibold">Tempó</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/70 bg-white/40 tabular-nums">
                    {plan.tiers.map((t) => (
                      <tr key={t.tier}>
                        <td className="px-3 py-1.5 font-display font-semibold">{t.tier}</td>
                        <td className="px-3 py-1.5">{t.half}</td>
                        <td className="px-3 py-1.5">{t.goal}</td>
                        <td className="px-3 py-1.5 text-right font-mono text-xs">{t.pace}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </section>

      <section className="glass rounded-[28px] p-4 sm:p-5">
        <h2 className="font-display text-lg font-semibold">Erősítés (hétfő és szerda)</h2>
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
        {plan.rules && plan.rules.length > 0 && (
          <>
            <h3 className="mt-5 text-xs font-bold uppercase tracking-[0.12em] text-stone-500">Piros vonalak</h3>
            <ul className="mt-2 grid gap-2 sm:grid-cols-2">
              {plan.rules.map((r) => (
                <li key={r.title} className="rounded-2xl bg-rose-50/70 px-3 py-2 text-[13px] text-stone-700 ring-1 ring-white">
                  <b className="font-semibold text-rose-700">{r.title}.</b> {r.text}
                </li>
              ))}
            </ul>
          </>
        )}
        {plan.source && <p className="mt-4 text-xs text-stone-400">Forrás: {plan.source}</p>}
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
