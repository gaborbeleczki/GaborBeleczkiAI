import { describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { facebookUrl, sourceLink } from "@/lib/source-link";

process.env.PGLITE_DIR = "memory://";

const POST = "https://facebook.com/groups/1/permalink/2/";

describe("source links", () => {
  it("links to the mail or to the Facebook post", () => {
    expect(sourceLink({ source: "email", sourceEmailId: "m1", url: null }, null)?.kind).toBe("mail");
    expect(sourceLink({ source: "facebook", sourceEmailId: null, url: POST }, null)).toEqual({ href: POST, kind: "facebook", label: "Facebook-poszt" });
    expect(sourceLink({ source: "manual", sourceEmailId: null, url: POST }, null)).toBeNull();
  });
  it("accepts only real Facebook addresses", () => {
    expect(facebookUrl("https://www.facebook.com/groups/1")).toBe("https://www.facebook.com/groups/1");
    for (const u of ["javascript:alert(1)", "http://facebook.com/x", "https://facebook.com.evil.example/x", "https://notfacebook.com/x", "", null]) expect(facebookUrl(u)).toBeNull();
  });
});

describe("Facebook events are handled once", async () => {
  const { getDb, schema } = await import("@/lib/db");
  const { recentGroupPosts } = await import("@/lib/queries");
  const item = (n: number) => sql`insert into items (type, title, source, meta) values ('task', 'Teszt', 'facebook', ${JSON.stringify({ fbKey: `ev1:${n}` })}::jsonb) on conflict do nothing returning id`;

  it("never creates the same item twice, but allows several items from one post", async () => {
    const db = await getDb();
    const run = async (n: number) => ((await db.execute(item(n))) as unknown as { rows: unknown[] }).rows.length;
    expect([await run(1), await run(1), await run(2)]).toEqual([1, 0, 1]);
  });

  it("does not affect items without a Facebook key", async () => {
    const { insertItem } = await import("@/lib/items/repo");
    await insertItem({ type: "task", title: "A" });
    await insertItem({ type: "task", title: "B" });
  });

  it("lists teacher posts separately and hides noise", async () => {
    const db = await getDb();
    const at = new Date();
    await db.insert(schema.groupPosts).values([
      { eventId: "t", groupName: "Osztály", kidIds: ["bence"], author: "Tanító", isTeacher: true, occurredAt: at, kind: "info" },
      { eventId: "p", groupName: "Osztály", kidIds: ["bence"], author: "Szülő", occurredAt: at, kind: "decision" },
      { eventId: "n", groupName: "Osztály", kidIds: ["bence"], occurredAt: at },
    ]);
    expect((await recentGroupPosts(7)).map((p) => p.eventId).sort()).toEqual(["p", "t"]);
    expect((await recentGroupPosts(7, { teachersOnly: true })).map((p) => p.eventId)).toEqual(["t"]);
  });
});
