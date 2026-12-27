"use server";

import { revalidatePath } from "next/cache";
import { eq, inArray } from "drizzle-orm";
import { requireUser } from "./auth/session";
import { getDb, schema } from "./db";
import { aiConfigured } from "./ai/client";
import { parseQuickAdd } from "./ai/tasks";
import { ruleQuickAdd } from "./rules/extract";
import { applyDrafts, deleteItem, getItem, getItems, insertItem, updateItem } from "./items/repo";
import { getFamily, getPrefs, saveFamily, savePrefs } from "./kv";
import { normalizeFamily } from "./family/normalize";
import { googleConnection, resetGoogleTokenCache } from "./google/oauth";
import { syncCalendarFor } from "./sync/run";
import { findEpisodeInShow, resolveSpotifyLink, spotifyLinksIn } from "./spotify-link";
import { addEpisodeToPlaylist, findEpisode, parsePlaylistId, playlistUrl, spotifySearchUrl, spotifyStatus } from "./spotify";
import { episodeQueries } from "./rules/podcast";
import type { Item } from "./db/schema";
import { deleteToken } from "./tokens";
import { huDate, isHHMM, isISODate, todayISO } from "./time";
import type { Preferences } from "./family/types";
import type { TriageAction } from "./attention";
import { calendarLines, describeItem, fail, hrefFor, type Outcome } from "./outcome";
import { getActivity, logActivity, markUndone, restoreBefore, snapshot, type Before } from "./activity";
import { setWorkoutDone } from "./training/store";
import { isWorkoutId } from "./training/plan";
import { connectICloud, disconnectICloud, refreshICloudCalendars, setICloudCalendar } from "./icloud/store";
import { CalDavError } from "./icloud/caldav";
import { canonicalEmail } from "./events/classify";

function refreshAll() {
  revalidatePath("/", "layout");
}

/** Log a successful action (with the state before it) so it shows in Előzmények and can be undone. */
async function record(action: string, ids: string[], before: Before | null, outcome: Outcome, actor?: string | null): Promise<Outcome> {
  if (!outcome.ok) return outcome;
  try {
    const activityId = await logActivity({ action, itemIds: ids, outcome, before, actor });
    return { ...outcome, activityId };
  } catch {
    return outcome; // never fail the user's action because logging failed
  }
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
  const user = await requireUser();
  const before = await snapshot([id]);
  const item = await updateItem(id, { status: done ? "done" : "open", completedAt: done ? new Date() : null });
  if (!item) return fail("A tétel már nem létezik.");
  const money = item.type === "payment" || item.type === "bill";
  if (money) await updateItem(id, { paidAt: done ? new Date() : null });
  await maybeCalendar([id]);
  refreshAll();
  if (!done) return record("reopen", [id], before, await outcomeFor(id, `Újra nyitott: ${item.title}`, ["Visszakerült a nyitott tételek közé."], "info"), user.email);
  return record(
    money ? "paid" : "done",
    [id],
    before,
    await outcomeFor(id, money ? `Fizetve: ${item.title}` : `Kész: ${item.title}`, [money ? "Befizetve jelölve, mai dátummal." : "Kipipálva."]),
    user.email,
  );
}

const STATUS_TEXT: Record<string, [string, string]> = {
  open: ["Újra nyitott", "Visszakerült a nyitott tételek közé."],
  waiting: ["Várakozik", "Valaki másra vársz vele – a Teendők › Várakozik részben találod."],
  done: ["Kész", "Kipipálva."],
  dismissed: ["Nem releváns", "Elrejtve a listákból és a naptárból."],
};

const STATUS_ACTION: Record<string, string> = { open: "reopen", waiting: "waiting", done: "done", dismissed: "dismiss" };

