import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ChevronLeft, ChevronRight, Droplets, Wind } from "lucide-react";
import { Icon } from "@/components/icons/pastel";
import { StructureBar, IntensityLegend } from "@/components/training/Structure";
import { WorkoutDoneButton } from "@/components/training/client";
import { pageContext } from "@/lib/page-context";
import { getTraining } from "@/lib/training/store";
import { INTENSITY, KIND } from "@/lib/training/types";
import { STATUS, daysUntil, estimateSec, formatDuration, formatPace, paceSec, phaseOf, workoutStatus } from "@/lib/training/plan";
import { getForecast } from "@/lib/weather/forecast";
import { bestRunWindow } from "@/lib/weather/run-window";
import { describeWeather, weatherIconName } from "@/lib/weather/codes";
import { huDate, huRelative, huWeekday, isISODate, todayISO, toLocal } from "@/lib/time";
import { cx } from "@/lib/ui";

export const metadata = { title: "Edzés" };

export default async function WorkoutPage({ params }: { params: Promise<{ date: string }> }) {
  const { date } = await params;
  if (!isISODate(date)) notFound();
  await pageContext();
  const [{ plan, activities, done }, forecast] = await Promise.all([getTraining(), getForecast()]);
  if (!plan) notFound();
  const i = plan.workouts.findIndex((w) => w.date === date);
  if (i < 0) notFound();
  const w = plan.workouts[i];
  const prev = plan.workouts[i - 1];
  const next = plan.workouts[i + 1];
  const today = todayISO();
  const k = KIND[w.kind];
  const st = workoutStatus(w, activities, done, today);
  const phase = phaseOf(plan, w.week);
  const fuel = plan.fueling[phase.n - 1];
  const day = forecast?.days.find((d) => d.date === date);
  const win = day ? bestRunWindow(day, w.km > 20 ? 3 : 2, date === today ? `${toLocal().time.slice(0, 2)}:00` : undefined) : null;
  const total = w.segments.reduce((s, g) => s + g.km, 0);
  const main = w.segments.reduce((m, g) => (g.intensity > m.intensity ? g : m), w.segments[0]);
  const targetSec = paceSec(main?.pace ?? "") ?? null;
  const rel = huRelative(date, today);

  return (
    <div className="rise space-y-5">
      <div className="flex items-center justify-between gap-2">
        <Link href={`/edzes?het=${w.week}`} className="inline-flex h-10 items-center gap-1.5 rounded-full px-3 text-sm font-medium text-stone-600 glass-strong">
          <ArrowLeft className="h-4 w-4" /> {w.week}. hét
        </Link>
        <div className="flex gap-1">
          {prev && (
            <Link href={`/edzes/${prev.date}`} className="grid h-10 w-10 place-items-center rounded-full glass-strong" aria-label={`Előző edzés: ${prev.title}`}>
              <ChevronLeft className="h-5 w-5" />
            </Link>
          )}
          {next && (
            <Link href={`/edzes/${next.date}`} className="grid h-10 w-10 place-items-center rounded-full glass-strong" aria-label={`Következő edzés: ${next.title}`}>
              <ChevronRight className="h-5 w-5" />
            </Link>
          )}
        </div>
      </div>

      <section className="glass-pane relative overflow-hidden rounded-[32px] bg-gradient-to-br from-orange-100/70 via-white/40 to-sky-100/70 p-5 sm:p-7">
        <div className="flex flex-wrap items-start gap-4">
          <span className={cx("grid h-16 w-16 shrink-0 place-items-center rounded-3xl", k.tint)}>
            <Icon name={k.icon} className="icon-float h-11 w-11" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-orange-600">
              {rel === "ma" || rel === "holnap" || rel === "tegnap" ? `${rel} · ` : ""}
              {huWeekday(date)} · {huDate(date, { long: true })} · {w.week}. hét
            </p>
            <h1 className="mt-1 font-display text-3xl font-semibold leading-tight text-stone-900 sm:text-4xl">{w.title}</h1>
            <p className="mt-1 text-sm text-stone-600">
              {k.label} · {phase.name}
              {w.recoveryWeek ? " · regeneráló hét" : ""} · {daysUntil(plan.race.date, date)} nap a versenyig
            </p>
          </div>
          <span className={cx("rounded-full px-2.5 py-1 text-xs font-bold uppercase", STATUS[st.status].cls)}>{STATUS[st.status].label}</span>
        </div>

        <div className="mt-5 grid grid-cols-3 gap-2">
          <Big label="táv" value={`${total.toLocaleString("hu-HU")} km`} />
          <Big label="idő (becslés)" value={formatDuration(estimateSec(w))} />
          <Big label="fő tempó" value={main?.pace ? `${main.pace}/km` : "–"} />
        </div>

        <h2 className="mt-5 text-xs font-bold uppercase tracking-[0.14em] text-stone-500">Felépítés</h2>
        <StructureBar segments={w.segments} tall className="mt-2" />
        <ol className="mt-3 space-y-1.5">
          {w.segments.map((g, n) => (
            <li key={n} className="flex items-center gap-3 rounded-xl bg-white/60 px-3 py-2 ring-1 ring-white">
              <span className="h-3 w-3 shrink-0 rounded-[3px]" style={{ background: INTENSITY[g.intensity].color }} />
              <span className="min-w-0 flex-1 text-sm font-medium text-stone-800">{g.label}</span>
              <span className="text-xs text-stone-500">{INTENSITY[g.intensity].label}</span>
              <span className="w-16 text-right text-sm font-semibold tabular-nums">{g.km.toLocaleString("hu-HU")} km</span>
              <span className="w-14 text-right font-mono text-xs tabular-nums text-stone-600">{g.pace ?? ""}</span>
            </li>
          ))}
        </ol>
        <div className="mt-2">
          <IntensityLegend used={w.segments.map((g) => g.intensity)} />
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          {date <= today && <WorkoutDoneButton date={date} done={st.status === "done"} />}
          {w.extra && <span className="rounded-full bg-white/70 px-3 py-2 text-sm text-stone-700 ring-1 ring-white">+ {w.extra}</span>}
        </div>
      </section>

      <div className="grid gap-5 lg:grid-cols-2">
        {/* what actually happened */}
        <section className="glass rounded-[28px] p-4 sm:p-5">
          <h2 className="font-display text-lg font-semibold">Teljesítés</h2>
          {st.run ? (
            <>
              <p className="mt-1 text-sm text-stone-600">
                {st.run.name} · {huDate(st.run.date)} {st.run.time}
              </p>
              <div className="mt-3 grid grid-cols-3 gap-2">
                <Big label="lefutva" value={`${st.run.km.toLocaleString("hu-HU")} km`} />
                <Big label="átlagtempó" value={`${formatPace(st.run.paceSec)}/km`} />
                <Big label="relatív terhelés" value={st.run.effort != null ? String(st.run.effort) : "–"} />
              </div>
              <Meter label="Táv a tervhez képest" value={st.run.km} target={total} unit="km" />
              {targetSec && st.run.paceSec && (
                <p className="mt-2 text-xs text-stone-500">
                  Az átlagtempó a teljes futásra vonatkozik (bemelegítéssel); a fő szakasz célja {main.pace}/km.
                </p>
              )}
            </>
          ) : (
            <p className="mt-2 text-sm text-stone-500">{date > today ? "Még előtted áll." : "Ehhez a naphoz nincs Strava-futás; ha megvolt, pipáld ki."}</p>
          )}
        </section>

        {/* conditions + fuel */}
        <section className="glass rounded-[28px] p-4 sm:p-5">
          <h2 className="font-display text-lg font-semibold">Körülmények</h2>
          {day ? (
            <div className="mt-2 flex items-center gap-3">
              <Icon name={weatherIconName(describeWeather(day.code).kind)} className="h-12 w-12" />
              <div className="text-sm text-stone-700">
                <p className="font-semibold">
                  {describeWeather(day.code).label} · {Math.round(day.min)}° / {Math.round(day.max)}°
                </p>
                {win && (
                  <p className="text-stone-600">
                    Legjobb idősáv: <b>{win.from}–{win.to}</b> · {win.temp}° · <Droplets className="inline h-3 w-3 text-sky-600" /> {win.precipProb}% · <Wind className="inline h-3 w-3 text-teal-600" /> {win.wind} km/h
                  </p>
                )}
              </div>
            </div>
          ) : (
            <p className="mt-1 text-sm text-stone-500">Időjárás-előrejelzés 7 nappal előre érhető el.</p>
          )}
          {fuel && (
            <div className="mt-4 rounded-2xl bg-orange-50/80 px-3 py-2.5 ring-1 ring-white">
              <p className="text-xs font-bold uppercase tracking-[0.12em] text-orange-600">Frissítés · {fuel.phase}</p>
              <p className="mt-1 text-sm text-stone-700">
                <b>{fuel.carbs}</b> szénhidrát · {fuel.fluid} folyadék · nátrium {fuel.sodium}
              </p>
            </div>
          )}
          <p className="mt-4 text-xs text-stone-500">
            Pihenő: {w.rest}
            <br />
            Eredeti leírás: <i>{w.original}</i>
          </p>
        </section>
      </div>
    </div>
  );
}

function Big({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl bg-white/70 px-3 py-2 ring-1 ring-white">
      <p className="font-display text-xl font-semibold leading-tight tabular-nums text-stone-900">{value}</p>
      <p className="text-[11px] text-stone-500">{label}</p>
    </div>
  );
}

/** Done vs planned distance as a meter (one value against its target). */
function Meter({ label, value, target, unit }: { label: string; value: number; target: number; unit: string }) {
  const pct = Math.min(1, value / (target || 1));
  return (
    <div className="mt-3">
      <p className="flex justify-between text-xs text-stone-600">
        <span>{label}</span>
        <span className="tabular-nums">
          {value.toLocaleString("hu-HU")} / {target.toLocaleString("hu-HU")} {unit}
        </span>
      </p>
      <div className="mt-1 h-2 overflow-hidden rounded-full bg-white/80 ring-1 ring-white">
        <div className={cx("h-full rounded-full", pct >= 0.75 ? "bg-emerald-500" : "bg-amber-400")} style={{ width: `${pct * 100}%` }} />
      </div>
    </div>
  );
}
