import { XMLParser } from "fast-xml-parser";

/**
 * A small, read-only CalDAV client for iCloud: find the account's calendars and fetch the
 * events of a time window. It only ever sends PROPFIND and REPORT, and only to *.icloud.com,
 * so the Apple ID's app-specific password cannot be sent anywhere else, whatever a server answers.
 */

export const ICLOUD_ROOT = "https://caldav.icloud.com/";

export type CalDavCalendar = { url: string; name: string; color: string | null };
export type CalDavObject = { href: string; ics: string };
export type Credentials = { appleId: string; password: string };

export class CalDavError extends Error {
  constructor(
    message: string,
    readonly code: "auth" | "network" | "protocol",
  ) {
    super(message);
  }
}

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  removeNSPrefix: true,
  parseTagValue: false,
  trimValues: true,
  isArray: (name) => ["response", "propstat", "href", "comp"].includes(name),
});

type Prop = Record<string, unknown>;
export type DavResponse = { href: string; props: Prop };

/** The 200-status properties of each response in a multistatus body. */
export function parseMultistatus(xml: string): DavResponse[] {
  const doc = parser.parse(xml) as { multistatus?: { response?: { href?: string[]; propstat?: { prop?: Prop; status?: string }[] }[] } };
  return (doc.multistatus?.response ?? []).map((r) => {
    const props: Prop = {};
    for (const ps of r.propstat ?? []) if (!ps.status || / 200 /.test(` ${ps.status} `)) Object.assign(props, ps.prop ?? {});
    return { href: String(r.href?.[0] ?? ""), props };
  });
}

function text(v: unknown): string | null {
  if (v == null) return null;
  if (typeof v === "string") return v;
  if (typeof v === "object" && "#text" in (v as object)) return String((v as { "#text": unknown })["#text"]);
  return null;
}

/** First href inside a property like <current-user-principal><href>…</href></…>. */
export function hrefIn(v: unknown): string | null {
  if (!v || typeof v !== "object") return null;
  const h = (v as { href?: unknown[] }).href;
  return Array.isArray(h) && h.length ? text(h[0]) : null;
}

/** Calendars (that hold events) among the children of the calendar home. */
export function calendarsFrom(responses: DavResponse[], base: string): CalDavCalendar[] {
  const out: CalDavCalendar[] = [];
  for (const r of responses) {
    const type = r.props.resourcetype;
    if (!type || typeof type !== "object" || !("calendar" in type)) continue;
    const comps = (r.props["supported-calendar-component-set"] as { comp?: { "@_name"?: string }[] } | undefined)?.comp;
    if (comps && !comps.some((c) => c["@_name"]?.toUpperCase() === "VEVENT")) continue;
    const color = text(r.props["calendar-color"]);
    out.push({
      url: new URL(r.href, base).toString(),
      name: text(r.props.displayname) || "Naptár",
      color: color && /^#[0-9a-f]{6}/i.test(color) ? color.slice(0, 7) : null,
    });
  }
  return out;
}

function assertIcloud(url: string): URL {
  const u = new URL(url);
  if (u.protocol !== "https:" || !(u.hostname === "icloud.com" || u.hostname.endsWith(".icloud.com"))) {
    throw new CalDavError("Váratlan szervercím az iCloud válaszában.", "protocol");
  }
  return u;
}

async function dav(url: string, method: "PROPFIND" | "REPORT", depth: "0" | "1", body: string, c: Credentials, timeoutMs = 10_000, hops = 0): Promise<{ xml: string; url: string }> {
  assertIcloud(url);
  if (hops > 3) throw new CalDavError("Az iCloud túl sokszor irányított át.", "protocol");
  let res: Response;
  try {
    res = await fetch(url, {
      method,
      headers: {
        Authorization: `Basic ${Buffer.from(`${c.appleId}:${c.password}`).toString("base64")}`,
        Depth: depth,
        "Content-Type": "application/xml; charset=utf-8",
      },
      body,
      redirect: "manual",
      signal: AbortSignal.timeout(timeoutMs),
      cache: "no-store",
    });
  } catch (e) {
    throw new CalDavError(`Az iCloud nem érhető el (${(e as Error).name === "TimeoutError" ? "időtúllépés" : "hálózati hiba"}).`, "network");
  }
  // follow redirects ourselves, and only within iCloud
  if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
    return dav(new URL(res.headers.get("location")!, url).toString(), method, depth, body, c, timeoutMs, hops + 1);
  }
  if (res.status === 401 || res.status === 403) throw new CalDavError("Az Apple ID vagy az alkalmazásspecifikus jelszó nem jó.", "auth");
  if (res.status !== 207) throw new CalDavError(`Az iCloud hibát adott (${res.status}).`, "protocol");
  return { xml: await res.text(), url };
}

const PROPFIND = (props: string) =>
  `<?xml version="1.0" encoding="utf-8"?><d:propfind xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav" xmlns:a="http://apple.com/ns/ical/"><d:prop>${props}</d:prop></d:propfind>`;

/** Logs in and lists the account's event calendars (including calendars others share with it). */
export async function discoverCalendars(c: Credentials): Promise<{ homeUrl: string; calendars: CalDavCalendar[] }> {
  const root = await dav(ICLOUD_ROOT, "PROPFIND", "0", PROPFIND("<d:current-user-principal/>"), c);
  const principal = hrefIn(parseMultistatus(root.xml)[0]?.props["current-user-principal"]);
  if (!principal) throw new CalDavError("Nem találom az iCloud-fiók naptárait.", "protocol");
  const principalUrl = new URL(principal, root.url).toString();

  const p = await dav(principalUrl, "PROPFIND", "0", PROPFIND("<c:calendar-home-set/>"), c);
  const home = hrefIn(parseMultistatus(p.xml)[0]?.props["calendar-home-set"]);
  if (!home) throw new CalDavError("Nem találom az iCloud-fiók naptárait.", "protocol");
  const homeUrl = new URL(home, p.url).toString();

  const list = await dav(homeUrl, "PROPFIND", "1", PROPFIND("<d:displayname/><d:resourcetype/><c:supported-calendar-component-set/><a:calendar-color/>"), c);
  return { homeUrl, calendars: calendarsFrom(parseMultistatus(list.xml), list.url) };
}

const utc = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

/** The iCalendar objects of one calendar that touch the window (repeating series come whole). */
export async function fetchObjects(calendarUrl: string, from: Date, to: Date, c: Credentials): Promise<CalDavObject[]> {
  const body = `<?xml version="1.0" encoding="utf-8"?>
<c:calendar-query xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav">
  <d:prop><d:getetag/><c:calendar-data/></d:prop>
  <c:filter><c:comp-filter name="VCALENDAR"><c:comp-filter name="VEVENT"><c:time-range start="${utc(from)}" end="${utc(to)}"/></c:comp-filter></c:comp-filter></c:filter>
</c:calendar-query>`;
  const r = await dav(calendarUrl, "REPORT", "1", body, c, 12_000);
  return parseMultistatus(r.xml)
    .map((x) => ({ href: x.href, ics: text(x.props["calendar-data"]) ?? "" }))
    .filter((x) => x.ics.includes("BEGIN:VCALENDAR"));
}
