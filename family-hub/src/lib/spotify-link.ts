/**
 * Finds the Spotify page of a podcast episode without the Spotify Web API: newsletters link the
 * episode (or the show) through a tracking redirect, and a show's public embed page lists its
 * latest episodes. Only a short list of hosts is ever contacted, so a link from an email can't
 * make the server call anything else.
 */

const HOP_HOSTS = [/^substack\.com$/, /\.substack\.com$/, /^open\.spotify\.com$/, /^spotify\.link$/, /^spotify\.app\.link$/, /^link\.mail\.beehiiv\.com$/];
const allowed = (u: URL) => u.protocol === "https:" && HOP_HOSTS.some((r) => r.test(u.hostname));

export type SpotifyPage = { kind: "episode" | "show"; id: string; url: string };

/** open.spotify.com/(intl-xx/)episode|show/<id> */
export function parseSpotifyUrl(href: string): SpotifyPage | null {
  try {
    const u = new URL(href);
    if (u.hostname !== "open.spotify.com") return null;
    const m = u.pathname.match(/^\/(?:intl-[a-z-]+\/)?(episode|show)\/([A-Za-z0-9]{10,})/);
    return m ? { kind: m[1] as "episode" | "show", id: m[2], url: `https://open.spotify.com/${m[1]}/${m[2]}` } : null;
  } catch {
    return null;
  }
}

/** Follows redirects (at most 6, allowed hosts only) until a Spotify episode or show page. */
export async function resolveSpotifyLink(href: string, timeoutMs = 6000): Promise<SpotifyPage | null> {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return null;
  }
  for (let hop = 0; hop < 6; hop++) {
    const page = parseSpotifyUrl(url.toString());
    if (page) return page;
    if (!allowed(url)) return null;
    let res: Response;
    try {
      res = await fetch(url, { method: "GET", redirect: "manual", signal: AbortSignal.timeout(timeoutMs), cache: "no-store", headers: { "user-agent": "Mozilla/5.0 (FamilyHub link check)" } });
    } catch {
      return null;
    }
    const loc = res.headers.get("location");
    if (res.status >= 300 && res.status < 400 && loc) {
      url = new URL(loc, url);
      continue;
    }
    if (!res.ok) return null;
    // some redirectors answer 200 with a meta refresh or a script redirect
    const html = (await res.text()).slice(0, 200_000);
    const m = html.match(/https:\/\/open\.spotify\.com\/(?:intl-[a-z-]+\/)?(?:episode|show)\/[A-Za-z0-9]{10,}/);
    return m ? parseSpotifyUrl(m[0]) : null;
  }
  return null;
}

const words = (s: string) =>
  new Set(
    s
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, " ")
      .split(" ")
      .filter((w) => w.length > 2 && !["the", "and", "with", "for", "how", "what", "why", "podcast", "episode"].includes(w)),
  );

/** Share of the wanted title's words found in a candidate title. */
export function titleScore(wanted: string, candidate: string): number {
  const a = words(wanted);
  if (!a.size) return 0;
  const b = words(candidate);
  let hit = 0;
  for (const w of a) if (b.has(w)) hit++;
  return hit / a.size;
}

/** Episodes listed in a show's embed page (title + id), newest first. */
export function episodesFromEmbed(html: string): { id: string; title: string }[] {
  const out: { id: string; title: string }[] = [];
  const m = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (m) {
    const walk = (v: unknown) => {
      if (!v || typeof v !== "object") return;
      if (Array.isArray(v)) return v.forEach(walk);
      const o = v as Record<string, unknown>;
      const uri = typeof o.uri === "string" ? o.uri : "";
      const title = typeof o.title === "string" ? o.title : typeof o.name === "string" ? o.name : "";
      if (uri.startsWith("spotify:episode:") && title) out.push({ id: uri.slice(16), title });
      Object.values(o).forEach(walk);
    };
    try {
      walk(JSON.parse(m[1]));
    } catch {
      /* fall through to the loose scan */
    }
  }
  if (!out.length) {
    for (const x of html.matchAll(/"uri":"spotify:episode:([A-Za-z0-9]+)"[^{}]*?"(?:title|name)":"((?:[^"\\]|\\.)*)"/g)) out.push({ id: x[1], title: JSON.parse(`"${x[2]}"`) });
  }
  return Array.from(new Map(out.map((e) => [e.id, e])).values());
}

/** The episode of a show whose title best matches, from the show's public embed page. */
export async function findEpisodeInShow(showId: string, wantedTitles: string[], timeoutMs = 6000): Promise<SpotifyPage | null> {
  let html: string;
  try {
    const res = await fetch(`https://open.spotify.com/embed/show/${encodeURIComponent(showId)}`, { signal: AbortSignal.timeout(timeoutMs), cache: "no-store", headers: { "user-agent": "Mozilla/5.0 (FamilyHub link check)" } });
    if (!res.ok) return null;
    html = await res.text();
  } catch {
    return null;
  }
  let best: { id: string; score: number } | null = null;
  for (const e of episodesFromEmbed(html)) {
    const score = Math.max(...wantedTitles.filter(Boolean).map((t) => titleScore(t, e.title)), 0);
    if (score > (best?.score ?? 0)) best = { id: e.id, score };
  }
  return best && best.score >= 0.5 ? { kind: "episode", id: best.id, url: `https://open.spotify.com/episode/${best.id}` } : null;
}

/** Links in an email that point (maybe through a redirect) to Spotify. */
export function spotifyLinksIn(links: { text: string; href: string }[]): string[] {
  return links
    .filter((l) => /spotify/i.test(l.text) || /spotify/i.test(l.href))
    .map((l) => l.href)
    .filter((h, i, a) => a.indexOf(h) === i)
    .slice(0, 3);
}
