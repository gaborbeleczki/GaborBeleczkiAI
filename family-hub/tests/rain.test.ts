import { describe, expect, it } from "vitest";
import { rainOutlook } from "@/lib/weather/rain";
import type { WeatherDay } from "@/lib/weather/types";

const day = (probs: number[], code = 61): WeatherDay => ({
  date: "2026-12-10", code, max: 5, min: 1, precipProb: Math.max(...probs), precipSum: 0, windMax: 10, uv: 1, sunrise: "07:20", sunset: "15:55",
  hours: probs.map((p, h) => ({ date: "2026-12-10", time: `${String(h).padStart(2, "0")}:00`, temp: 3, code: p >= 40 ? code : 3, precipProb: p, precip: p >= 40 ? 0.5 : 0, wind: 5, isDay: h > 7 && h < 16 })),
});
const hours = (wet: [number, number][], base = 5) => Array.from({ length: 24 }, (_, h) => (wet.some(([a, b]) => h >= a && h < b) ? 70 : base));

describe("rainOutlook", () => {
  it("names the rainy hours", () => {
    const r = rainOutlook(day(hours([[14, 18]])));
    expect(r.level).toBe("wet");
    expect(r.text).toBe("Eső várható 14–18 óra között (70%, kb. 2,0 mm).");
    expect(r.short).toBe("eső 14–18h · 70%");
  });
  it("only counts the hours still ahead today", () => {
    expect(rainOutlook(day(hours([[6, 9]])), "12:00")).toMatchObject({ level: "dry", text: "Mára már nem várható eső." });
    expect(rainOutlook(day(hours([[6, 9], [19, 21]])), "12:00").text).toMatch(/^Eső várható 19–21 óra között/);
  });
  it("says when it's only a small chance, and spots snow", () => {
    expect(rainOutlook(day(hours([], 25))).level).toBe("maybe");
    expect(rainOutlook(day(hours([[0, 24]]), 71)).text).toMatch(/^Havazás várható egész nap/);
  });
});