export async function setStatus(id: string, status: "open" | "waiting" | "done" | "dismissed"): Promise<Outcome> {
  const user = await requireUser();
  const before = await snapshot([id]);
  const item = await updateItem(id, { status, completedAt: status === "done" ? new Date() : null, needsReview: false });
  if (!item) return fail("A tétel már nem létezik.");
  await maybeCalendar([id]);
  refreshAll();
  const [t, line] = STATUS_TEXT[status];
  return record(STATUS_ACTION[status], [id], before, await outcomeFor(id, `${t}: ${item.title}`, [line], status === "done" ? "ok" : "info"), user.email);
}

export async function approveItem(id: string): Promise<Outcome> {
  const user = await requireUser();
  const item = await getItem(id);
  if (!item) return fail("A tétel már nem létezik.");
  const before = await snapshot([id]);
  await updateItem(id, { needsReview: false, confidence: Math.max(item.confidence ?? 0, 0.95) });
  await maybeCalendar([id]);
  refreshAll();
  return record("ack", [id], before, await outcomeFor(id, `Jóváhagyva: ${item.title}`, ["Kikerült az átnézendők közül."]), user.email);
}

export async function pushToCalendar(id: string): Promise<Outcome> {
  const user = await requireUser();
  const before = await snapshot([id]);
  const item = await updateItem(id, { needsReview: false });
  if (!item) return fail("A tétel már nem létezik.");
  try {
    await syncCalendarFor([id], { force: true });
  } catch {
    // stored on the item, reported below
  }
  refreshAll();
  const after = await getItem(id);
  return record("calendar", [id], before, await outcomeFor(id, `Naptárba került: ${item.title}`, [], after?.calendarError ? "warn" : "ok"), user.email);
}

export async function removeItem(id: string): Promise<Outcome> {
  const user = await requireUser();
  const before = await snapshot([id]);
  const item = await getItem(id);
  if (!item) return fail("A tétel már nem létezik.");
  await updateItem(id, { status: "dismissed" });
  await maybeCalendar([id]); // removes its calendar entries
  await deleteItem(id);
  refreshAll();
  return record("delete", [id], before, { ok: true, tone: "info", title: `Törölve: ${item.title}`, lines: ["Törölve a naptárbejegyzéseivel együtt. A Vissza gombbal visszaállítható."] }, user.email);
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
  let before: Before;
  if (id) {
    before = await snapshot([id]);
    await updateItem(id, values);
  } else {
    const row = await insertItem({ ...values, source: "manual", createdBy: user.email, confidence: 1 });
    itemId = row.id;
    before = { [row.id]: null };
  }
  if (itemId) await maybeCalendar([itemId]);
  refreshAll();
  if (!itemId) return fail("Nem sikerült menteni.");
  return record(id ? "edit" : "create", [itemId], before, await outcomeFor(itemId, `${id ? "Mentve" : "Létrehozva"}: ${values.title}`, []), user.email);
}

/** Feedback for a batch of newly created items: every created item is listed. */
async function outcomeForCreated(ids: string[], updated: string[] = []): Promise<Outcome> {
  if (!ids.length && !updated.length) {
    return { ok: false, tone: "warn", title: "Nem jött létre új tétel", lines: ["Nem találtam benne teendőt, dátumot vagy összeget. Írd le kicsit konkrétabban, vagy használd az „Új tétel” gombot."] };
  }
  const all = [...ids, ...updated];
  const [family, conn, rows] = await Promise.all([getFamily(), googleConnection(), getItems(all)]);
  const byId = new Map(rows.map((r) => [r.id, r]));
  const lines: string[] = [];
  for (const id of all) {
    const item = byId.get(id);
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
    return {
      ok: created.length + updated.length > 0,
      count: created.length,
      outcome: await record("create", created, created.length ? Object.fromEntries(created.map((c) => [c, null])) : null, await outcomeForCreated(created, updated), user.email),
    };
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
    return {
      ok: created.length + updated.length > 0,
      count: created.length,
      outcome: await record("create", created, created.length ? Object.fromEntries(created.map((c) => [c, null])) : null, await outcomeForCreated(created, updated), user.email),
    };
  } catch (e) {
    return { ok: false, count: 0, message: (e as Error).message, outcome: fail((e as Error).message) };
  }
}

