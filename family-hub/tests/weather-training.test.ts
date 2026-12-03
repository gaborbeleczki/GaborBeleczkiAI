import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { describeWeather, weatherIconName } from "@/lib/weather/codes";
import { bestRunWindow } from "@/lib/weather/run-window";
import { parseOpenMeteo } from "@/lib/weather/forecast";
import type { WeatherDay } from "@/lib/weather/types";
import { actualKmByWeek, formatPace, isWorkoutId, nextWorkout, paceSec, plannedKmByWeek, sessionsOn, weekOf, workoutOn, workoutStatus } from "@/lib/training/plan";
import type { Activity, TrainingPlan, Workout } from "@/lib/training/types";

describe("weather codes", () => {
  it("maps WMO codes to kinds and labels", () => {
    expect(describeWeather(0)).toEqual({ kind: "clear", label: "Derült" });
    expect(describeWeather(63).kind).toBe("rain");
    expect(describeWeather(73).kind).toBe("snow");
    expect(describeWeather(95).kind).toBe("storm");
    expect(describeWeather(1234).kind).toBe("cloudy");
  });
  it("picks a day/night icon", () => {
    expect(weatherIconName("clear", false)).toBe("moon");
    expect(weatherIconName("partly", true)).toBe("cloudSun");
    expect(weatherIconName("drizzle")).toBe("rain");
  });
});

describe("Open-Meteo parsing", () => {
  it("splits hours into days and keeps local times", () => {
    const f = parseOpenMeteo(
      {
        current: { temperature_2m: 3.2, apparent_temperature: 0.4, weather_code: 3, is_day: 1, wind_speed_10m: 11, relative_humidity_2m: 80 },
        hourly: {
          time: ["2026-12-02T07:00", "2026-12-02T08:00", "2026-12-03T07:00"],
          temperature_2m: [1, 2, 4],
          precipitation_probability: [10, 20, 70],
          precipitation: [0, 0, 1.2],
          weather_code: [3, 3, 61],
          wind_speed_10m: [5, 6, 20],
          is_day: [0, 1, 0],
        },
        daily: {
          time: ["2026-12-02", "2026-12-03"],
          weather_code: [3, 61],
          temperature_2m_max: [5, 6],
          temperature_2m_min: [-1, 2],
          precipitation_probability_max: [20, 70],
          precipitation_sum: [0, 4],
          wind_speed_10m_max: [12, 25],
          uv_index_max: [1, 0.5],
          sunrise: ["2026-12-02T07:13", "2026-12-03T07:14"],
          sunset: ["2026-12-02T15:54", "2026-12-03T15:53"],
        },
      },
      "Teszthely",
    );
    expect(f.now.temp).toBe(3.2);
    expect(f.days).toHaveLength(2);
    expect(f.days[0].hours.map((h) => h.time)).toEqual(["07:00", "08:00"]);
    expect(f.days[1].sunrise).toBe("07:14");
  });
});

describe("best run window", () => {
  const hours = (spec: [string, number, number, number, boolean][]) => spec.map(([time, temp, precipProb, wind, isDay]) => ({ date: "2026-12-05", time, temp, code: 3, precipProb, precip: 0, wind, isDay }));
  const day = (h: ReturnType<typeof hours>): WeatherDay => ({ date: "2026-12-05", code: 3, max: 8, min: 0, precipProb: 50, precipSum: 0, windMax: 20, uv: 1, sunrise: "07:10", sunset: "15:55", hours: h });

  it("avoids rain and darkness", () => {
    const d = day(
      hours([
        ["06:00", 2, 60, 10, false],
        ["07:00", 3, 60, 10, false],
        ["08:00", 5, 5, 6, true],
        ["09:00", 7, 5, 6, true],
        ["10:00", 8, 70, 15, true],
        ["11:00", 9, 80, 18, true],
      ]),
    );
    expect(bestRunWindow(d, 2)).toMatchObject({ from: "08:00", to: "10:00", precipProb: 5 });
  });

  it("respects 'not before now'", () => {
    const d = day(hours([["08:00", 5, 0, 5, true], ["09:00", 5, 0, 5, true], ["17:00", 4, 30, 8, false], ["18:00", 4, 30, 8, false]]));
    expect(bestRunWindow(d, 2, "12:00")?.from).toBe("17:00");
  });
});

