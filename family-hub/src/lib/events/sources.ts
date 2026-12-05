import "server-only";
import { listEventsMany, type GEvent } from "../google/calendar";
import { listICloudEvents } from "../icloud/store";

/**
 * Everything on the family's calendars in a window: the Google calendars we read plus the
 * parents' iCloud calendars. A failing source never hides the other.
 */
export async function listCalendarEvents(googleIds: string[], from: Date, to: Date): Promise<{ events: GEvent[]; error: string | null }> {
  const [g, i] = await Promise.all([
    googleIds.length ? listEventsMany(googleIds, from, to) : Promise.resolve({ events: [] as GEvent[], error: null }),
    listICloudEvents(from, to).catch(() => ({ events: [] as GEvent[], error: "Az iCloud-naptár olvasása nem sikerült." })),
  ]);
  return { events: [...g.events, ...i.events], error: g.error ?? i.error };
}
