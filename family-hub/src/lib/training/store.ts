import "server-only";
import { cache } from "react";
import { kvGet, kvSet } from "../kv";
import { decodePlanSeed, seedId } from "./seed";
import type { Activity, TrainingPlan } from "./types";

/**
 * The marathon plan and logged runs live in the database (kv), never in the repository:
 * "training_plan" (structured from the plan document), "training_activities" (runs from Strava)
 * and "training_done" (sessions ticked by hand).
 */
export const getTraining = cache(async () => {
  await applyPlanSeed();
  const [plan, activities, done] = await Promise.all([
    kvGet<TrainingPlan>("training_plan"),
    kvGet<Activity[]>("training_activities"),
    kvGet<Record<string, boolean>>("training_done"),
  ]);
  return { plan: plan ? normalizePlan(plan) : null, activities: activities ?? [], done: done ?? {} };
});

let seedChecked = false;

/** Writes a plan handed over in TRAINING_PLAN_SEED to the database, once per seed. Never breaks a page. */
async function applyPlanSeed(): Promise<void> {
  const raw = process.env.TRAINING_PLAN_SEED;
  if (seedChecked || !raw) return;
  try {
    const id = seedId(raw);
    if ((await kvGet<string>("training_plan_seed")) !== id) {
      const plan = decodePlanSeed(raw);
      if (!plan) {
        console.error("training: TRAINING_PLAN_SEED is not a usable plan");
      } else {
        await kvSet("training_plan", plan);
        await kvSet("training_plan_seed", id);
        console.log(`training: plan seed ${id} applied (${plan.workouts.length} sessions)`);
      }
    }
    seedChecked = true;
  } catch (e) {
    console.error("training: plan seed failed", (e as Error).message?.slice(0, 200));
  }
}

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
