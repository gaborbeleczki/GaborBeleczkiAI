import { NextResponse } from "next/server";
import { and, desc, gte, inArray } from "drizzle-orm";
import { getSessionUser } from "@/lib/auth/session";
import { getDb, schema } from "@/lib/db";
import { getFamily } from "@/lib/kv";
import { describeItem, type Outcome } from "@/lib/outcome";
import { runMailSync } from "@/lib/sync/run";

export const maxDuration = 300;

export async function POST() {
  if (!(await getSessionUser())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const started = new Date();
  const result = await runMailSync({ trigger: "manual" });
  if ("locked" in result) {
    const outcome: Outcome = { ok: true, tone: "info", title: "Már fut egy szinkron", lines: ["Egy másik szinkron épp dolgozik – pár perc múlva frissítsd az oldalt."] };
    return NextResponse.json({ ...result, outcome });
  }

  // tell the user exactly what this run created
  const db = await getDb();
  const [family, created, mails] = await Promise.all([
    getFamily(),
    db.select().from(schema.items).where(gte(schema.items.createdAt, started)).orderBy(desc(schema.items.createdAt)).limit(12),
    db
      .select({ subject: schema.emails.subject, status: schema.emails.status })
      .from(schema.emails)
      .where(and(gte(schema.emails.createdAt, started), inArray(schema.emails.status, ["processed", "awaiting_ai", "pending"])))
      .limit(50),
  ]);
  const lines: string[] = [];
  lines.push(result.fresh ? `${result.fresh} új levél érkezett.` : "Nincs új levél.");
  const waiting = mails.filter((m) => m.status === "awaiting_ai").length;
  if (waiting) lines.push(`${waiting} levél a reggeli Claude-feldolgozásra vár (teendők, idézetek, összefoglaló).`);
  for (const i of created) lines.push(`＋ ${i.title} — ${describeItem(i, family)}`);
  if (result.updated) lines.push(`↻ ${result.updated} meglévő tétel frissült.`);
  if (result.completed) lines.push(`✓ ${result.completed} tétel automatikusan lezárva (pl. befizetés visszaigazolás).`);
  if (result.errors?.length) lines.push(`⚠️ ${result.errors.length} hiba: ${String(result.errors[0]).slice(0, 140)}`);
  const outcome: Outcome = {
    ok: true,
    tone: result.errors?.length ? "warn" : created.length ? "ok" : "info",
    title: created.length ? `Szinkron kész – ${created.length} új tétel` : "Szinkron kész",
    lines,
    href: created.length ? "/teendok" : undefined,
  };
  return NextResponse.json({ ...result, outcome });
}
