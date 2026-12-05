import "server-only";
import { and, desc, eq, gte, inArray, isNull } from "drizzle-orm";
import { getDb, schema } from "./db";
import type { Activity, Item } from "./db/schema";
import type { Outcome } from "./outcome";

/** State of items before an action. `null` = the item did not exist yet (undo deletes it). */
export type Before = Record<string, Record<string, unknown> | null>;

const TIMESTAMPS = ["paidAt", "calendarSyncedAt", "createdAt", "updatedAt", "completedAt"] as const;

/** Item rows as plain JSON (dates as ISO strings) so they can be stored and restored later. */
export async function snapshot(ids: string[]): Promise<Before> {
  const out: Before = {};
  if (!ids.length) return out;
  const db = await getDb();
  const rows = await db.select().from(schema.items).where(inArray(schema.items.id, ids));
  for (const id of ids) {
    const r = rows.find((x) => x.id === id);
    out[id] = r ? (JSON.parse(JSON.stringify(r)) as Record<string, unknown>) : null;
  }
  return out;
}

function revive(row: Record<string, unknown>): typeof schema.items.$inferInsert {
  const r = { ...row } as Record<string, unknown>;
  for (const k of TIMESTAMPS) if (typeof r[k] === "string") r[k] = new Date(r[k] as string);
  return r as typeof schema.items.$inferInsert;
}

export async function logActivity(a: {
  action: string;
  itemIds: string[];
  outcome: Outcome;
  before: Before | null;
  actor?: string | null;
  undoable?: boolean;
}): Promise<string> {
  const db = await getDb();
  const [row] = await db
    .insert(schema.activity)
    .values({
      action: a.action,
      itemIds: a.itemIds,
      title: a.outcome.title,
      lines: a.outcome.lines.slice(0, 20),
      tone: a.outcome.tone,
      before: a.before,
      actor: a.actor ?? null,
      undoable: (a.undoable ?? true) && a.before != null,
    })
    .returning({ id: schema.activity.id });
  return row.id;
}

export async function getActivity(id: string): Promise<Activity | null> {
  const db = await getDb();
  const [row] = await db.select().from(schema.activity).where(eq(schema.activity.id, id)).limit(1);
  return row ?? null;
}

/**
 * Put every touched item back the way it was. Items created by the action are removed,
 * deleted items are re-created. Returns the ids whose calendar entries must be re-synced,
 * and the ids that need their calendar entries removed before deletion.
 */
export async function restoreBefore(before: Before): Promise<{ restored: string[]; removed: Item[] }> {
  const db = await getDb();
  const restored: string[] = [];
  const removed: Item[] = [];
  for (const [id, row] of Object.entries(before)) {
    const [current] = await db.select().from(schema.items).where(eq(schema.items.id, id)).limit(1);
    if (row === null) {
      if (current) removed.push(current);
      continue;
    }
    const values = revive(row);
    if (current) {
      // keep the live calendar ids – the old ones may already have been deleted from Google
      const { calendarEventId: _e, calendarPrepIds: _p, ...rest } = values;
      void _e;
      void _p;
      await db.update(schema.items).set({ ...rest, updatedAt: new Date() }).where(eq(schema.items.id, id));
    } else {
      await db.insert(schema.items).values({ ...values, calendarEventId: null, calendarPrepIds: [], updatedAt: new Date() });
    }
    restored.push(id);
  }
  return { restored, removed };
}

export async function markUndone(id: string) {
  const db = await getDb();
  await db.update(schema.activity).set({ undoneAt: new Date() }).where(and(eq(schema.activity.id, id), isNull(schema.activity.undoneAt)));
}

export async function listActivity(opts: { since?: Date; limit?: number } = {}): Promise<Activity[]> {
  const db = await getDb();
  const q = db
    .select()
    .from(schema.activity)
    .where(opts.since ? gte(schema.activity.at, opts.since) : undefined)
    .orderBy(desc(schema.activity.at));
  return opts.limit ? q.limit(opts.limit) : q;
}
