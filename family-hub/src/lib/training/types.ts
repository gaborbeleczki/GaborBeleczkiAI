import type { IconName } from "@/components/icons/pastel";

/** Effort tiers of the plan's pace zones, easy → fast. */
export type Intensity = 1 | 2 | 3 | 4 | 5;

/** One validated, single-hue ordinal ramp (light = easy, dark = fast). */
export const INTENSITY: Record<Intensity, { label: string; short: string; color: string }> = {
  1: { label: "Könnyű", short: "Z1", color: "#84b9f3" },
  2: { label: "Aerob", short: "Z2", color: "#519ced" },
  3: { label: "Tartós / maratoni", short: "Z3–M", color: "#2370cd" },
  4: { label: "Küszöb", short: "T", color: "#1757ac" },
  5: { label: "Gyors", short: "I–R", color: "#0e3d7e" },
};

export type WorkoutKind =
  | "intervals"
  | "threshold"
  | "hills"
  | "speed"
  | "tempo"
  | "aerobic"
  | "easy"
  | "long"
  | "race"
  | "shakeout"
  | "test"
  | "double"
  | "strength"
  | "xt"
  | "ski";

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
  test: { label: "Felmérő", icon: "badge", tint: "bg-fuchsia-50" },
  double: { label: "Esti kettes", icon: "moon", tint: "bg-indigo-50" },
  strength: { label: "Erősítés", icon: "dumbbell", tint: "bg-purple-50" },
  xt: { label: "Kereszt­edzés", icon: "bike", tint: "bg-teal-50" },
  ski: { label: "Síelés", icon: "snow", tint: "bg-sky-50" },
};

/** Where a session sits in the week ("-pm": the evening double). */
export type Slot = "mon" | "tue" | "tue-pm" | "wed" | "thu" | "fri" | "fri-pm" | "sat" | "sun";
export type SessionType = "run" | "strength" | "xt" | "ski";

export type Segment = { label: string; km: number; pace?: string; intensity: Intensity };

export type Exercise = { ex: string; sets: number; reps: string; load: string; rest: string };

export type Workout = {
  /** the date for the day's first session, "<date>-pm" for an evening double */
  id: string;
  date: string;
  week: number;
  day: Slot;
  type: SessionType;
  kind: WorkoutKind;
  title: string;
  km: number;
  /** planned duration (strength, cross-training) */
  min?: number;
  /** estimated duration from the plan */
  sec?: number;
  segments: Segment[];
  /** target paces as one line */
  pace: string;
  rest: string;
  /** second session that day (strength, mobility …) */
  extra?: string;
  recoveryWeek?: boolean;
  optional?: boolean;
  /** a key session of the week */
  key?: boolean;
  purpose?: string;
  note?: string;
  items?: Exercise[];
  /** what to do if it's missed */
  ifMissed?: string;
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
  /** training-pace blocks (paces step up after each test) */
  blocks?: { n: number; from: number; to: number; vdot: number }[];
  /** `pace` is the current block's; `paces` one per block */
  zones: { intensity: Intensity; name: string; pace: string; paces?: string[]; hr: string; purpose: string }[];
  workouts: Workout[];
  /** fuel on long runs, by stage (`from`: first date it applies) */
  fueling: { phase: string; carbs: string; from?: string; note?: string; fluid?: string; sodium?: string }[];
  /** daily carbohydrate by training day */
  nutrition?: { days: string; what: string; carbs: string }[];
  strength: { name: string; sets: string; load: string; rest: string; why: string }[];
  raceStrategy: { from: number; to: number; title: string; text: string }[];
  /** race tiers set by the half marathon */
  tiers?: { tier: string; half: string; goal: string; pace: string }[];
  rules?: { title: string; text: string }[];
  docUrl?: string;
  source?: string;
  importedAt: string;
};

export type Activity = { id: string; date: string; time: string; name: string; sport: string; km: number; movingSec: number; paceSec: number | null; effort: number | null };
