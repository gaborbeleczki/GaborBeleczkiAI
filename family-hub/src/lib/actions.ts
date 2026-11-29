"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { requireUser } from "./auth/session";
import { getDb, schema } from "./db";
import { aiConfigured } from "./ai/client";
import { parseQuickAdd } from "./ai/tasks";
import { ruleQuickAdd } from "./rules/extract";
import { applyDrafts, deleteItem, getItem, insertItem, updateItem } from "./items/repo";
import { getFamily, getPrefs, saveFamily, savePrefs } from "./kv";
import { normalizeFamily } from "./family/normalize";
import { googleConnection } from "./google/oauth";
import { syncCalendarFor } from "./sync/run";
import { addEpisodeToPlaylist, parsePlaylistId, searchEpisode } from "./spotify";
import { deleteToken } from "./tokens";
import { huDate, isHHMM, isISODate, todayISO } from "./time";
import type { Preferences } from "./family/types";
import type { TriageAction } from "./attention";
import { calendarLines, describeItem, fail, hrefFor, type Outcome } from "./outcome";

function refreshAll() {
  revalidatePath("/", "layout");
}

async function maybeCalendar(ids: string[]) {
  const [prefs, conn] = await Promise.all([getPrefs(), googleConnection()]);
  if (!prefs.autoCalendar || !conn.hasCalendar) return;
  try {
    await syncCalendarFor(ids);
  } catch {
    // calendar errors are stored on the item; never block the UI action
  }
}

export async function toggleDone(id: string, done: boolean): Promise<Outcome> {
  await requireUser();
  const item = await updateItem(id, { status: done ? "done" : "open", completedAt: done ? new Date() : null });
  if (!item) return fail("A tétel már nem létezik.");
  const money = item.type === "payment" || item.type === "bill";
  if (money) await updateItem(id, { paidAt: done ? new Date() : null });
  await maybeCalendar([id]);
  refreshAll();
  if (!done) return outcomeFor(id, `Újra nyitott: ${item.title}`, ["Visszakerült a nyitott tételek közé."], "info");
  return outcomeFor(id, money ? `Fizetve: ${item.title}` : `Kész: ${item.title}`, [money ? "Befizetve jelölve, mai dátummal." : "Kipipálva."]);
}

const STATUS_TEXT: Record<string, [string, string]> = {
  open: ["Újra nyitott", "Visszakerült a nyitott tételek közé."],
  waiting: ["Várakozik", "Valaki másra vársz vele – a Teendők › Várakozik részben találod."],
  done: ["Kész", "Kipipálva."],
  dismissed: ["Nem releváns", "Elrejtve a listákból és a naptárból."],
};

export async function setStatus(id: string, status: "open" | "waiting" | "done" | "dismissed"): Promise<Outcome> {
  await requireUser();
  const item = await updateItem(id, { status, completedAt: status === "done" ? new Date() : null, needsReview: false });
  if (!item) return fail("A tétel már nem létezik.");
  await maybeCalendar([id]);
  refreshAll();
  const [t, line] = STATUS_TEXT[status];
  return outcomeFor(id, `${t}: ${item.title}`, [line], status === "done" ? "ok" : "info");
}

export async function approveItem(id: string): Promise<Outcome> {
  await requireUser();
  const item = await getItem(id);
  if (!item) return fail("A tétel már nem létezik.");
  await updateItem(id, { needsReview: false, confidence: Math.max(item.confidence ?? 0, 0.95) });
  await maybeCalendar([id]);
  refreshAll();
  return outcomeFor(id, `Jóváhagyva: ${item.title}`, ["Kikerült az átnézendők közül."]);
}

export async function pushToCalendar(id: string): Promise<Outcome> {
  await requireUser();
  const item = await updateItem(id, { needsReview: false });
  if (!item) return fail("A tétel már nem létezik.");
  try {
    await syncCalendarFor([id], { force: true });
  } catch {
    // stored on the item, reported below
  }
  refreshAll();
  const after = await getItem(id);
  return outcomeFor(id, `Naptárba került: ${item.title}`, [], after?.calendarError ? "warn" : "ok");
}

