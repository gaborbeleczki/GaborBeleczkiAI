/**
 * Spots a podcast episode in an incoming email (a show's "new episode" mail, a newsletter
 * that carries an episode, a podcast app's notification) without an LLM. Pure and tested.
 */
export type PodcastMail = {
  subject: string | null;
  fromName: string | null;
  fromEmail: string | null;
  text: string | null;
  links: { text: string; href: string }[] | null;
  category?: string | null;
};

export type PodcastHit = { show: string; episode: string; url: string | null; query: string };

/** Mail about school, money or accounts is never a podcast tip. */
const NOT_MEDIA = new Set(["school", "kreta", "szmk", "school_money", "finance", "security"]);
const MIC = /[\u{1F399}\u{1F3A7}\u{1F4FB}]/u; // 🎙 🎧 📻
const SUBJECT_WORDS = /(podcast|\bepisode\b|epiz[óo]d|\bep\.?\s*#?\d+|új adás|\badás\b.*(meghallgat|hallgasd)|listen now|now playing|new episodes? from)/i;
const BODY_WORDS = /(podcast|\bepisode\b|epiz[óo]d|listen (now|on|to)|hallgasd meg|meghallgathat|új adás)/i;
const EPISODE_LINK = /(open\.spotify\.com\/(episode|show)|spotify\.link|podcasts\.apple\.com|overcast\.fm|pca\.st|pocketcasts|castbox\.fm|podbean\.com|buzzsprout\.com|transistor\.fm|simplecast\.com|anchor\.fm|captivate\.fm|megaphone\.fm|substack\.com\/p\/[^?]*podcast)/i;
const PROMO = /(kupon|kedvezm[ée]ny|akci[óo]|% off|\bsale\b|black friday|cyber)/i;

function cleanSubject(s: string): string {
  return s
    .replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu, "")
    .replace(/^\s*(new episode|új epizód|új adás|now available|listen now|episode)\s*[:–-]\s*/i, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function detectPodcast(m: PodcastMail): PodcastHit | null {
  if (m.category && NOT_MEDIA.has(m.category)) return null;
  const subject = (m.subject ?? "").trim();
  if (!subject || PROMO.test(subject)) return null;
  const body = (m.text ?? "").slice(0, 3000);
  const links = (m.links ?? []).filter((l) => /^https?:\/\//i.test(l.href));
  const episodeLink = links.find((l) => EPISODE_LINK.test(l.href));
  const strongSubject = MIC.test(subject) || SUBJECT_WORDS.test(subject);
  // a subject that says so, or a link to an episode backed by the text
  if (!strongSubject && !(episodeLink && BODY_WORDS.test(`${subject}\n${body}`))) return null;

  const episode = cleanSubject(subject).slice(0, 140);
  if (episode.length < 3) return null;
  const show = (m.fromName ?? "").replace(/["']/g, "").trim() || (m.fromEmail ?? "").split("@")[0] || "Podcast";
  const url =
    episodeLink?.href ??
    links.find((l) => /substack\.com\/p\//i.test(l.href))?.href ??
    links.find((l) => /(youtube\.com\/watch|youtu\.be\/)/i.test(l.href))?.href ??
    null;
  // the show name helps the search unless the subject already contains it
  const query = (episode.toLowerCase().includes(show.toLowerCase()) ? episode : `${show} ${episode}`).slice(0, 120);
  return { show, episode, url, query };
}

/** Search phrasings to try in turn: the full one, the episode title alone, then its first words. */
export function episodeQueries(query: string, episode: string): string[] {
  const words = episode.split(/\s+/);
  const short = words.slice(0, 6).join(" ");
  const afterColon = episode.split(/[:|–]/)[1]?.trim();
  return Array.from(new Set([query, episode, afterColon, short].filter((q): q is string => Boolean(q && q.length >= 3))));
}
