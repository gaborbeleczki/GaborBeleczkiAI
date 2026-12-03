import { addDaysISO, diffDays as daysBetween } from "../time";
import type { Activity, TrainingPlan, Workout } from "./types";

/** Pure helpers over a training plan + logged runs. */

export const isRun = (a: Activity) => /run/i.test(a.sport);
const STRENGTH = /weight|workout|crossfit|strength|hiit|pilates/i;
const CROSS = /ride|cycl|ellipt|row|swim|nordic|stair/i;
const SKI = /alpine|backcountry|ski|snowboard/i;
const sumKm = (xs: Activity[]) => Math.round(xs.reduce((s, a) => s + a.km, 0) * 10) / 10;
const byTime = (a: Activity, b: Activity) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time);
export const isEvening = (w: Workout) => w.day.endsWith("-pm");
/** A session id: its date, or "<date>-pm" for an evening double. */
export const isWorkoutId = (id: string) => /^\d{4}-\d{2}-\d{2}(-pm)?$/.test(id);

export function weekOf(plan: TrainingPlan, date: string): number {
  return Math.floor(daysBetween(plan.start, date) / 7) + 1;
}

export function weekStart(plan: TrainingPlan, week: number): string {
  return addDaysISO(plan.start, (week - 1) * 7);
}

export function clampWeek(plan: TrainingPlan, week: number): number {
  return Math.min(plan.weeks, Math.max(1, week));
}

/** The day's sessions, morning first. */
export function sessionsOn(plan: TrainingPlan, date: string): Workout[] {
  return plan.workouts.filter((w) => w.date === date);
}

/** The day's main session (a run before strength or cross-training). */
export function workoutOn(plan: TrainingPlan, date: string): Workout | null {
  const ws = sessionsOn(plan, date);
  return ws.find((w) => w.type === "run" && !isEvening(w)) ?? ws[0] ?? null;
}

export function workoutById(plan: TrainingPlan, id: string): Workout | null {
  return plan.workouts.find((w) => w.id === id) ?? null;
}

/** Next session from a date on; `runOnly` skips strength and cross-training. */
export function nextWorkout(plan: TrainingPlan, from: string, runOnly = false): Workout | null {
  return plan.workouts.find((w) => w.date >= from && (!runOnly || w.type === "run")) ?? null;
}

export function workoutsInWeek(plan: TrainingPlan, week: number): Workout[] {
  return plan.workouts.filter((w) => w.week === week);
}

export function phaseOf(plan: TrainingPlan, week: number) {
  return plan.phases.find((p) => week >= p.from && week <= p.to) ?? plan.phases[plan.phases.length - 1];
}

export function blockOf(plan: TrainingPlan, week: number): number {
  return plan.blocks?.find((b) => week >= b.from && week <= b.to)?.n ?? 1;
}

export function plannedKmByWeek(plan: TrainingPlan): number[] {
  const out = Array.from({ length: plan.weeks }, () => 0);
  for (const w of plan.workouts) if (w.type === "run") out[w.week - 1] += w.km;
  return out.map((k) => Math.round(k * 10) / 10);
}

export function actualKmByWeek(plan: TrainingPlan, acts: Activity[]): number[] {
  const out = Array.from({ length: plan.weeks }, () => 0);
  for (const a of acts) {
    if (!isRun(a)) continue;
    const wk = weekOf(plan, a.date);
    if (wk >= 1 && wk <= plan.weeks) out[wk - 1] += a.km;
  }
  return out.map((k) => Math.round(k * 10) / 10);
}


export type WorkoutStatus = "done" | "partial" | "missed" | "skipped" | "unlogged" | "today" | "upcoming";

export const STATUS: Record<WorkoutStatus, { label: string; cls: string }> = {
  done: { label: "Kész", cls: "bg-emerald-100 text-emerald-700" },
  partial: { label: "Részben", cls: "bg-amber-100 text-amber-700" },
  missed: { label: "Kimaradt", cls: "bg-rose-100 text-rose-600" },
  skipped: { label: "Kihagyva", cls: "bg-stone-100 text-stone-500" },
  unlogged: { label: "Nincs rögzítve", cls: "bg-stone-100 text-stone-500" },
  today: { label: "Ma", cls: "bg-orange-100 text-orange-700" },
  upcoming: { label: "Hamarosan", cls: "bg-stone-100 text-stone-500" },
};

