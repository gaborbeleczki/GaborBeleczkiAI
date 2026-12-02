import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { describeWeather, weatherIconName } from "@/lib/weather/codes";
import { bestRunWindow } from "@/lib/weather/run-window";
import { parseOpenMeteo } from "@/lib/weather/forecast";
import type { WeatherDay } from "@/lib/weather/types";
import { actualKmByWeek, formatPace, nextWorkout, paceSec, plannedKmByWeek, weekOf, workoutOn, workoutStatus } from "@/lib/training/plan";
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

// fictional two-week plan
const wo = (date: string, week: number, km: number, day: Workout["day"] = "tue"): Workout => ({
  date,
  week,
  day,
  kind: "easy",
  title: `${km} km`,
  km,
  segments: [{ label: "Könnyű", km, pace: "5:00", intensity: 1 }],
  pace: "5:00/km",
  rest: "",
  original: "",
});
const plan: TrainingPlan = {
  name: "Teszt",
  goal: { time: "3:00:00", pace: "4:15" },
  race: { name: "Teszt Maraton", date: "2027-01-10", place: "X" },
  start: "2026-11-30",
  weeks: 2,
  phases: [{ n: 1, name: "Alap", from: 1, to: 2, focus: "" }],
  zones: [],
  workouts: [wo("2026-12-01", 1, 10), wo("2026-12-06", 1, 20, "sun"), wo("2026-12-08", 2, 12)],
  fueling: [],
  strength: [],
  raceStrategy: [],
  importedAt: "",
};
const run = (date: string, km: number): Activity => ({ id: date, date, time: "08:00", name: "Run", sport: "Run", km, movingSec: km * 300, paceSec: 300, effort: 50 });

describe("training plan helpers", () => {
  it("finds weeks and sessions", () => {
    expect(weekOf(plan, "2026-12-02")).toBe(1);
    expect(weekOf(plan, "2026-12-07")).toBe(2);
    expect(workoutOn(plan, "2026-12-06")?.km).toBe(20);
    expect(nextWorkout(plan, "2026-12-02")?.date).toBe("2026-12-06");
    expect(plannedKmByWeek(plan)).toEqual([30, 12]);
    expect(actualKmByWeek(plan, [run("2026-12-01", 11), run("2026-12-05", 18)])).toEqual([29, 0]);
  });

  it("works out done / partial / missed / upcoming", () => {
    const today = "2026-12-07";
    expect(workoutStatus(plan.workouts[0], [run("2026-12-01", 10.5)], {}, today).status).toBe("done");
    expect(workoutStatus(plan.workouts[1], [run("2026-12-05", 18)], {}, today).status).toBe("done"); // a day early still counts
    expect(workoutStatus(plan.workouts[1], [run("2026-12-06", 8)], {}, today).status).toBe("partial");
    expect(workoutStatus(plan.workouts[1], [], {}, today).status).toBe("missed");
    expect(workoutStatus(plan.workouts[1], [], { "2026-12-06": true }, today).status).toBe("done");
    expect(workoutStatus(plan.workouts[2], [], {}, today).status).toBe("upcoming");
  });

  it("parses and formats paces", () => {
    expect(paceSec("4:08/km")).toBe(248);
    expect(formatPace(271.7)).toBe("4:32");
    expect(formatPace(null)).toBe("–");
  });
});