export async function removeItem(id: string): Promise<Outcome> {
  await requireUser();
  const item = await getItem(id);
  await setStatus(id, "dismissed");
  await deleteItem(id);
  refreshAll();
  return { ok: true, tone: "info", title: `Törölve: ${item?.title ?? "tétel"}`, lines: ["Véglegesen törölve, a naptárbejegyzéseivel együtt."] };
}

const TYPES = ["task", "event", "reminder", "assessment", "payment", "bill"];

/** Create or edit an item from the editor dialog. */
export async function saveItemForm(formData: FormData): Promise<Outcome> {
  const user = await requireUser();
  const family = await getFamily();
  const get = (k: string) => {
    const v = formData.get(k);
    return typeof v === "string" && v.trim() ? v.trim() : null;
  };
  const id = get("id");
  const type = TYPES.includes(get("type") ?? "") ? get("type")! : "task";
  const kidIds = formData.getAll("kidIds").map(String).filter((k) => family.kids.some((x) => x.id === k));
  const date = isISODate(get("date")) ? get("date") : null;
  const amountRaw = get("amount");
  const amount = amountRaw ? Number(amountRaw.replace(/\s/g, "").replace(",", ".")) : null;
  const values = {
    type,
    area: get("area") ?? (type === "bill" ? "finance" : kidIds.length ? "school" : "home"),
    title: get("title") ?? "Új teendő",
    details: get("details"),
    kidIds,
    category: get("category"),
    subject: get("subject"),
    assessmentKind: type === "assessment" ? (get("assessmentKind") ?? "egyeb") : null,
    topics: get("topics"),
    date,
    time: date && isHHMM(get("time")) ? get("time") : null,
    endDate: isISODate(get("endDate")) ? get("endDate") : null,
    datePrecision: date ? (get("datePrecision") ?? "exact") : "unknown",
    priority: get("priority") ?? "normal",
    amount: amount != null && Number.isFinite(amount) ? amount : null,
    currency: amount != null ? (get("currency") ?? "HUF") : null,
    payee: get("payee"),
    paymentInfo: get("account") || get("reference") ? { account: get("account"), reference: get("reference") } : null,
    needsReview: false,
  };
  let itemId = id;
  if (id) {
    await updateItem(id, values);
  } else {
    const row = await insertItem({ ...values, source: "manual", createdBy: user.email, confidence: 1 });
    itemId = row.id;
  }
  if (itemId) await maybeCalendar([itemId]);
  refreshAll();
  if (!itemId) return fail("Nem sikerült menteni.");
  return outcomeFor(itemId, `${id ? "Mentve" : "Létrehozva"}: ${values.title}`, []);
}

/** Feedback for a batch of newly created items: every created item is listed. */
async function outcomeForCreated(ids: string[], updated: string[] = []): Promise<Outcome> {
  if (!ids.length && !updated.length) {
    return { ok: false, tone: "warn", title: "Nem jött létre új tétel", lines: ["Nem találtam benne teendőt, dátumot vagy összeget. Írd le kicsit konkrétabban, vagy használd az „Új tétel” gombot."] };
  }
  const [family, conn] = await Promise.all([getFamily(), googleConnection()]);
  const lines: string[] = [];
  for (const id of [...ids, ...updated]) {
    const item = await getItem(id);
    if (!item) continue;
    lines.push(`${ids.includes(id) ? "＋" : "↻"} ${item.title} — ${describeItem(item, family)}`);
    lines.push(...calendarLines(item, conn.hasCalendar).map((l) => `   ${l}`));
  }
  const title = ids.length ? `Létrehozva: ${ids.length} tétel` : `Frissítve: ${updated.length} meglévő tétel`;
  return { ok: true, tone: "ok", title: updated.length && ids.length ? `${title}, ${updated.length} frissítve` : title, lines, href: "/teendok" };
}