/**
 * The logged activities that belong to a session.
 * Runs: everything run that day. With a morning session and an evening double on the same day the
 * runs are split in time order where the two totals best fit the two planned distances, so two runs
 * go one each, one long run goes to the key session, and a warm-up/test/cool-down logged as three
 * activities stays together. A session with nothing that day takes a run from the day before or
 * after if that day had no run planned (plans shift). Strength, cross-training and ski days match
 * activities of that sport on the day.
 */
export function matchActivities(plan: TrainingPlan, w: Workout, acts: Activity[]): Activity[] {
  if (w.type !== "run") {
    const re = w.type === "strength" ? STRENGTH : w.type === "xt" ? CROSS : SKI;
    return acts.filter((a) => a.date === w.date && !isRun(a) && re.test(a.sport));
  }
  const runs = acts.filter((a) => isRun(a) && a.date === w.date).sort(byTime);
  const siblings = plan.workouts.filter((o) => o.date === w.date && o.type === "run");
  if (runs.length) {
    if (siblings.length < 2) return runs;
    const am = siblings.find((o) => !isEvening(o)) ?? siblings[0];
    const pm = siblings.find((o) => o !== am) ?? siblings[1];
    let best = 0;
    let bestErr = Infinity;
    for (let k = 0; k <= runs.length; k++) {
      const err = Math.abs(sumKm(runs.slice(0, k)) - am.km) / (am.km || 1) + Math.abs(sumKm(runs.slice(k)) - pm.km) / (pm.km || 1);
      if (err < bestErr - 1e-9) {
        bestErr = err;
        best = k;
      }
    }
    return w === am ? runs.slice(0, best) : runs.slice(best);
  }
  if (isEvening(w)) return [];
  for (const d of [addDaysISO(w.date, -1), addDaysISO(w.date, 1)]) {
    if (plan.workouts.some((o) => o.date === d && o.type === "run")) continue;
    const moved = acts.filter((a) => isRun(a) && a.date === d).sort(byTime);
    if (moved.length) return moved;
  }
  return [];
}

/**
 * Done: ticked by hand, or (runs) logged runs covering most of the planned distance, (other
 * sessions) a matching activity. Partial: shorter runs. A past session with nothing logged is
 * missed (runs), skipped (optional sessions, ski days) or simply not logged (strength, bike –
 * those often aren't recorded).
 */
export function workoutStatus(
  plan: TrainingPlan,
  w: Workout,
  acts: Activity[],
  done: Record<string, boolean>,
  today: string,
): { status: WorkoutStatus; acts: Activity[]; km: number } {
  const got = matchActivities(plan, w, acts);
  const km = sumKm(got);
  const at = (status: WorkoutStatus) => ({ status, acts: got, km });
  if (done[w.id]) return at("done");
  if (got.length && (w.type !== "run" || km >= w.km * 0.75)) return at("done");
  if (got.length && w.date <= today) return at("partial");
  if (w.date === today) return at("today");
  if (w.date > today) return at("upcoming");
  if (w.optional || w.type === "ski") return at("skipped");
  return at(w.type === "run" ? "missed" : "unlogged");
}

export function daysUntil(date: string, today: string): number {
  return daysBetween(today, date);
}

export function paceSec(pace: string): number | null {
  const m = pace.match(/(\d+):(\d{2})/);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

export function formatPace(sec: number | null): string {
  if (sec == null || !Number.isFinite(sec)) return "–";
  const s = Math.round(sec);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export function formatDuration(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.round((sec % 3600) / 60);
  return h ? `${h}:${String(m).padStart(2, "0")} ó` : `${m} perc`;
}

/** Rough duration of a workout from its segments' target paces. */
export function estimateSec(w: Workout): number {
  if (w.sec) return w.sec;
  if (w.min) return w.min * 60;
  return w.segments.reduce((s, g) => s + g.km * (paceSec(g.pace ?? "") ?? 300), 0);
}
