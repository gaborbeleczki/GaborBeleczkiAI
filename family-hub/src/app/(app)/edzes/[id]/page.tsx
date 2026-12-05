import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ChevronLeft, ChevronRight, Droplets, Wind } from "lucide-react";
import { Icon } from "@/components/icons/pastel";
import { StructureBar, IntensityLegend } from "@/components/training/Structure";
import { WorkoutDoneButton } from "@/components/training/client";
import { loggedLine } from "@/components/training/Session";
import { pageContext } from "@/lib/page-context";
import { getTraining } from "@/lib/training/store";
import { INTENSITY, KIND } from "@/lib/training/types";
import { STATUS, blockOf, daysUntil, estimateSec, formatDuration, formatPace, isWorkoutId, paceSec, phaseOf, sessionsOn, workoutById, workoutStatus } from "@/lib/training/plan";
import { getForecast } from "@/lib/weather/forecast";
import { bestRunWindow } from "@/lib/weather/run-window";
import { describeWeather, weatherIconName } from "@/lib/weather/codes";
import { huDate, huRelative, huWeekday, todayISO, toLocal } from "@/lib/time";
import { cx } from "@/lib/ui";

export const metadata = { title: "Edzés" };

export default async function WorkoutPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isWorkoutId(id)) notFound();
  await pageContext();
  const [{ plan, activities, done }, forecast] = await Promise.all([getTraining(), getForecast()]);
  if (!plan) notFound();
  const i = plan.workouts.findIndex((w) => w.id === id);
  const w = workoutById(plan, id);
  if (!w) notFound();
  const prev = plan.workouts[i - 1];
  const next = plan.workouts[i + 1];
  const date = w.date;
  const today = todayISO();
  const k = KIND[w.kind];
  const st = workoutStatus(plan, w, activities, done, today);
  const phase = phaseOf(plan, w.week);
  const fuel = w.type === "run" && w.km >= 20 ? [...plan.fueling].reverse().find((f) => !f.from || f.from <= date) : undefined;
  const day = forecast?.days.find((d) => d.date === date);
  const win = day && w.type === "run" ? bestRunWindow(day, w.km > 20 ? 3 : 2, date === today ? `${toLocal().time.slice(0, 2)}:00` : undefined) : null;
  const isRun = w.type === "run";
  const total = Math.round(w.segments.reduce((s, g) => s + g.km, 0) * 10) / 10;
  // the main part: the hardest effort, and of those the longest (a 10 km test, not the strides before it)
  const main = w.segments.length ? w.segments.reduce((m, g) => (g.intensity > m.intensity || (g.intensity === m.intensity && g.km > m.km) ? g : m), w.segments[0]) : null;
  const targetSec = paceSec(main?.pace ?? "") ?? null;
  const rel = huRelative(date, today);
  const sameDay = sessionsOn(plan, date).filter((o) => o.id !== w.id);
  const block = blockOf(plan, w.week);
  const vdot = plan.blocks?.find((b) => b.n === block)?.vdot;
  const logged = loggedLine(w, st.acts, st.km);
  const movingSec = st.acts.reduce((s, a) => s + a.movingSec, 0);

  return (
    <div className="rise space-y-5">
      <div className="flex items-center justify-between gap-2">
        <Link href={`/edzes?het=${w.week}`} className="inline-flex h-10 items-center gap-1.5 rounded-full px-3 text-sm font-medium text-stone-600 glass-strong">
          <ArrowLeft className="h-4 w-4" /> {w.week}. hét
        </Link>
        <div className="flex gap-1">
          {prev && (
            <Link href={`/edzes/${prev.id}`} className="grid h-10 w-10 place-items-center rounded-full glass-strong" aria-label={`Előző edzés: ${prev.title}`}>
              <ChevronLeft className="h-5 w-5" />
            </Link>
          )}
          {next && (
            <Link href={`/edzes/${next.id}`} className="grid h-10 w-10 place-items-center rounded-full glass-strong" aria-label={`Következő edzés: ${next.title}`}>
              <ChevronRight className="h-5 w-5" />
            </Link>
          )}
        </div>
      </div>

      <section className="glass-pane relative overflow-hidden rounded-[32px] bg-gradient-to-br from-orange-100/70 via-white/40 to-sky-100/70 p-5 sm:p-7">
        <div className="flex items-start gap-3 sm:gap-4">
          <span className={cx("grid h-12 w-12 shrink-0 place-items-center rounded-2xl sm:h-16 sm:w-16 sm:rounded-3xl", k.tint)}>
            <Icon name={k.icon} className="icon-float h-8 w-8 sm:h-11 sm:w-11" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-orange-600">
              {rel === "ma" || rel === "holnap" || rel === "tegnap" ? `${rel} · ` : ""}
              {huWeekday(date)}
              {w.day.endsWith("-pm") ? " este" : ""} · {huDate(date, { long: true })} · {w.week}. hét
            </p>
            <h1 className="mt-1 font-display text-[26px] font-semibold leading-tight text-stone-900 sm:text-4xl">{w.title}</h1>
            <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-stone-600">
              <span className={cx("rounded-full px-2 py-0.5 text-[10px] font-bold uppercase", STATUS[st.status].cls)}>{STATUS[st.status].label}</span>
              <span>
                {k.label} · {phase.name}
                {w.recoveryWeek ? " · könnyített hét" : ""} · {daysUntil(plan.race.date, date)} nap a versenyig
              </span>
              {w.key && <span className="rounded-full bg-orange-100 px-2 py-0.5 text-[10px] font-bold uppercase text-orange-700">kulcsedzés</span>}
              {w.optional && <span className="rounded-full bg-white/80 px-2 py-0.5 text-[10px] font-bold uppercase text-stone-500">opcionális</span>}
            </p>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-3 gap-2">
          {isRun ? (
            <>
              <Big label="táv" value={`${total.toLocaleString("hu-HU")} km`} />
              <Big label="idő (becslés)" value={formatDuration(estimateSec(w))} />
              <Big label="fő tempó" value={main?.pace ? `${main.pace}` : "teljes erő"} />
            </>
          ) : (
            <>
              <Big label="időtartam" value={formatDuration(estimateSec(w))} />
              <Big label={w.type === "strength" ? "gyakorlat" : "típus"} value={w.type === "strength" ? String(w.items?.length ?? 0) : k.label} />
              <Big label="pulzus" value={w.type === "xt" ? "125–150" : "–"} />
            </>
          )}
        </div>

        {w.purpose && <p className="mt-4 rounded-2xl bg-white/60 px-3 py-2 text-sm italic text-stone-700 ring-1 ring-white">„{w.purpose}”</p>}

        {isRun && w.segments.length > 0 && (
          <>
            <h2 className="mt-5 text-xs font-bold uppercase tracking-[0.14em] text-stone-500">Felépítés</h2>
            <StructureBar segments={w.segments} tall className="mt-2" />
            <ol className="mt-3 space-y-1.5">
              {w.segments.map((g, n) => (
                <li key={n} className="flex items-center gap-3 rounded-xl bg-white/60 px-3 py-2 ring-1 ring-white">
                  <span className="h-3 w-3 shrink-0 rounded-[3px]" style={{ background: INTENSITY[g.intensity].color }} />
                  <span className="min-w-0 flex-1 text-sm font-medium text-stone-800">{g.label}</span>
                  <span className="hidden text-xs text-stone-500 sm:inline">{INTENSITY[g.intensity].label}</span>
                  <span className="w-14 text-right text-sm font-semibold tabular-nums">{g.km.toLocaleString("hu-HU")} km</span>
                  <span className="w-[74px] text-right font-mono text-[11px] tabular-nums text-stone-600">{g.pace ?? ""}</span>
                </li>
              ))}
            </ol>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
              <IntensityLegend used={w.segments.map((g) => g.intensity)} />
              {vdot && <span className="text-[11px] text-stone-500">tempók: {block}. blokk · VDOT {vdot}</span>}
            </div>
          </>
        )}

        {w.items && w.items.length > 0 && (
          <>
            <h2 className="mt-5 text-xs font-bold uppercase tracking-[0.14em] text-stone-500">Gyakorlatok</h2>
            <ol className="mt-2 space-y-1.5">
              {w.items.map((it, n) => (
                <li key={n} className="grid grid-cols-[1.75rem_minmax(0,1fr)_auto] items-center gap-x-3 rounded-xl bg-white/60 px-3 py-2 ring-1 ring-white">
                  <span className="grid h-7 w-7 place-items-center rounded-lg bg-purple-50 text-xs font-bold text-purple-700">{n + 1}</span>
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-stone-800">{it.ex}</span>
                    <span className="block text-[11px] text-stone-500">
                      {it.load} · pihenő {it.rest}
                    </span>
                  </span>
                  <span className="font-display text-base font-semibold tabular-nums text-stone-800">
                    {it.sets} × {it.reps}
                  </span>
                </li>
              ))}
            </ol>
          </>
        )}

        <div className="mt-4 flex flex-wrap items-center gap-2">
          {date <= today && <WorkoutDoneButton id={w.id} done={st.status === "done"} />}
          {sameDay.map((o) => (
            <Link key={o.id} href={`/edzes/${o.id}`} className="inline-flex items-center gap-1.5 rounded-full bg-white/70 px-3 py-2 text-sm text-stone-700 ring-1 ring-white hover:bg-white">
              <Icon name={KIND[o.kind].icon} className="h-4 w-4" /> {o.day.endsWith("-pm") ? "Este" : "Aznap"}: {o.title}
            </Link>
          ))}
        </div>
      </section>

      <div className="grid gap-5 lg:grid-cols-2">
        {/* what actually happened */}
        <section className="glass rounded-[28px] p-4 sm:p-5">
          <h2 className="font-display text-lg font-semibold">Teljesítés</h2>
          {st.acts.length ? (
            <>
              <ul className="mt-1 space-y-0.5 text-sm text-stone-600">
                {st.acts.map((a) => (
                  <li key={a.id}>
                    {a.name} · {huDate(a.date)} {a.time}
                    {a.date !== date && <span className="text-amber-700"> (áttéve)</span>}
                    {a.km > 0 && ` · ${a.km.toLocaleString("hu-HU")} km`}
                  </li>
                ))}
              </ul>
              {isRun ? (
                <>
                  <div className="mt-3 grid grid-cols-3 gap-2">
                    <Big label="lefutva" value={`${st.km.toLocaleString("hu-HU")} km`} />
                    <Big label="átlagtempó" value={`${formatPace(st.km ? movingSec / st.km : null)}/km`} />
                    <Big label="relatív terhelés" value={st.acts.some((a) => a.effort != null) ? String(st.acts.reduce((s, a) => s + (a.effort ?? 0), 0)) : "–"} />
                  </div>
                  <Meter label="Táv a tervhez képest" value={st.km} target={total} unit="km" />
                  {targetSec && (
                    <p className="mt-2 text-xs text-stone-500">Az átlagtempó a teljes futásra vonatkozik (bemelegítéssel); a fő rész célja {main?.pace}/km.</p>
                  )}
                </>
              ) : (
                <p className="mt-2 text-sm font-medium text-emerald-700">✓ {logged}</p>
              )}
            </>
          ) : (
            <p className="mt-2 text-sm text-stone-500">
              {date > today
                ? "Még előtted áll."
                : isRun
                  ? "Ehhez az edzéshez nincs Strava-futás; ha megvolt, pipáld ki."
                  : "A Stravában nincs ilyen tevékenység erre a napra; ha megvolt, pipáld ki."}
            </p>
          )}
          {w.ifMissed && date <= today && st.status !== "done" && (
            <div className="mt-4 rounded-2xl bg-amber-50/80 px-3 py-2.5 ring-1 ring-white">
              <p className="text-xs font-bold uppercase tracking-[0.12em] text-amber-700">Ha kimaradt</p>
              <p className="mt-1 text-sm text-stone-700">{w.ifMissed}</p>
            </div>
          )}
        </section>

        {/* conditions + fuel + notes */}
        <section className="glass rounded-[28px] p-4 sm:p-5">
          <h2 className="font-display text-lg font-semibold">Körülmények és tudnivalók</h2>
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
            <p className="mt-1 text-sm text-stone-500">{date < today ? "Elmúlt nap." : "Időjárás-előrejelzés 7 nappal előre érhető el."}</p>
          )}
          {fuel && (
            <div className="mt-4 rounded-2xl bg-orange-50/80 px-3 py-2.5 ring-1 ring-white">
              <p className="text-xs font-bold uppercase tracking-[0.12em] text-orange-600">Frissítés · {fuel.phase}</p>
              <p className="mt-1 text-sm text-stone-700">
                <b>{fuel.carbs}</b> szénhidrát{fuel.note ? ` · ${fuel.note}` : ""}
              </p>
            </div>
          )}
          {w.note && (
            <div className="mt-4">
              <p className="text-xs font-bold uppercase tracking-[0.12em] text-stone-500">A terv megjegyzése</p>
              <p className="mt-1 text-sm leading-relaxed text-stone-700" lang="en">
                {w.note}
              </p>
            </div>
          )}
          <p className="mt-4 text-xs text-stone-500">
            {w.rest && (
              <>
                Pihenő: {w.rest}
                <br />
              </>
            )}
            Eredeti cím: <i lang="en">{w.original}</i>
          </p>
        </section>
      </div>
    </div>
  );
}

function Big({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl bg-white/70 px-3 py-2 ring-1 ring-white">
      <p className="font-display text-lg font-semibold leading-tight tabular-nums text-stone-900 sm:text-xl">{value}</p>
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
