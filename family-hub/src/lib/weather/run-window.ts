import type { WeatherDay, WeatherHour } from "./types";

/**
 * Best time to run on a day: a window of `hours` consecutive hours between 06:00 and 21:00 with the
 * lowest rain chance and wind, preferring daylight and mild temperatures. Pure, for the training card.
 */
export type RunWindow = { from: string; to: string; temp: number; precipProb: number; wind: number };

export function bestRunWindow(day: WeatherDay, hours = 2, notBefore?: string): RunWindow | null {
  const usable = day.hours.filter((h) => h.time >= "06:00" && h.time <= "21:00" && (!notBefore || h.time >= notBefore));
  if (usable.length < hours) return null;
  let best: { score: number; slice: WeatherHour[] } | null = null;
  for (let i = 0; i + hours <= usable.length; i++) {
    const slice = usable.slice(i, i + hours);
    const rain = Math.max(...slice.map((h) => h.precipProb));
    const wind = Math.max(...slice.map((h) => h.wind));
    const temp = slice.reduce((s, h) => s + h.temp, 0) / slice.length;
    const dark = slice.filter((h) => !h.isDay).length;
    // lower is better: rain matters most, then wind, darkness, and distance from ~10 °C
    const score = rain * 1.0 + wind * 0.6 + dark * 6 + Math.abs(temp - 10) * 0.8;
    if (!best || score < best.score) best = { score, slice };
  }
  if (!best) return null;
  const s = best.slice;
  const end = Number(s[s.length - 1].time.slice(0, 2)) + 1;
  return {
    from: s[0].time,
    to: `${String(end).padStart(2, "0")}:00`,
    temp: Math.round(s.reduce((a, h) => a + h.temp, 0) / s.length),
    precipProb: Math.max(...s.map((h) => h.precipProb)),
    wind: Math.round(Math.max(...s.map((h) => h.wind))),
  };
}