// fictional two-week plan: Tue key run + evening double, Wed strength, Fri run, Sun long run
const wo = (date: string, week: number, km: number, day: Workout["day"] = "tue", extra: Partial<Workout> = {}): Workout => ({
  id: date + (day.endsWith("-pm") ? "-pm" : ""),
  date,
  week,
  day,
  type: "run",
  kind: "easy",
  title: `${km} km`,
  km,
  segments: [{ label: "Könnyű", km, pace: "5:00", intensity: 1 }],
  pace: "5:00/km",
  rest: "",
  original: "",
  ...extra,
});
const plan: TrainingPlan = {
  name: "Teszt",
  goal: { time: "3:00:00", pace: "4:15" },
  race: { name: "Teszt Maraton", date: "2027-01-10", place: "X" },
  start: "2026-11-30",
  weeks: 2,
  phases: [{ n: 1, name: "Alap", from: 1, to: 2, focus: "" }],
  zones: [],
  workouts: [
    wo("2026-12-01", 1, 14),
    wo("2026-12-01", 1, 6, "tue-pm", { optional: true }),
    wo("2026-12-02", 1, 0, "wed", { type: "strength", kind: "strength", segments: [], min: 50 }),
    wo("2026-12-03", 1, 0, "thu", { type: "xt", kind: "xt", segments: [], min: 60 }),
    wo("2026-12-04", 1, 12, "fri"),
    wo("2026-12-06", 1, 20, "sun"),
    wo("2026-12-08", 2, 12),
  ],
  fueling: [],
  strength: [],
  raceStrategy: [],
  importedAt: "",
};
const run = (date: string, km: number, time = "08:00", id = `${date}-${time}`): Activity => ({ id, date, time, name: "Run", sport: "Run", km, movingSec: km * 300, paceSec: 300, effort: 50 });
const gym = (date: string): Activity => ({ id: `g${date}`, date, time: "08:40", name: "Workout", sport: "Workout", km: 0, movingSec: 2700, paceSec: null, effort: 10 });
const [tue, tuePm, wed, thu, fri, sun, nextTue] = plan.workouts;
const today = "2026-12-07";

describe("training plan helpers", () => {
  it("finds weeks and sessions", () => {
    expect(weekOf(plan, "2026-12-02")).toBe(1);
    expect(weekOf(plan, "2026-12-07")).toBe(2);
    expect(workoutOn(plan, "2026-12-01")?.id).toBe("2026-12-01");
    expect(sessionsOn(plan, "2026-12-01").map((w) => w.id)).toEqual(["2026-12-01", "2026-12-01-pm"]);
    expect(nextWorkout(plan, "2026-12-05")?.date).toBe("2026-12-06");
    expect(nextWorkout(plan, "2026-12-02", true)?.date).toBe("2026-12-04");
    expect(plannedKmByWeek(plan)).toEqual([52, 12]);
    expect(actualKmByWeek(plan, [run("2026-12-01", 11), run("2026-12-05", 18), gym("2026-12-02")])).toEqual([29, 0]);
    expect(isWorkoutId("2026-12-01-pm")).toBe(true);
    expect(isWorkoutId("2026-12-01-x")).toBe(false);
  });

  it("splits a Tuesday double between the key run and the evening run", () => {
    const two = [run("2026-12-01", 14.2, "08:30"), run("2026-12-01", 6.1, "21:50")];
    expect(workoutStatus(plan, tue, two, {}, today)).toMatchObject({ status: "done", km: 14.2 });
    expect(workoutStatus(plan, tuePm, two, {}, today)).toMatchObject({ status: "done", km: 6.1 });
    // key session run in the evening, no morning run: still the key session's
    const lateOnly = [run("2026-12-01", 14.9, "22:40")];
    expect(workoutStatus(plan, tue, lateOnly, {}, today).status).toBe("done");
    expect(workoutStatus(plan, tuePm, lateOnly, {}, today).status).toBe("skipped"); // optional, nothing left
    // warm-up, test and cool-down logged separately + the double: the first three stay together
    const split = [run("2026-12-01", 3, "08:00"), run("2026-12-01", 10, "08:20"), run("2026-12-01", 1.5, "09:05"), run("2026-12-01", 6, "21:00")];
    expect(workoutStatus(plan, tue, split, {}, today).km).toBe(14.5);
    expect(workoutStatus(plan, tuePm, split, {}, today).km).toBe(6);
  });

  it("counts Friday and moved long runs, and short runs as partial", () => {
    expect(workoutStatus(plan, fri, [run("2026-12-04", 12.7, "21:36")], {}, today).status).toBe("done");
    expect(workoutStatus(plan, sun, [run("2026-12-05", 18)], {}, today).status).toBe("done"); // a day early still counts
    expect(workoutStatus(plan, sun, [run("2026-12-06", 8)], {}, today).status).toBe("partial");
    expect(workoutStatus(plan, sun, [], {}, today).status).toBe("missed");
    expect(workoutStatus(plan, sun, [], { "2026-12-06": true }, today).status).toBe("done");
    // a Friday run is not borrowed by Thursday's bike session or Sunday's long run
    expect(workoutStatus(plan, sun, [run("2026-12-04", 20)], {}, today).status).toBe("missed");
    expect(workoutStatus(plan, nextTue, [], {}, today).status).toBe("upcoming");
  });

  it("matches strength and cross-training by sport", () => {
    expect(workoutStatus(plan, wed, [gym("2026-12-02")], {}, today).status).toBe("done");
    expect(workoutStatus(plan, wed, [], {}, today).status).toBe("unlogged");
    expect(workoutStatus(plan, thu, [run("2026-12-03", 8)], {}, today).status).toBe("unlogged");
  });

  it("parses and formats paces", () => {
    expect(paceSec("4:08/km")).toBe(248);
    expect(formatPace(271.7)).toBe("4:32");
    expect(formatPace(null)).toBe("–");
  });
});
