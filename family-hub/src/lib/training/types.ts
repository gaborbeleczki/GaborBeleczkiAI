import type { IconName } from "@/components/icons/pastel";

/** Effort tiers of the plan's pace zones, easy → fast. */
export type Intensity = 1 | 2 | 3 | 4 | 5;

/** One validated, single-hue ordinal ramp (light = easy, dark = fast). */
export const INTENSITY: Record<Intensity, { label: string; short: string; color: string }> = {
  1: { label: "Könnyű", short: "Z1–2", color: "#84b9f3" },
  2: { label: "Tartós", short: "Z2+", color: "#519ced" },
  3: { label: "Maratoni", short: "MP", color: "#2370cd" },
  4: { label: "Küszöb", short: "LT", color: "#1757ac" },
  5: { label: "Gyors", short: "VO₂", color: "#0e3d7e" },
};

export type WorkoutKind = "intervals" | "threshold" | "hills" | "speed" | "tempo" | "aerobic" | "easy" | "long" | "race" | "shakeout";

export const KIND: Record<WorkoutKind, { label: string; icon: IconName; tint: string }> = {
  intervals: { label: "Intervall", icon: "target", tint: "bg-indigo-50" },
  threshold: { label: "Küszöb", icon: "clock", tint: "bg-sky-50" },
  hills: { label: "Emelkedő", icon: "sunrise", tint: "bg-amber-50" },
  speed: { label: "Élesítés", icon: "sparkle", tint: "bg-yellow-50" },
  tempo: { label: "Tempó", icon: "star", tint: "bg-violet-50" },
  aerobic: { label: "Aerob", icon: "heart", tint: "bg-rose-50" },
  easy: { label: "Könnyű", icon: "leaf", tint: "bg-emerald-50" },
  long: { label: "Hosszú futás", icon: "runner", tint: "bg-orange-50" },
  race: { label: "Verseny", icon: "party", tint: "bg-fuchsia-50" },
  shakeout: { label: "Átmozgató", icon: "leaf", tint: "bg-emerald-50" },
};

export type Segment = { label: string; km: number; pace?: string; intensity: Intensity };

export type Workout = {
  date: string;
  week: number;
  day: "tue" | "thu" | "sun";
  kind: WorkoutKind;
  title: string;
  km: number;
  segments: Segment[];
  /** target paces as written in the plan */
  pace: string;
  rest: string;
  /** second session that day (strength, mobility …) */
  extra?: string;
  recoveryWeek?: boolean;
  /** the plan's original wording */
  original: string;
};

export type TrainingPlan = {
  name: string;
  goal: { time: string; pace: string };
  race: { name: string; date: string; place: string };
  /** Monday of week 1 */
  start: string;
  weeks: number;
  phases: { n: number; name: string; from: number; to: number; focus: string }[];
  zones: { intensity: Intensity; name: string; pace: string; hr: string; purpose: string }[];
  workouts: Workout[];
  fueling: { phase: string; carbs: string; fluid: string; sodium: string }[];
  strength: { name: string; sets: string; load: string; rest: string; why: string }[];
  raceStrategy: { from: number; to: number; title: string; text: string }[];
  docUrl?: string;
  importedAt: string;
};

export type Activity = { id: string; date: string; time: string; name: string; sport: string; km: number; movingSec: number; paceSec: number | null; effort: number | null };