type PodcastMeta = { spotifyQuery?: string; spotify_query?: string; show?: string; episodeTitle?: string; spotifyUri?: string; spotifyUrl?: string; emailIds?: string[] };

/** The English "show + episode" phrase the extractor wrote (older items have it as spotify_query). */
function podcastQuery(item: Item): string {
  const meta = (item.meta ?? {}) as PodcastMeta;
  return meta.spotifyQuery || meta.spotify_query || `${meta.show ?? ""} ${meta.episodeTitle || item.title}`.trim();
}

/**
 * Where "Megnyitás" should take you when the Spotify API is unavailable: the episode itself, found
 * through the Spotify link in the newsletter (and, if that's the show, the show's episode list),
 * else the show, else Spotify's search. The answer is remembered on the item.
 */
async function podcastSpotifyUrl(item: Item): Promise<string> {
  const meta = (item.meta ?? {}) as PodcastMeta;
  if (meta.spotifyUrl) return meta.spotifyUrl;
  if (meta.spotifyUri?.startsWith("spotify:episode:")) return `https://open.spotify.com/episode/${meta.spotifyUri.slice(16)}`;
  const emailIds = [item.sourceEmailId, ...(meta.emailIds ?? [])].filter((x): x is string => Boolean(x));
  let show: string | null = null;
  if (emailIds.length) {
    const rows = await (await getDb()).select({ links: schema.emails.links }).from(schema.emails).where(inArray(schema.emails.id, emailIds));
    const slug = item.url ? (new URL(item.url).pathname.split("/").filter(Boolean).pop() ?? "").replace(/-/g, " ") : "";
    for (const href of rows.flatMap((r) => spotifyLinksIn(r.links ?? []))) {
      const page = await resolveSpotifyLink(href);
      if (!page) continue;
      let episode = page.kind === "episode" ? page.url : null;
      if (!episode) {
        show ??= page.url;
        episode = (await findEpisodeInShow(page.id, [meta.episodeTitle ?? "", podcastQuery(item), slug, item.title]))?.url ?? null;
      }
      if (episode) {
        await updateItem(item.id, { meta: { ...item.meta, spotifyUrl: episode } });
        return episode;
      }
    }
  }
  return show ?? spotifySearchUrl(podcastQuery(item));
}

/** Finds a podcast item's episode on Spotify and puts it on the podcast listening list (once). */
async function putOnSpotifyList(item: Item, extraMeta: Record<string, unknown> = {}) {
  const meta = (item.meta ?? {}) as PodcastMeta;
  const episode = meta.episodeTitle || item.title;
  const query = podcastQuery(item);
  const hit = await findEpisode(episodeQueries(query, episode), meta.show);
  if (!hit) return null;
  const playlistId = await addEpisodeToPlaylist(hit.uri);
  await updateItem(item.id, {
    ...(extraMeta.triage ? { status: "done", completedAt: new Date(), needsReview: false } : {}),
    meta: { ...item.meta, ...extraMeta, spotifyUri: hit.uri, spotifyAddedAt: new Date().toISOString() },
    url: item.url ?? hit.url,
  });
  return { hit, playlistId };
}

