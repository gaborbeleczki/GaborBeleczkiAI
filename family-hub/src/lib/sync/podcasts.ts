import "server-only";
import { and, eq, gte, inArray, sql } from "drizzle-orm";
import { getDb, schema } from "../db";
import { detectPodcast } from "../rules/podcast";
import { daysAgo, todayISO } from "../time";

/**
 * Turns podcast episodes found in recent mail into podcast items, once per email,
 * so the task decider can offer to put them on the Spotify listening list.
 * Works on the stored mail, so it runs whichever way the mail was processed.
 */
export async function scanPodcastMail(days = 30): Promise<string[]> {
  const db = await getDb();
  const e = schema.emails;
  const rows = await db
    .select({ id: e.id, subject: e.subject, fromName: e.fromName, fromEmail: e.fromEmail, text: e.excerpt, links: e.links, category: e.category })
    .from(e)
    .where(
      and(
        gte(e.receivedAt, daysAgo(days)),
        // cheap prefilter; detectPodcast makes the real decision
        sql`(${e.subject} ~* '(podcast|episode|epiz[óo]d|adás|listen|🎙|🎧|📻)' or ${e.links}::text ~* '(open\\.spotify\\.com/(episode|show)|spotify\\.link|podcasts\\.apple\\.com|overcast\\.fm|pca\\.st|castbox|podbean|buzzsprout|transistor\\.fm|simplecast|anchor\\.fm|captivate\\.fm|megaphone\\.fm)')`,
      ),
    )
    .limit(300);
  if (!rows.length) return [];
  const seen = new Set(
    (
      await db
        .select({ id: schema.items.sourceEmailId })
        .from(schema.items)
        .where(and(eq(schema.items.type, "podcast"), inArray(schema.items.sourceEmailId, rows.map((r) => r.id))))
    ).map((r) => r.id),
  );
  const created: string[] = [];
  for (const r of rows) {
    if (seen.has(r.id)) continue;
    const hit = detectPodcast(r);
    if (!hit) continue;
    const [row] = await db
      .insert(schema.items)
      .values({
        type: "podcast",
        area: "media",
        title: hit.episode,
        details: (r.text ?? "").replace(/\s+/g, " ").trim().slice(0, 400) || null,
        url: hit.url,
        source: "email",
        sourceEmailId: r.id,
        sourceContact: hit.show,
        confidence: 0.6,
        date: todayISO(),
        meta: { show: hit.show, episodeTitle: hit.episode, spotifyQuery: hit.query, emailIds: [r.id] },
      })
      .returning({ id: schema.items.id });
    created.push(row.id);
  }
  return created;
}
