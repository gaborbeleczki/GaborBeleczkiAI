import "server-only";
import type { Forecast, WeatherDay, WeatherHour } from "./types";

/**
 * Open-Meteo forecast (free, no key). Location defaults to Budapest; override with WEATHER_LAT /
 * WEATHER_LON / WEATHER_PLACE. Cached in memory for 15 minutes per server instance and never allowed
 * to slow a page down by more than a few seconds. WEATHER_DEMO=1 serves a sample week (local testing
 * without network access).
 */
const TTL = 15 * 60_000;
let memo: { at: number; data: Forecast } | null = null;

type OM = {
  current: { temperature_2m: number; apparent_temperature: number; weather_code: number; is_day: number; wind_speed_10m: number; relative_humidity_2m: number };
  hourly: { time: string[]; temperature_2m: number[]; precipitation_probability: number[]; precipitation: number[]; weather_code: number[]; wind_speed_10m: number[]; is_day: number[] };
  daily: {
    time: string[];
    weather_code: number[];
    temperature_2m_max: number[];
    temperature_2m_min: number[];
    precipitation_probability_max: number[];
    precipitation_sum: number[];
    wind_speed_10m_max: number[];
    uv_index_max: number[];
    sunrise: string[];
    sunset: string[];
  };
};

export function parseOpenMeteo(j: OM, place: string, fetchedAt = new Date()): Forecast {
  const hours: WeatherHour[] = j.hourly.time.map((t, i) => ({
    date: t.slice(0, 10),
    time: t.slice(11, 16),
    temp: j.hourly.temperature_2m[i],
    code: j.hourly.weather_code[i],
    precipProb: j.hourly.precipitation_probability[i] ?? 0,
    precip: j.hourly.precipitation[i] ?? 0,
    wind: j.hourly.wind_speed_10m[i],
    isDay: j.hourly.is_day[i] === 1,
  }));
  const days: WeatherDay[] = j.daily.time.map((d, i) => ({
    date: d,
    code: j.daily.weather_code[i],
    max: j.daily.temperature_2m_max[i],
    min: j.daily.temperature_2m_min[i],
    precipProb: j.daily.precipitation_probability_max[i] ?? 0,
    precipSum: j.daily.precipitation_sum[i] ?? 0,
    windMax: j.daily.wind_speed_10m_max[i],
    uv: j.daily.uv_index_max[i] ?? 0,
    sunrise: (j.daily.sunrise[i] ?? "").slice(11, 16),
    sunset: (j.daily.sunset[i] ?? "").slice(11, 16),
    hours: hours.filter((h) => h.date === d),
  }));
  return {
    place,
    now: {
      temp: j.current.temperature_2m,
      feels: j.current.apparent_temperature,
      code: j.current.weather_code,
      isDay: j.current.is_day === 1,
      wind: j.current.wind_speed_10m,
      humidity: j.current.relative_humidity_2m,
    },
    days,
    fetchedAt: fetchedAt.toISOString(),
  };
}

export async function getForecast(): Promise<Forecast | null> {
  if (memo && Date.now() - memo.at < TTL) return memo.data;
  const place = process.env.WEATHER_PLACE || "Budapest";
  if (process.env.WEATHER_DEMO === "1") return demoForecast(place);
  const lat = process.env.WEATHER_LAT || "47.4979";
  const lon = process.env.WEATHER_LON || "19.0402";
  const p = new URLSearchParams({
    latitude: lat,
    longitude: lon,
    timezone: "Europe/Budapest",
    forecast_days: "7",
    current: "temperature_2m,apparent_temperature,weather_code,is_day,wind_speed_10m,relative_humidity_2m",
    hourly: "temperature_2m,precipitation_probability,precipitation,weather_code,wind_speed_10m,is_day",
    daily: "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum,wind_speed_10m_max,uv_index_max,sunrise,sunset",
  });
  try {
    const res = await fetch(`https://api.open-meteo.com/v1/forecast?${p}`, { signal: AbortSignal.timeout(3500), cache: "no-store" });
    if (!res.ok) return memo?.data ?? null;
    const data = parseOpenMeteo((await res.json()) as OM, place);
    memo = { at: Date.now(), data };
    return data;
  } catch {
    return memo?.data ?? null; // weather is decoration – never break the page
  }
}

/** A believable sample week for local testing without network access (never used in production). */
function demoForecast(place: string): Forecast {
  const today = new Date();
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  const codes = [3, 61, 2, 71, 0, 45, 80];
  const days: WeatherDay[] = codes.map((code, n) => {
    const d = new Date(today.getTime() + n * 86_400_000);
    const base = 2 - n * 0.6 + (n % 3);
    const hours: WeatherHour[] = Array.from({ length: 24 }, (_, h) => ({
      date: iso(d),
      time: `${String(h).padStart(2, "0")}:00`,
      temp: Math.round((base + 4 * Math.sin(((h - 8) / 24) * Math.PI * 2)) * 10) / 10,
      code: h > 9 && h < 17 ? code : code === 61 ? 61 : 3,
      precipProb: code === 61 || code === 80 ? 30 + ((h * 7) % 50) : code === 71 ? 40 + ((h * 5) % 30) : (h * 3) % 15,
      precip: code === 61 ? 0.4 : 0,
      wind: 6 + ((h * 3) % 12),
      isDay: h >= 7 && h < 16,
    }));
    return { date: iso(d), code, max: Math.max(...hours.map((x) => x.temp)), min: Math.min(...hours.map((x) => x.temp)), precipProb: Math.max(...hours.map((x) => x.precipProb)), precipSum: code === 61 ? 4.2 : 0, windMax: 18, uv: 1, sunrise: "07:14", sunset: "15:53", hours };
  });
  return { place, now: { temp: 2.4, feels: -0.8, code: 3, isDay: true, wind: 9, humidity: 84 }, days, fetchedAt: new Date().toISOString(), demo: true };
}
