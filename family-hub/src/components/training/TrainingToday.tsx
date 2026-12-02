import Link from "next/link";
import { ArrowRight, Droplets, Wind } from "lucide-react";
import { Icon } from "@/components/icons/pastel";
import { StructureBar } from "./Structure";
import { WorkoutDoneButton } from "./client";
import { KIND, type Activity, type TrainingPlan } from "@/lib/training/types";
import { daysUntil, estimateSec, formatDuration, formatPace, nextWorkout, weekOf, workoutOn, workoutStatus } from "@/lib/training/plan";
import { bestRunWindow } from "@/lib/weather/run-window";
import type { Forecast } from "@/lib/weather/types";
import { huRelative, huWeekday } from "@/lib/time";
import { cx } from "@/lib/ui";

/** Today's marathon session as a to-do: what, how hard (shape), when the weather suits it, done or not. */
export function TrainingToday({
  plan,
  activities,
  done,
  today,
  nowHH,
  forecast,
  className,
}: {
  plan: TrainingPlan;
  activities: Activity[];
  done: Record<string, boolean>;
  today: string;
  nowHH: string;
  forecast?: Forecast | null;
  className?: string;
}) {
  const w = workoutOn(plan, today);
  const next = w ?? nextWorkout(plan, today);
  const week = weekOf(plan, today);
  const toRace = daysUntil(plan.race.date, today);
  if (!next || toRace < 0) return null;
  const k = KIND[next.kind];
  const st = workoutStatus(next, activities, done, today);
  const dayW = forecast?.days.find((d) => d.date === next.date);
  const win = dayW ? bestRunWindow(dayW, next.km > 20 ? 3 : 2, next.date === today ? nowHH : undefined) : null;
  const when = next.date === today ? "Ma" : huRelative(next.date, today) === "holnap" ? "Holnap" : huWeekday(next.date);
  const isDone = st.status === "done";

  return (
    <div className={cx("mb-3 overflow-hidden rounded-2xl bg-gradient-to-br from-orange-50/90 via-white/80 to-sky-50/80 p-3.5 ring-1 ring-white shadow-[0_10px_30px_-18px_rgba(240,120,60,0.6)]", className)}>
      <div className="flex items-start gap-3">
        <Link href={`/edzes/${next.date}`} className={cx("grid h-12 w-12 shrink-0 place-items-center rounded-2xl", k.tint)} aria-label="Edzés részletei">
          <Icon name={k.icon} className="icon-float h-8 w-8" />
        </Link>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[10px] font-bold uppercase tracking-[0.14em] text-orange-600">
            {w ? "Mai edzés" : when}
          </p>
          <Link href={`/edzes/${next.date}`} className="block truncate font-display text-lg font-semibold leading-tight text-stone-900 hover:underline">
            {next.title}
          </Link>
          <p className="mt-0.5 text-xs text-stone-500">
            {!w && "ma pihenőnap · "}
            {k.label} · ~{formatDuration(estimateSec(next))} · {Math.min(week, plan.weeks)}/{plan.weeks}. hét{next.recoveryWeek ? " (könnyített)" : ""}
          </p>
        </div>
        <div className="shrink-0 text-right">
          <p className="font-display text-2xl font-semibold leading-none tabular-nums text-stone-800">{toRace}</p>
          <p className="text-[10px] font-semibold text-stone-500">nap a célig</p>
        </div>
      </div>

      <StructureBar segments={next.segments} className="mt-3" />

      <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-stone-600">
        <span className="rounded-full bg-white/80 px-2 py-0.5 font-semibold ring-1 ring-white">{next.pace}</span>
        {win && (
          <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span className="inline-flex items-center gap-1 whitespace-nowrap font-medium text-stone-700">
              <Icon name="sun" className="h-4 w-4" /> {win.from}–{win.to} · {win.temp}°
            </span>
            <span className="inline-flex items-center gap-0.5 whitespace-nowrap">
              <Droplets className="h-3 w-3 text-sky-600" />
              {win.precipProb}%
            </span>
            <span className="inline-flex items-center gap-0.5 whitespace-nowrap">
              <Wind className="h-3 w-3 text-teal-600" />
              {win.wind} km/h
            </span>
          </span>
        )}
        {next.extra && <span className="text-stone-500">+ {next.extra.replace(/^Délután: /, "")}</span>}
      </div>

      {st.run && (
        <p className="mt-2 text-xs text-emerald-700">
          ✓ Strava: {st.run.km.toLocaleString("hu-HU")} km · {formatPace(st.run.paceSec)}/km
        </p>
      )}

      <div className="mt-3 flex items-center gap-2">
        {next.date <= today && <WorkoutDoneButton date={next.date} done={isDone} />}
        <Link href={`/edzes/${next.date}`} className="inline-flex h-11 items-center gap-1 rounded-full px-3 text-sm font-medium text-stone-600 hover:bg-white/70">
          Részletek
        </Link>
        <Link href="/edzes" className="ml-auto inline-flex h-11 items-center gap-1 rounded-full px-3 text-sm font-medium text-stone-600 hover:bg-white/70">
          Edzésterv <ArrowRight className="h-4 w-4" />
        </Link>
      </div>
    </div>
  );
}
