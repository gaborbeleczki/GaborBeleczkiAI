export type WeatherNow = { temp: number; feels: number; code: number; isDay: boolean; wind: number; humidity: number };
export type WeatherHour = { date: string; time: string; temp: number; code: number; precipProb: number; precip: number; wind: number; isDay: boolean };
export type WeatherDay = {
  date: string;
  code: number;
  max: number;
  min: number;
  precipProb: number;
  precipSum: number;
  windMax: number;
  uv: number;
  sunrise: string;
  sunset: string;
  hours: WeatherHour[];
};
export type Forecast = { place: string; now: WeatherNow; days: WeatherDay[]; fetchedAt: string; demo?: boolean };
