import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Icon } from "@/components/icons/pastel";
import { SessionRow, sessionMeta } from "./Session";
import { KIND, type Activity, type TrainingPlan } from "@/lib/training/types";
import { daysUntil, nextWorkout, phaseOf, sessionsOn, weekOf, workoutStatus } from "@/lib/training/plan";
import { bestRunWindow } from "@/lib/weather/run-window";
import type { Forecast } from "@/lib/weather/types";
import { addDaysISO, huRelative, huWeekday } from "@/lib/time";
import { cx } from "@/lib/ui";

/**
 * The day's training inside "A napod": every session planned for today (a Tuesday can hold the key
 * run and the evening double), each with its shape, best weather window, Strava match and tick.
 * On a day off: a rest-day line and the next session.
 */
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
  const toRace = daysUntil(plan.race.date, today);
  if (toRace < 0) return null;
  const week = Math.min(plan.weeks, Math.max(1, weekOf(plan, today)));
  const phase = phaseOf(plan, week);
  const sessions = sessionsOn(plan, today);
  const recovery = plan.workouts.some((w) => w.week === week && w.recoveryWeek);
  const dayW = forecast?.days.find((d) => d.date === today);
  const next = nextWorkout(plan, addDaysISO(today, 1));
  const kNext = next ? KIND[next.kind] : null;

  return (
    <div className={cx("mb-3 overflow-hidden rounded-2xl bg-gradient-to-br from-orange-50/90 via-white/60 to-sky-50/80 p-3 ring-1 ring-white shadow-[0_10px_30px_-20px_rgba(240,120,60,0.6)]", className)}>
      <div className="flex items-center gap-2 px-0.5">
        <Icon name="runner" className="h-5 w-5" />
        <p className="min-w-0 flex-1 truncate text-[11px] font-bold uppercase tracking-[0.12em] text-orange-700">
          Edzés · {week}/{plan.weeks}. hét · {phase.name}
          {recovery ? " · könnyített hét" : ""}
        </p>
        <Link href="/edzes" className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white/80 px-2.5 py-1 text-[11px] font-semibold text-stone-600 ring-1 ring-white hover:text-stone-900">
          <span className="tabular-nums">{toRace}</span> nap · terv <ArrowRight className="h-3 w-3" />
        </Link>
      </div>

      {sessions.length > 0 ? (
        <div className="mt-2 space-y-2">
          {sessions.map((w) => {
            const st = workoutStatus(plan, w, activities, done, today);
            const win = w.type === "run" && dayW && st.status !== "done" ? bestRunWindow(dayW, w.km > 20 ? 3 : 2, w.day.endsWith("-pm") ? (nowHH > "16:00" ? nowHH : "16:00") : nowHH) : null;
            return <SessionRow key={w.id} w={w} status={st.status} acts={st.acts} km={st.km} today={today} win={win} />;
          })}
        </div>
      ) : (
        <div className="mt-2 flex items-center gap-3 rounded-2xl bg-white/70 px-3 py-2.5 ring-1 ring-white">
          <Icon name="leaf" className="h-8 w-8 shrink-0" />
          <div className="min-w-0">
            <p className="font-display text-base font-semibold text-stone-900">Pihenőnap</p>
            <p className="text-xs text-stone-500">Ma nincs edzés a tervben; a regeneráció is a felkészülés része.</p>
          </div>
        </div>
      )}

      {next && kNext && (
        <Link href={`/edzes/${next.id}`} className="mt-2 flex items-center gap-2 rounded-xl px-1.5 py-1 text-xs text-stone-600 hover:bg-white/60">
          <span className={cx("grid h-7 w-7 shrink-0 place-items-center rounded-lg", kNext.tint)}>
            <Icon name={kNext.icon} className="h-5 w-5" />
          </span>
          <span className="min-w-0 flex-1 truncate">
            <b className="font-semibold text-stone-700">{whenLabel(next.date, today)}:</b> {next.title} <span className="text-stone-400">· {sessionMeta(next)}</span>
          </span>
          <ArrowRight className="h-3.5 w-3.5 shrink-0 text-stone-400" />
        </Link>
      )}
    </div>
  );
}

function whenLabel(date: string, today: string): string {
  const rel = huRelative(date, today);
  if (rel === "holnap") return "Holnap";
  const w = huWeekday(date);
  return w.charAt(0).toUpperCase() + w.slice(1);
}
