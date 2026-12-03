import { createHash } from "node:crypto";
import { brotliCompressSync, brotliDecompressSync } from "node:zlib";
import type { TrainingPlan } from "./types";

/**
 * A plan can be handed to the app through the TRAINING_PLAN_SEED environment variable
 * (brotli-compressed JSON, base64), so it reaches the database without ever being in the repository.
 * The app writes it to kv once; the seed id records which seed was applied.
 */
export function encodePlanSeed(plan: TrainingPlan): string {
  return brotliCompressSync(Buffer.from(JSON.stringify(plan), "utf8")).toString("base64");
}

export function seedId(raw: string): string {
  return createHash("sha256").update(raw.trim()).digest("hex").slice(0, 16);
}

/** The plan inside a seed, or null when the seed is not a usable plan. */
export function decodePlanSeed(raw: string): TrainingPlan | null {
  try {
    const plan = JSON.parse(brotliDecompressSync(Buffer.from(raw.trim(), "base64")).toString("utf8")) as TrainingPlan;
    if (!plan || !Array.isArray(plan.workouts) || !plan.workouts.length || !plan.race?.date || !plan.start) return null;
    return plan;
  } catch {
    return null;
  }
}