export async function addPodcastToSpotify(id: string): Promise<{ ok: boolean; message: string; url?: string }> {
  await requireUser();
  const item = await getItem(id);
  if (!item) return { ok: false, message: "Nem található." };
  try {
    const r = await putOnSpotifyList(item);
    if (!r) return { ok: false, message: "Nem találtam ezt az epizódot a Spotify-on." };
    refreshAll();
    return { ok: true, message: `Hozzáadva: ${r.hit.name}`, url: r.hit.url ?? undefined };
  } catch (e) {
    return { ok: false, message: (e as Error).message, url: await podcastSpotifyUrl(item).catch(() => spotifySearchUrl(podcastQuery(item))) };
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
  const before = await getPrefs();
  const saved = { ...before, ...patch };
  await savePrefs(patch);
  // a new target calendar: move what is already placed right away
  if (saved.calendarId !== before.calendarId && saved.autoCalendar) await syncCalendarFor(undefined);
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
  if (provider === "google") resetGoogleTokenCache();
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
  const user = await requireUser();
  const before = await snapshot([id]);
  const tomorrow = new Date(Date.now() + 86_400_000);
  const iso = todayISO(tomorrow);
  const item = await updateItem(id, { date: iso, datePrecision: "exact" });
  if (!item) return fail("A tétel már nem létezik.");
  await maybeCalendar([id]);
  refreshAll();
  return record("reschedule", [id], before, await outcomeFor(id, `Holnapra téve: ${item.title}`, []), user.email);
}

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
): Promise<{ ok: boolean; outcome: Outcome }> {
  const user = await requireUser();
  const item = await getItem(id);
  if (!item) return { ok: false, outcome: fail("A tétel már nem létezik (lehet, hogy közben törölték).") };
  const before = await snapshot([id]);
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
    case "spotify": {
      const st = await spotifyStatus();
      if (!st.connected) return { ok: false, outcome: fail("A Spotify nincs összekapcsolva. Beállítások › Kapcsolatok › Spotify.") };
      try {
        const r = await putOnSpotifyList(item, { triage: triaged.triage });
        if (!r) return { ok: false, outcome: fail(`Nem találtam a Spotify-on: „${item.title}”. Elvetheted, vagy később újra próbálhatod.`) };
        outcome = {
          ok: true,
          tone: "ok",
          title: `Spotify listán: ${r.hit.name}`,
          lines: [`${r.hit.showName ? `${r.hit.showName} · ` : ""}${r.hit.durationMin ? `${r.hit.durationMin} perc · ` : ""}a „${(await getPrefs()).spotifyPlaylistName}” listára került.`],
          href: playlistUrl(r.playlistId),
        };
      } catch (e) {
        // the card should still get the user to the episode itself
        const href = await podcastSpotifyUrl(item).catch(() => spotifySearchUrl(podcastQuery(item)));
        const what = href.includes("/episode/") ? "Az epizód megnyitható a Spotify-ban" : href.includes("/show/") ? "A műsor megnyitható a Spotify-ban" : "A Spotify keresője megnyitható";
        return { ok: false, outcome: { ...fail((e as Error).message), href, lines: [(e as Error).message, `${what}: „Megnyitás”.`] } };
      }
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
  return { ok: true, outcome: await record(action, [id], before, outcome, user.email) };
}

/** Undo any logged action: items go back to their previous state (created ones are removed, deleted ones return). */
export async function undoActivity(activityId: string): Promise<Outcome> {
  const user = await requireUser();
  const a = await getActivity(activityId);
  if (!a) return fail("Ez a művelet már nem található.");
  if (a.undoneAt) return { ok: false, tone: "info", title: "Már visszavontad", lines: [a.title] };
  if (!a.undoable || !a.before) return fail("Ezt a műveletet nem lehet visszavonni.");
  const { restored, removed } = await restoreBefore(a.before as Before);
  for (const r of removed) {
    await updateItem(r.id, { status: "dismissed" });
    await maybeCalendar([r.id]);
    await deleteItem(r.id);
  }
  await maybeCalendar(restored);
  await markUndone(a.id);
  refreshAll();
  const family = await getFamily();
  const lines: string[] = [];
  for (const id of restored) {
    const it = await getItem(id);
    if (it) lines.push(`↺ ${it.title} — ${describeItem(it, family)}`);
  }
  for (const r of removed) lines.push(`－ ${r.title} (eltávolítva)`);
  const outcome: Outcome = { ok: true, tone: "info", title: `Visszavonva: ${a.title}`, lines, href: "/elozmenyek" };
  try {
    await logActivity({ action: "undo", itemIds: [...restored, ...removed.map((r) => r.id)], outcome, before: null, actor: user.email, undoable: false });
  } catch {
    // logging is best effort
  }
  return outcome;
}

/** Tick (or un-tick) a planned training session. */
export async function toggleWorkoutDone(id: string, done: boolean): Promise<Outcome> {
  await requireUser();
  if (!isWorkoutId(id)) return fail("Érvénytelen edzés.");
  await setWorkoutDone(id, done);
  revalidatePath("/", "layout");
  return done
    ? { ok: true, tone: "ok", title: "Edzés kipipálva", lines: ["Szép munka! Bekerült az edzésnaplóba."], href: `/edzes/${id}` }
    : { ok: true, tone: "info", title: "Edzés visszanyitva", lines: ["Újra teendőként szerepel."], href: `/edzes/${id}` };
}

// ---- iCloud calendars (read-only) ----

/** Only the family's parents can have an iCloud calendar attached. */
async function parentEmail(owner: string): Promise<string | null> {
  const family = await getFamily();
  const p = family.parents.find((x) => x.email && canonicalEmail(x.email) === canonicalEmail(owner));
  return p ? p.email : null;
}

/** App-specific passwords look like "abcd-efgh-ijkl-mnop"; a normal Apple ID password is never accepted. */
const APP_PASSWORD = /^[a-z]{4}-?[a-z]{4}-?[a-z]{4}-?[a-z]{4}$/i;

export async function connectICloudAccount(owner: string, appleId: string, password: string): Promise<Outcome> {
  await requireUser();
  const email = await parentEmail(owner);
  if (!email) return fail("Ismeretlen szülő.");
  const id = appleId.trim();
  const pw = password.trim();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(id)) return fail("Add meg az Apple ID e-mail-címét.");
  if (!APP_PASSWORD.test(pw)) {
    return fail("Ez nem alkalmazásspecifikus jelszó. Az Apple ID rendes jelszavát ne add meg – készíts egyet az account.apple.com → Bejelentkezés és biztonság → Alkalmazásspecifikus jelszavak menüben (formája: abcd-efgh-ijkl-mnop).");
  }
  try {
    const a = await connectICloud(email, id, pw);
    refreshAll();
    const on = a.calendars.filter((c) => c.enabled);
    return {
      ok: true,
      tone: "ok",
      title: "iCloud-naptár összekapcsolva",
      lines: [
        `${a.calendars.length} naptár található, ebből ${on.length} jelenik meg: ${on.map((c) => c.name).join(", ") || "–"}.`,
        "Csak olvasunk: a Family Hub nem ír és nem töröl az iCloudban.",
      ],
      href: "/naptar",
    };
  } catch (e) {
    return fail(e instanceof CalDavError ? e.message : "Nem sikerült csatlakozni az iCloudhoz.");
  }
}

