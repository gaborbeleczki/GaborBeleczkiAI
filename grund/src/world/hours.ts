import type { Tod, Weather } from '../render/sky.ts';
import type { CityDef, LS } from './city.ts';
import type { Tour } from './hero.ts';

export const HOUR: Record<Tod, LS> = { day: ['Nappal', 'Daytime'], golden: ['Napnyugta', 'Sunset'], dusk: ['Szürkület', 'Dusk'], night: ['Éjszaka', 'Night'] };
/** hours a city can be visited at besides its own; the weather goes with the hour */
const MORE: Record<string, [Tod, Weather?][]> = { bud: [['day'], ['night']], lon: [['golden', 'clear'], ['night', 'rain']], bcn: [['golden'], ['night']], nap: [['day'], ['night']], mar: [['day'], ['golden']], rio: [['golden'], ['night']], bue: [['day'], ['night']], tyo: [['day'], ['dusk']] };
const ORDER: Tod[] = ['day', 'golden', 'dusk', 'night'];
export const hoursOf = (c: CityDef): Tod[] => [c.tod, ...(MORE[c.id] ?? []).map((q) => q[0])].sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b));
export const hourOf = (t: Tour, c: CityDef): Tod => { const k = t.hour?.[c.id] as Tod | undefined; return k && hoursOf(c).includes(k) ? k : c.tod; };
export const setHour = (t: Tour, c: CityDef, k: Tod) => { (t.hour ??= {})[c.id] = k; };
export const atHour = (c: CityDef, k: Tod): { tod: Tod; weather?: Weather } => ({ tod: k, weather: k === c.tod ? c.weather : MORE[c.id]?.find((q) => q[0] === k)?.[1] ?? 'clear' });