export async function quickAdd(text: string): Promise<{ ok: boolean; count: number; message?: string; outcome: Outcome }> {
  const user = await requireUser();
  const t = text.trim();
  if (!t) return { ok: false, count: 0, outcome: fail("Üres szöveg – írd be, mit rögzítsek.") };
  const family = await getFamily();
  if (!aiConfigured()) {
    const prefs = await getPrefs();
    const { created, updated } = await applyDrafts({
      drafts: [ruleQuickAdd(t, family)],
      emailId: null,
      contactName: null,
      knownKidIds: family.kids.map((k) => k.id),
      minConfidence: prefs.minConfidenceForAuto,
      source: "manual",
      createdBy: user.email,
    });
    await maybeCalendar(created);
    refreshAll();
    return { ok: created.length + updated.length > 0, count: created.length, outcome: await outcomeForCreated(created, updated) };
  }
  try {
    const res = await parseQuickAdd(t, family);
    const prefs = await getPrefs();
    const { created, updated } = await applyDrafts({
      drafts: res.items.map((d) => ({ ...d, confidence: Math.max(d.confidence, 0.9), existing_item_id: "" })),
      emailId: null,
      contactName: null,
      knownKidIds: family.kids.map((k) => k.id),
      minConfidence: prefs.minConfidenceForAuto,
      source: "manual",
      createdBy: user.email,
    });
    await maybeCalendar(created);
    refreshAll();
    return { ok: created.length + updated.length > 0, count: created.length, outcome: await outcomeForCreated(created, updated) };
  } catch (e) {
    return { ok: false, count: 0, message: (e as Error).message, outcome: fail((e as Error).message) };
  }
}

export async function addPodcastToSpotify(id: string): Promise<{ ok: boolean; message: string; url?: string }> {
  await requireUser();
  const item = await getItem(id);
  if (!item) return { ok: false, message: "Nem található." };
  const query = item.meta?.spotifyQuery || `${item.meta?.show ?? ""} ${item.title}`.trim();
  try {
    const hit = await searchEpisode(query);
    if (!hit) return { ok: false, message: "Nem találtam ezt az epizódot a Spotify-on." };
    await addEpisodeToPlaylist(hit.uri);
    await updateItem(id, {
      meta: { ...item.meta, spotifyUri: hit.uri, spotifyAddedAt: new Date().toISOString() },
      url: item.url ?? hit.url,
    });
    refreshAll();
    return { ok: true, message: `Hozzáadva: ${hit.name}`, url: hit.url ?? undefined };
  } catch (e) {
    return { ok: false, message: (e as Error).message };
  }
}

export async function saveFamilyJson(json: string): Promise<{ ok: boolean; message: string }> {
  await requireUser();
  try {
    const parsed = JSON.parse(json) as Record<string, unknown>;
    const current = await getFamily();
    const fam = normalizeFamily({ ...parsed, aiNotes: typeof parsed.aiNotes === "string" ? parsed.aiNotes : current.aiNotes });
    await saveFamily(fam);
    refreshAll();
    return { ok: true, message: `Mentve: ${fam.kids.length} gyerek, ${fam.contacts.length} kapcsolat.` };
  } catch (e) {
    return { ok: false, message: `Hibás JSON: ${(e as Error).message}` };
  }
}

export async function savePreferencesForm(formData: FormData) {
  await requireUser();
  const g = (k: string) => (typeof formData.get(k) === "string" ? String(formData.get(k)).trim() : "");
  const patch: Partial<Preferences> = {};
  if (g("calendarId")) patch.calendarId = g("calendarId");
  const read = formData.getAll("readCalendarIds").map(String).filter(Boolean);
  if (formData.has("readCalendarIdsPresent")) patch.readCalendarIds = read.length ? read : ["primary"];
  if (formData.has("autoCalendarPresent")) patch.autoCalendar = formData.get("autoCalendar") === "on";
  for (const k of ["studyWindowWeekdayFrom", "studyWindowWeekdayTo", "studyWindowWeekendFrom", "studyWindowWeekendTo", "eveningPrepTime"]) {
    if (g(k) && !isHHMM(g(k))) return;
  }
  if (g("studyWindowWeekdayFrom") && g("studyWindowWeekdayTo")) patch.studyWindowWeekday = [g("studyWindowWeekdayFrom"), g("studyWindowWeekdayTo")];
  if (g("studyWindowWeekendFrom") && g("studyWindowWeekendTo")) patch.studyWindowWeekend = [g("studyWindowWeekendFrom"), g("studyWindowWeekendTo")];
  if (g("eveningPrepTime")) patch.eveningPrepTime = g("eveningPrepTime");
  if (g("studyBlockMinutes")) patch.studyBlockMinutes = Math.max(10, Math.min(120, Number(g("studyBlockMinutes")) || 30));
  if (formData.has("spotifyPlaylistId")) patch.spotifyPlaylistId = parsePlaylistId(g("spotifyPlaylistId"));
  await savePrefs(patch);
  refreshAll();
}

