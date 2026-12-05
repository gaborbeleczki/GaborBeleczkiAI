import "server-only";
import { createHash } from "node:crypto";
import { canonicalEmail } from "../events/classify";
import type { GEvent } from "../google/calendar";
import { kvGet, kvSet } from "../kv";
import { deleteToken, loadToken, saveToken } from "../tokens";
import { CalDavError, discoverCalendars, fetchObjects, type CalDavCalendar } from "./caldav";
import { expandIcs } from "./ics";

/**
 * iCloud calendars of the parents, read-only. Which calendars to read lives in kv; the
 * app-specific password lives encrypted in oauth_tokens ("icloud:<parent>") and never leaves the server.
 */

export type ICloudCalendar = CalDavCalendar & { enabled: boolean };
export type ICloudAccount = {
  /** Canonical e-mail of the parent this iCloud account belongs to. */
  owner: string;
  appleId: string;
  homeUrl: string;
  calendars: ICloudCalendar[];
  connectedAt: string;
  lastError?: string | null;
  lastErrorAt?: string | null;
};

const KEY = "icloud_accounts";
const provider = (owner: string) => `icloud:${canonicalEmail(owner)}` as const;

export async function listICloudAccounts(): Promise<ICloudAccount[]> {
  return (await kvGet<ICloudAccount[]>(KEY)) ?? [];
}

async function saveAccounts(list: ICloudAccount[]) {
  await kvSet(KEY, list);
  memo.clear();
}

/** Birthdays and reminders-like calendars are noise in the agenda; everything else starts switched on. */
function defaultEnabled(c: CalDavCalendar): boolean {
  return !/születésnap|birthday|emlékeztet|reminder/i.test(c.name);
}

/** Checks the login against iCloud, then stores the account and its calendars. */
export async function connectICloud(owner: string, appleId: string, password: string): Promise<ICloudAccount> {
  const creds = { appleId: appleId.trim(), password: password.replace(/\s+/g, "") };
  const found = await discoverCalendars(creds);
  const list = await listICloudAccounts();
  const prev = list.find((a) => a.owner === canonicalEmail(owner));
  const account: ICloudAccount = {
    owner: canonicalEmail(owner),
    appleId: creds.appleId,
    homeUrl: found.homeUrl,
    calendars: found.calendars.map((c) => ({ ...c, enabled: prev?.calendars.find((p) => p.url === c.url)?.enabled ?? defaultEnabled(c) })),
    connectedAt: new Date().toISOString(),
    lastError: null,
  };
  await saveToken(provider(owner), { account: creds.appleId, refreshToken: creds.password });
  await saveAccounts([...list.filter((a) => a.owner !== account.owner), account]);
  return account;
}

export async function disconnectICloud(owner: string): Promise<void> {
  await deleteToken(provider(owner));
  await saveAccounts((await listICloudAccounts()).filter((a) => a.owner !== canonicalEmail(owner)));
}

export async function setICloudCalendar(owner: string, url: string, enabled: boolean): Promise<void> {
  const list = await listICloudAccounts();
  const a = list.find((x) => x.owner === canonicalEmail(owner));
  if (!a) return;
  a.calendars = a.calendars.map((c) => (c.url === url ? { ...c, enabled } : c));
  await saveAccounts(list);
}

/** Re-reads the calendar list (new or renamed calendars), keeping the on/off choices. */
export async function refreshICloudCalendars(owner: string): Promise<ICloudAccount | null> {
  const tok = await loadToken(provider(owner));
  if (!tok?.refreshToken || !tok.account) return null;
  return connectICloud(owner, tok.account, tok.refreshToken);
}

const short = (s: string) => createHash("sha256").update(s).digest("hex").slice(0, 10);

// iCloud is slower than Google; a page view reuses what this server instance fetched in the last few minutes
const TTL = 5 * 60_000;
const memo = new Map<string, { at: number; value: { events: GEvent[]; error: string | null } }>();

async function noteError(owner: string, message: string | null) {
  const list = await listICloudAccounts();
  const a = list.find((x) => x.owner === owner);
  if (!a || (a.lastError ?? null) === message) return;
  a.lastError = message;
  a.lastErrorAt = message ? new Date().toISOString() : null;
  await kvSet(KEY, list);
}

/** Events of every switched-on iCloud calendar in the window, tagged with the parent they belong to. */
export async function listICloudEvents(from: Date, to: Date): Promise<{ events: GEvent[]; error: string | null }> {
  const key = `${from.toISOString()}|${to.toISOString()}`;
  const hit = memo.get(key);
  if (hit && Date.now() - hit.at < TTL) return hit.value;

  const accounts = await listICloudAccounts();
  let error: string | null = null;
  const perAccount = await Promise.all(
    accounts.map(async (a) => {
      const tok = await loadToken(provider(a.owner));
      if (!tok?.refreshToken || !tok.account) return [] as GEvent[];
      const creds = { appleId: tok.account, password: tok.refreshToken };
      try {
        const lists = await Promise.all(
          a.calendars
            .filter((c) => c.enabled)
            .map(async (c) => {
              const objects = await fetchObjects(c.url, from, to, creds);
              const calendarId = `icloud:${short(a.owner + c.url)}`;
              return objects.flatMap((o) => expandIcs(o.ics, { from, to })).map((e) => ({ ...e, id: `icloud-${short(c.url)}-${e.id}`, calendarId, calendarOwner: a.owner }));
            }),
        );
        await noteError(a.owner, null);
        return lists.flat();
      } catch (e) {
        const msg = e instanceof CalDavError ? e.message : "Az iCloud-naptár olvasása nem sikerült.";
        error ??= msg;
        await noteError(a.owner, msg).catch(() => undefined);
        return [] as GEvent[];
      }
    }),
  );
  const value = { events: perAccount.flat(), error };
  memo.set(key, { at: Date.now(), value });
  return value;
}
