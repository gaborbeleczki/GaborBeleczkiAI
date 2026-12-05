/** WMO weather codes (as used by Open-Meteo) → what we show and how the sky scene looks. Pure. */

export type SkyKind = "clear" | "partly" | "cloudy" | "fog" | "drizzle" | "rain" | "snow" | "sleet" | "storm";

const TABLE: [number[], SkyKind, string][] = [
  [[0], "clear", "Derült"],
  [[1], "partly", "Többnyire derült"],
  [[2], "partly", "Részben felhős"],
  [[3], "cloudy", "Borult"],
  [[45, 48], "fog", "Köd"],
  [[51, 53, 55], "drizzle", "Szitálás"],
  [[56, 57], "sleet", "Ónos szitálás"],
  [[61, 63], "rain", "Eső"],
  [[65], "rain", "Erős eső"],
  [[66, 67], "sleet", "Ónos eső"],
  [[71, 73], "snow", "Havazás"],
  [[75, 77], "snow", "Erős havazás"],
  [[80, 81], "rain", "Zápor"],
  [[82], "rain", "Heves zápor"],
  [[85, 86], "snow", "Hózápor"],
  [[95], "storm", "Zivatar"],
  [[96, 99], "storm", "Zivatar jégesővel"],
];

export function describeWeather(code: number): { kind: SkyKind; label: string } {
  for (const [codes, kind, label] of TABLE) if (codes.includes(code)) return { kind, label };
  return { kind: "cloudy", label: "Változékony" };
}

/** Wet or icy: worth a warning on the running card. */
export function isWet(kind: SkyKind): boolean {
  return kind === "drizzle" || kind === "rain" || kind === "snow" || kind === "sleet" || kind === "storm";
}

/** Which pastel icon draws a sky kind (day/night aware). */
export function weatherIconName(kind: SkyKind, isDay = true): "sun" | "moon" | "cloudSun" | "cloudMoon" | "cloud" | "fog" | "rain" | "snow" | "storm" {
  switch (kind) {
    case "clear":
      return isDay ? "sun" : "moon";
    case "partly":
      return isDay ? "cloudSun" : "cloudMoon";
    case "cloudy":
      return "cloud";
    case "fog":
      return "fog";
    case "drizzle":
    case "rain":
      return "rain";
    case "snow":
    case "sleet":
      return "snow";
    case "storm":
      return "storm";
  }
}