export async function saveAiNotes(notes: string) {
  await requireUser();
  const fam = await getFamily();
  await saveFamily({ ...fam, aiNotes: notes.slice(0, 4000) });
  refreshAll();
}

export async function disconnect(provider: "google" | "spotify") {
  await requireUser();
  await deleteToken(provider);
  refreshAll();
}

export async function resyncCalendarAll() {
  await requireUser();
  await syncCalendarFor(undefined, { force: true });
  refreshAll();
}

export async function retryEmail(id: string) {
  await requireUser();
  const db = await getDb();
  await db.update(schema.emails).set({ status: "pending", error: null }).where(eq(schema.emails.id, id));
  refreshAll();
}

export async function snoozeToTomorrow(id: string): Promise<Outcome> {
  await requireUser();
  const tomorrow = new Date(Date.now() + 86_400_000);
  const iso = todayISO(tomorrow);
  const item = await updateItem(id, { date: iso, datePrecision: "exact" });
  if (!item) return fail("A tétel már nem létezik.");
  await maybeCalendar([id]);
  refreshAll();
  return outcomeFor(id, `Holnapra téve: ${item.title}`, []);
}

export type TriageSnapshot = {
  status: string;
  priority: string;
  needsReview: boolean;
  date: string | null;
  datePrecision: string;
  paidAt: string | null;
  completedAt: string | null;
  meta: Record<string, unknown>;
};

/** Build the feedback the user sees after an action, from the item's state after the change. */
async function outcomeFor(id: string, title: string, extra: string[] = [], tone: Outcome["tone"] = "ok"): Promise<Outcome> {
  const [item, family, conn] = await Promise.all([getItem(id), getFamily(), googleConnection()]);
  if (!item) return { ok: true, tone, title, lines: extra };
  return { ok: true, tone, title, lines: [describeItem(item, family), ...extra, ...calendarLines(item, conn.hasCalendar)], href: hrefFor(item) };
}

