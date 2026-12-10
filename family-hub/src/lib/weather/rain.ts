import { describeWeather } from "./codes";
import type { WeatherDay } from "./types";

export type RainWindow = { from: string; to: string; maxProb: number; mm: number };
export type RainOutlook = {
  /** dry: nothing to plan for; maybe: a small chance; wet: take an umbrella */
  level: "dry" | "maybe" | "wet";
  /** A few plain words, e.g. "Eső 14–18 óra · 70%" or "Nem lesz eső". */
  text: string;
  /** Short form for small spaces, e.g. "eső 14–18h · 70%" */
  short: string;
  windows: RainWindow[];
  snow: boolean;
};

const WET_PROB = 40;
const WET_MM = 0.2;
const hh = (h: number) => String(h).padStart(2, "0");

/**
 * When it will rain on a day, in words. For today only the hours still ahead count (from nowHH),
 * so "it rained this morning" doesn't make the evening look wet.
 */
export function rainOutlook(day: WeatherDay, nowHH?: string): RainOutlook {
  const ahead = day.hours.filter((h) => !nowHH || h.time >= nowHH);
  if (!ahead.length) {
    return { level: day.precipProb >= WET_PROB ? "wet" : "dry", text: `${day.precipProb}% esély csapadékra.`, short: `eső ${day.precipProb}%`, windows: [], snow: false };
  }

  const windows: RainWindow[] = [];
  let cur: RainWindow | null = null;
  for (const h of ahead) {
    const wet = h.precipProb >= WET_PROB || h.precip >= WET_MM;
    const hour = Number(h.time.slice(0, 2));
    if (wet) {
      if (!cur) {
        cur = { from: h.time, to: `${hh(hour + 1)}:00`, maxProb: h.precipProb, mm: h.precip };
        windows.push(cur);
      } else {
        cur.to = `${hh(hour + 1)}:00`;
        cur.maxProb = Math.max(cur.maxProb, h.precipProb);
        cur.mm += h.precip;
      }
    } else cur = null;
  }

  const snow = ahead.some((h) => (h.precipProb >= WET_PROB || h.precip >= WET_MM) && ["snow", "sleet"].includes(describeWeather(h.code).kind));
  const noun = snow ? "Havazás" : "Eső";
  const maxProb = Math.max(...ahead.map((h) => h.precipProb));

  if (!windows.length) {
    if (maxProb >= 20) return { level: "maybe", text: `Kis esély esőre · ${maxProb}%`, short: `eső max ${maxProb}%`, windows, snow };
    return { level: "dry", text: snow ? "Nem lesz havazás" : "Nem lesz eső", short: "nem lesz eső", windows, snow };
  }

  const span = (w: RainWindow) => `${w.from.slice(0, 2)}–${w.to === "24:00" ? "24" : w.to.slice(0, 2)}`;
  const top = Math.max(...windows.map((w) => w.maxProb));
  const allDay = windows.length === 1 && windows[0].from === ahead[0].time && windows[0].to === `${hh(Number(ahead[ahead.length - 1].time.slice(0, 2)) + 1)}:00`;
  const when = allDay ? "egész nap" : windows.length > 2 ? "többször" : `${windows.map(span).join(", ")} óra`;
  return {
    level: "wet",
    text: `${noun} ${when} · ${top}%`,
    short: `${noun.toLowerCase()} ${allDay ? "egész nap" : windows.length > 2 ? "többször" : windows.map(span).join(", ") + "h"} · ${top}%`,
    windows,
    snow,
  };
}
