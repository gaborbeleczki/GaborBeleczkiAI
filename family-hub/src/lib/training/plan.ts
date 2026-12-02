import { addDaysISO, diffDays as daysBetween } from "../time";
import type { Activity, TrainingPlan, Workout } from "./types";

/** Pure helpers over a training plan + logged runs. */

export const isRun = (a: Activity) => /run/i.test(a.sport);

export function weekOf(plan: TrainingPlan, date: string): number {
  return Math.floor(daysBetween(plan.start, date) / 7) + 1;
}

export function weekStart(plan: TrainingPlan, week: number): string {
  return addDaysISO(plan.start, (week - 1) * 7);
}

export function clampWeek(plan: TrainingPlan, week: number): number {
  return Math.min(plan.weeks, Math.max(1, week));
}

export function workoutOn(plan: TrainingPlan, date: string): Workout | null {
  return plan.workouts.find((w) => w.date === date) ?? null;
}

export function nextWorkout(plan: TrainingPlan, from: string): Workout | null {
  return plan.workouts.find((w) => w.date >= from) ?? null;
}

export function workoutsInWeek(plan: TrainingPlan, week: number): Workout[] {
  return plan.workouts.filter((w) => w.week === week);
}

export function phaseOf(plan: TrainingPlan, week: number) {
  return plan.phases.find((p) => week >= p.from && week <= p.to) ?? plan.phases[plan.phases.length - 1];
}

export function plannedKmByWeek(plan: TrainingPlan): number[] {
  const out = Array.from({ length: plan.weeks }, () => 0);
  for (const w of plan.workouts) out[w.week - 1] += w.km;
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

export function runsOn(acts: Activity[], date: string): Activity[] {
  return acts.filter((a) => a.date === date && isRun(a));
}

export type WorkoutStatus = "done" | "partial" | "missed" | "today" | "upcoming";

export const STATUS: Record<WorkoutStatus, { label: string; cls: string }> = {
  done: { label: "Kész", cls: "bg-emerald-100 text-emerald-700" },
  partial: { label: "Részben", cls: "bg-amber-100 text-amber-700" },
  missed: { label: "Kimaradt", cls: "bg-rose-100 text-rose-600" },
  today: { label: "Ma", cls: "bg-orange-100 text-orange-700" },
  upcoming: { label: "Hamarosan", cls: "bg-stone-100 text-stone-500" },
};

/**
 * Done: ticked by hand, or a run that day covering most of the planned distance. Partial: a shorter
 * run. Missed: a past session with no run (a run the day before/after counts – plans shift).
 */
export function workoutStatus(w: Workout, acts: Activity[], done: Record<string, boolean>, today: string): { status: WorkoutStatus; run: Activity | null } {
  const near = [w.date, addDaysISO(w.date, -1), addDaysISO(w.date, 1)];
  const runs = acts.filter((a) => isRun(a) && near.includes(a.date)).sort((a, b) => Math.abs(daysBetween(w.date, a.date)) - Math.abs(daysBetween(w.date, b.date)) || b.km - a.km);
  const run = runs.find((a) => a.date === w.date) ?? runs[0] ?? null;
  if (done[w.date]) return { status: "done", run };
  if (run && run.km >= w.km * 0.75) return { status: "done", run };
  if (run && w.date <= today) return { status: "partial", run };
  if (w.date === today) return { status: "today", run: null };
  if (w.date < today) return { status: "missed", run: null };
  return { status: "upcoming", run: null };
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
  return w.segments.reduce((s, g) => s + g.km * (paceSec(g.pace ?? "") ?? 300), 0);
}
