import "server-only";
import { cache } from "react";
import { kvGet, kvSet } from "../kv";
import type { Activity, TrainingPlan } from "./types";

/**
 * The marathon plan and logged runs live in the database (kv), never in the repository:
 * "training_plan" (structured from the plan document), "training_activities" (runs from Strava)
 * and "training_done" (sessions ticked by hand).
 */
export const getTraining = cache(async () => {
  const [plan, activities, done] = await Promise.all([
    kvGet<TrainingPlan>("training_plan"),
    kvGet<Activity[]>("training_activities"),
    kvGet<Record<string, boolean>>("training_done"),
  ]);
  return { plan: plan ? normalizePlan(plan) : null, activities: activities ?? [], done: done ?? {} };
});

/** Plans stored before sessions had ids and types (runs only, one per day). */
function normalizePlan(plan: TrainingPlan): TrainingPlan {
  if (plan.workouts.every((w) => w.id && w.type)) return plan;
  return { ...plan, workouts: plan.workouts.map((w) => ({ ...w, id: w.id ?? w.date, type: w.type ?? "run" })) };
}

/** Ticks are keyed by session id (the date, or "<date>-pm" for an evening double). */
export async function setWorkoutDone(id: string, done: boolean): Promise<void> {
  const cur = (await kvGet<Record<string, boolean>>("training_done")) ?? {};
  if (done) cur[id] = true;
  else delete cur[id];
  await kvSet("training_done", cur);
}