export async function disconnectICloudAccount(owner: string): Promise<Outcome> {
  await requireUser();
  const email = await parentEmail(owner);
  if (!email) return fail("Ismeretlen szülő.");
  await disconnectICloud(email);
  refreshAll();
  return { ok: true, tone: "info", title: "iCloud-naptár leválasztva", lines: ["A tárolt alkalmazásspecifikus jelszót töröltük. Az Apple-fiókodban vissza is vonhatod."] };
}

export async function toggleICloudCalendar(owner: string, url: string, enabled: boolean): Promise<Outcome> {
  await requireUser();
  const email = await parentEmail(owner);
  if (!email) return fail("Ismeretlen szülő.");
  await setICloudCalendar(email, url, enabled);
  refreshAll();
  return { ok: true, tone: "ok", title: enabled ? "Naptár bekapcsolva" : "Naptár kikapcsolva", lines: [] };
}

export async function refreshICloudAccount(owner: string): Promise<Outcome> {
  await requireUser();
  const email = await parentEmail(owner);
  if (!email) return fail("Ismeretlen szülő.");
  try {
    const a = await refreshICloudCalendars(email);
    refreshAll();
    if (!a) return fail("Nincs összekapcsolt iCloud-fiók.");
    return { ok: true, tone: "ok", title: "Naptárlista frissítve", lines: [`${a.calendars.length} naptár az iCloudban.`] };
  } catch (e) {
    return fail(e instanceof CalDavError ? e.message : "Nem sikerült elérni az iCloudot.");
  }
}
