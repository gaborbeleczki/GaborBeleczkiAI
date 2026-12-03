import { describe, expect, it } from "vitest";
import { decodePlanSeed, encodePlanSeed, seedId } from "@/lib/training/seed";
import type { TrainingPlan } from "@/lib/training/types";

const plan = {
  title: "Teszt terv",
  start: "2030-01-07",
  weeks: 2,
  race: { name: "Teszt maraton", date: "2030-01-20", goal: "3:00" },
  phases: [],
  zones: [],
  fueling: [],
  workouts: [{ id: "2030-01-07", date: "2030-01-07", week: 1, day: "mon", type: "run", kind: "easy", title: "Könnyű", km: 8, segments: [], pace: "", rest: "", original: "" }],
} as unknown as TrainingPlan;

describe("plan seed", () => {
  it("round-trips a plan", () => {
    const raw = encodePlanSeed(plan);
    expect(decodePlanSeed(raw)).toEqual(plan);
    expect(decodePlanSeed(`  ${raw}\n`)).toEqual(plan);
    expect(seedId(raw)).toBe(seedId(`${raw}\n`));
    expect(seedId(raw)).toHaveLength(16);
  });
  it("rejects anything that is not a plan", () => {
    expect(decodePlanSeed("nem base64 !!")).toBeNull();
    expect(decodePlanSeed(encodePlanSeed({ ...plan, workouts: [] }))).toBeNull();
    expect(decodePlanSeed(Buffer.from("{}").toString("base64"))).toBeNull();
  });
});
