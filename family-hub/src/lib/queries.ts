import "server-only";
import { and, desc, eq, gte, inArray, ne } from "drizzle-orm";
import { getDb, schema } from "./db";
import { daysAgo } from "./time";

export async function recentEmails(days: number, opts: { categories?: string[]; limit?: number } = {}) {
  const db = await getDb();
  return db
    .select()
    .from(schema.emails)
    .where(and(gte(schema.emails.receivedAt, daysAgo(days)), opts.categories ? inArray(schema.emails.category, opts.categories) : undefined))
    .orderBy(desc(schema.emails.receivedAt))
    .limit(opts.limit ?? 150);
}

/** Posts worth showing from the class Facebook groups, newest first. */
export async function recentGroupPosts(days: number, opts: { teachersOnly?: boolean; limit?: number } = {}) {
  const db = await getDb();
  return db
    .select()
    .from(schema.groupPosts)
    .where(
      and(
        gte(schema.groupPosts.occurredAt, daysAgo(days)),
        // a teacher's post is always listed, the parents' chatter only when it matters
        opts.teachersOnly ? eq(schema.groupPosts.isTeacher, true) : undefined,
        ne(schema.groupPosts.kind, "noise"),
      ),
    )
    .orderBy(desc(schema.groupPosts.occurredAt))
    .limit(opts.limit ?? 60);
}

export async function recentMedia(days: number, limit = 60) {
  const db = await getDb();
  return db
    .select()
    .from(schema.items)
    .where(and(inArray(schema.items.type, ["reading", "podcast"]), inArray(schema.items.status, ["open", "done"]), gte(schema.items.createdAt, daysAgo(days))))
    .orderBy(desc(schema.items.confidence))
    .limit(limit);
}

/** Sender + recipients of the mails items came from (for "whose event is this?"). */
export async function mailParticipants(ids: string[]): Promise<Map<string, { from: string | null; to: string[] }>> {
  const out = new Map<string, { from: string | null; to: string[] }>();
  if (!ids.length) return out;
  const db = await getDb();
  const rows = await db
    .select({ id: schema.emails.id, from: schema.emails.fromEmail, to: schema.emails.toEmails })
    .from(schema.emails)
    .where(inArray(schema.emails.id, ids));
  for (const r of rows) out.set(r.id, { from: r.from, to: r.to });
  return out;
}