/** One decision in the morning-scan deck. Returns the previous state (for undo) and what happened. */
export async function triageItem(
  id: string,
  action: TriageAction,
  opts: { date?: string } = {},
): Promise<{ ok: boolean; snapshot?: TriageSnapshot; outcome: Outcome }> {
  await requireUser();
  const item = await getItem(id);
  if (!item) return { ok: false, outcome: fail("A tétel már nem létezik (lehet, hogy közben törölték).") };
  const snapshot: TriageSnapshot = {
    status: item.status,
    priority: item.priority,
    needsReview: item.needsReview,
    date: item.date,
    datePrecision: item.datePrecision,
    paidAt: item.paidAt ? item.paidAt.toISOString() : null,
    completedAt: item.completedAt ? item.completedAt.toISOString() : null,
    meta: { ...(item.meta ?? {}) },
  };
  const now = new Date();
  const triaged = { ...(item.meta ?? {}), triage: { at: now.toISOString(), action } };
  const money = item.type === "payment" || item.type === "bill";
  const conn = await googleConnection();
  let outcome: Outcome;

  switch (action) {
    case "done":
    case "paid":
      await updateItem(id, { status: "done", completedAt: now, paidAt: money ? now : item.paidAt, needsReview: false, meta: triaged });
      await maybeCalendar([id]);
      outcome = await outcomeFor(
        id,
        money ? `Fizetve: ${item.title}` : `Kész: ${item.title}`,
        [money ? `Befizetés dátuma: ma (${huDate(todayISO())}). A Befizetések / Számlák listán „Fizetve” jelöléssel szerepel.` : "Kipipálva – a nyitott teendők közül eltűnt."],
      );
      break;
    case "dismiss":
      await updateItem(id, { status: "dismissed", needsReview: false, meta: triaged });
      await maybeCalendar([id]);
      outcome = { ok: true, tone: "info", title: `Elvetve: ${item.title}`, lines: ["Többé nem jelenik meg a listákban és a naptárban.", "Meggondoltad? Nyomd meg a Vissza gombot."] };
      break;
    case "star":
      await updateItem(id, { priority: "high", needsReview: false, meta: triaged });
      await maybeCalendar([id]);
      outcome = await outcomeFor(id, `Fontosnak jelölve: ${item.title}`, ["Előrébb kerül a „Ma a legfontosabb” listán, és piros „fontos” címkét kap."]);
      break;
    case "waiting":
      await updateItem(id, { status: "waiting", needsReview: false, meta: triaged });
      await maybeCalendar([id]);
      outcome = await outcomeFor(id, `Várakozik: ${item.title}`, ["Valaki másra vársz vele – a Teendők › Várakozik részben találod, a mai fókuszból kikerült."], "info");
      break;
    case "ack":
      await updateItem(id, { needsReview: false, meta: triaged });
      await maybeCalendar([id]);
      outcome = await outcomeFor(id, `Jóváhagyva: ${item.title}`, ["Marad így, nyitott tételként."]);
      break;
    case "calendar": {
      await updateItem(id, { needsReview: false, meta: triaged });
      if (!conn.hasCalendar) {
        outcome = await outcomeFor(id, `Jóváhagyva: ${item.title}`, ["⚠️ A Google Naptár nincs összekapcsolva, ezért naptárba nem került. Beállítások › Kapcsolatok."], "warn");
        break;
      }
      if (!item.date) {
        outcome = await outcomeFor(id, `Jóváhagyva: ${item.title}`, ["Nincs dátuma, ezért naptárba nem tettem. Szerkeszd, és adj meg dátumot."], "warn");
        break;
      }
      try {
        await syncCalendarFor([id], { force: true });
      } catch {
        // error is stored on the item and reported by calendarLines
      }
      const after = await getItem(id);
      outcome = await outcomeFor(id, `Naptárba került: ${item.title}`, [], after?.calendarError ? "warn" : "ok");
      break;
    }
    case "reschedule": {
      const target = opts.date && isISODate(opts.date) ? opts.date : todayISO(new Date(now.getTime() + 86_400_000));
      await updateItem(id, { date: target, endDate: null, datePrecision: "exact", needsReview: false, meta: triaged });
      await maybeCalendar([id]);
      const was = item.date && item.date !== target ? ` (korábban: ${huDate(item.date)})` : "";
      outcome = await outcomeFor(id, `Áthelyezve: ${item.title}`, [`Új dátum: ${huDate(target, { weekday: true })}${was}.`]);
      break;
    }
    case "later": {
      const until = todayISO(new Date(now.getTime() + 86_400_000));
      await updateItem(id, { meta: { ...(item.meta ?? {}), snoozeUntil: until } });
      outcome = { ok: true, tone: "info", title: `Később: ${item.title}`, lines: ["Holnap reggel újra a pakliba kerül. A dátuma és az állapota nem változott."] };
      break;
    }
  }
  refreshAll();
  return { ok: true, snapshot, outcome };
}

export async function undoTriage(id: string, s: TriageSnapshot): Promise<Outcome> {
  await requireUser();
  await updateItem(id, {
    status: s.status,
    priority: s.priority,
    needsReview: s.needsReview,
    date: s.date,
    datePrecision: s.datePrecision,
    paidAt: s.paidAt ? new Date(s.paidAt) : null,
    completedAt: s.completedAt ? new Date(s.completedAt) : null,
    meta: s.meta,
  });
  await maybeCalendar([id]);
  refreshAll();
  return outcomeFor(id, "Visszavonva", ["A tétel visszakerült korábbi állapotába, és újra a pakli tetején van."], "info");
}
