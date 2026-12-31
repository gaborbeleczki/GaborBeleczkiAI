// written by tools/build_sky.py: sun height in degrees, light of the sun and of the rest of the sky, haze away from, beside and towards the sun
export interface SkyMeta { el: number; sun: number[]; sky: number[]; hz: number[][] }
export const SKIES: Record<string, SkyMeta> = { "day": {"el": 47.88, "hz": [[0.4, 0.5, 0.62], [0.38, 0.47, 0.58], [0.62, 0.7, 0.78]], "sky": [0.7954, 0.9443, 1.4406], "sun": [2.958, 2.9805, 2.7143]},
  "dusk": {"el": 2.56, "hz": [[1.05, 0.86, 0.92], [1.45, 1.18, 1.18], [3.6, 1.75, 1.05]], "sky": [3.5868, 2.9265, 3.7517], "sun": [0.0, 0.0, 0.0]},
  "golden": {"el": 13.0, "hz": [[0.56, 0.61, 0.68], [0.68, 0.64, 0.6], [1.6, 1.08, 0.62]], "sky": [1.2556, 1.5485, 1.8643], "sun": [9.6, 6.9, 3.9]},
  "night": {"el": 6.49, "hz": [[0.55, 0.6, 0.8], [0.75, 0.78, 0.95], [1.0, 0.98, 1.05]], "sky": [2.702, 2.835, 3.7114], "sun": [0.0, 0.0, 0.0]},
  "overcast": {"el": 8.25, "hz": [[0.8125, 0.8195, 0.8117], [1.1054, 1.1278, 1.0493], [12.2064, 9.6534, 5.9781]], "sky": [3.042, 3.136, 3.4903], "sun": [0.0, 0.0, 0.0]}};
