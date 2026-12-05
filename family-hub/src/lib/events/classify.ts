import type { IconName } from "@/components/icons/pastel";
import type { Kid, Parent } from "../family/types";

/**
 * Rule-based reading of a calendar event or dated item: what kind of event it is, whose it is
 * (which parent, or both), and whether it is really about the kids. Pure – no I/O – so it runs on
 * the server for every page and is unit-tested.
 */

export type EventCategory = "iskola" | "egeszseg" | "utazas" | "sport" | "munka" | "unnep" | "penz" | "ugyintezes" | "otthon" | "program" | "egyeb";

export const EVENT_CATEGORY: Record<EventCategory, { label: string; icon: IconName; tint: string }> = {
  munka: { label: "Munka", icon: "briefcase", tint: "bg-indigo-50" },
  egeszseg: { label: "Egészség", icon: "heart", tint: "bg-rose-50" },
  sport: { label: "Sport", icon: "ball", tint: "bg-orange-50" },
  utazas: { label: "Utazás", icon: "plane", tint: "bg-sky-50" },
  program: { label: "Program", icon: "ticket", tint: "bg-fuchsia-50" },
  unnep: { label: "Ünnep", icon: "party", tint: "bg-amber-50" },
  ugyintezes: { label: "Ügyintézés", icon: "doc", tint: "bg-slate-100" },
  otthon: { label: "Otthon", icon: "home", tint: "bg-emerald-50" },
  penz: { label: "Pénzügy", icon: "card", tint: "bg-teal-50" },
  iskola: { label: "Iskola", icon: "books", tint: "bg-teal-50" },
  egyeb: { label: "Egyéb", icon: "calendar", tint: "bg-sky-50" },
};

// Word starts (Hungarian is agglutinative: "orvoshoz", "edzésre" … so we match stems at a word start).
const W = (stems: string) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${stems})`, "iu");

/** Checked in this order – the first match wins (e.g. "szülői értekezlet" is school, not work). */
const RULES: [EventCategory, RegExp][] = [
  ["iskola", W("iskol|óvod|ovi(?![\\p{L}])|osztály|szülői|fogadóór|tanító|tanár|napközi|szmk|kréta|bizonyítvány|évnyitó|tanév|félév|felmérő|témazáró|dolgozat|ballag")],
  ["egeszseg", W("orvos|fogorvos|fogász|doktor|dr\\.|rendelés|rendelő|szakrendel|vizsgálat|szűrés|labor|vérvétel|kórház|klinik|gyógytorn|gyógyszer|oltás|védőnő|terápi|pszicho|fizioter|masszázs|kontroll|ultrahang|röntgen|dentist|doctor|clinic|hospital|therap|check-?up")],
  ["utazas", W("szállás|hotel|apartman|panzió|booking|airbnb|repül|járat|reptér|airport|flight|utazás|utazunk|indulás|hazaút|vonat|check-?in|check-?out|nyaral|vakáció|kirándul|semmering")],
  ["sport", W("edzés|futás|futó|maraton|félmaraton|úszás|uszoda|jóga|yoga|pilates|konditerem|gym|crossfit|tenisz|foci|labdarúg|kosárlabd|kézilabd|röplabd|kupa|bajnokság|meccs|síel|síbérl|sí(?:oktat|iskol|pály|szünet)|sí(?![\\p{L}])|bicikl|kerékpár|túra|strava|workout|training|spinning|squash")],
  ["munka", W("meeting|megbeszél|értekezlet|call(?![\\p{L}])|hívás|interjú|interview|prezentáci|demo(?![\\p{L}])|workshop|konferenci|meetup|webin|sprint|standup|stand-up|retro(?![\\p{L}])|review|ügyfél|client|iroda|office|munka|projekt|onboarding|1:1|tárgyalás|board(?![\\p{L}])|kickoff")],
  ["unnep", W("születésnap|szülinap|névnap|évforduló|karácsony|mikulás|húsvét|szilveszter|újév|ünnep|esküvő|keresztelő|advent|luca")],
  ["penz", W("fizet|számla|befizet|utal|előfizet|megújít|részlet|törlesztő|hitel|adóbevall|bérlet")],
  ["ugyintezes", W("ügyintéz|hivatal|okmány|kormányablak|posta(?![\\p{L}])|postá|közjegyző|ügyvéd|szerviz|műszaki|gumicsere|biztosít|nav(?![\\p{L}])|önkormányzat|útlevél|jogosítvány|személyi|ügyfélkapu|bank(?![\\p{L}])|bankba")],
  ["otthon", W("elemcsere|csere(?![\\p{L}])|szállít|szerel|karbantart|takarít|javít|kert|fűnyír|költöz|felújít|festés|vízóra|gázóra|villanyóra|leolvas|okosotthon|fibaro|futár|csomag|bevásárl")],
  ["program", W("színház|mozi|koncert|kiállítás|múzeum|opera|fesztivál|vásár|vacsora|ebéd|étterem|brunch|kávé|buli|party|parti(?![\\p{L}])|találkozó|randi|program|show(?![\\p{L}])|előadás|bál(?![\\p{L}])|vendég|látogatás|szülőkkel|barát")],
];

// Words that mean the event is for/with children even when no kid is named (club mails to parents).
const KID_WORDS = W("gyerek|gyermek|kisfi|kislány|kicsik(?![\\p{L}])|edző|szurkol");
// …unless the grown-ups are part of it too ("2 gyerek, 2 felnőtt", "lány + anyukája").
const FAMILY_WORDS = W("felnőtt|család");

export function categorize(text: string, opts: { holiday?: boolean } = {}): EventCategory {
  for (const [cat, re] of RULES) if (re.test(text)) return cat;
  return opts.holiday ? "unnep" : "egyeb";
}

/** Gmail ignores dots and "+tags" in the local part – compare addresses the way Gmail delivers them. */
export function canonicalEmail(email: string | null | undefined): string {
  const e = (email ?? "").trim().toLowerCase();
  const [local, domain] = e.split("@");
  if (!domain) return e;
  if (domain === "gmail.com" || domain === "googlemail.com") return `${local.split("+")[0].replace(/\./g, "")}@gmail.com`;
  return e;
}

export function parentShort(p: Parent): string {
  if (p.short) return p.short;
  const parts = p.name.trim().split(/\s+/);
  // Hungarian order is "Family Given" – callers set `short` when that guess is wrong
  return parts.length > 1 ? parts[parts.length - 1] : parts[0] || p.email.split("@")[0];
}

const PARENT_COLORS = ["#5b8def", "#e46aa8", "#2aa89e", "#e3a92b"];
export function parentColor(p: Parent, index: number): string {
  return p.color ?? PARENT_COLORS[index % PARENT_COLORS.length];
}

function escapeRe(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// Hungarian case endings / possessives that may follow a name ("Annával", "Péternek", "anyukája").
const ENDINGS = "val|vel|nak|nek|t|ra|re|ról|ről|tól|től|hoz|hez|höz|nál|nél|ért|ként|é|ék|ékhoz|éknál|ékkal|ba|be|ban|ben|ból|ből|ja|je|jának|jával|juk|ka|ke|kával|kának";
const VOWEL_LONG: Record<string, string> = { a: "á", e: "é" };

/**
 * A name (or nickname) as a whole word, optionally with a case ending – including the stem changes
 * Hungarian makes: "Anna" → "Annával" (a→á), "Péter" → "Péterrel" (-vel assimilates). Endings are
 * listed explicitly so ordinary words that merely start like a name ("névadó" vs. "Néra") don't match.
 */
function nameRe(words: string[]): RegExp | null {
  const alts: string[] = [];
  for (const raw of words) {
    const w = raw.trim();
    if (!w) continue;
    const last = w.slice(-1).toLowerCase();
    alts.push(`${escapeRe(w)}(?:${ENDINGS})?`);
    if (VOWEL_LONG[last]) alts.push(`${escapeRe(w.slice(0, -1))}${VOWEL_LONG[last]}(?:${ENDINGS})`);
    if (/[bcdfghjklmnpqrstvwxyz]/.test(last)) alts.push(`${escapeRe(w)}${last}(?:al|el|á|é)`);
  }
  return alts.length ? new RegExp(`(?<![\\p{L}])(?:${alts.join("|")})(?![\\p{L}])`, "iu") : null;
}

/** "with X": the comitative ending (-val/-vel, assimilated after consonants: "Péterrel"). */
function withRe(words: string[]): RegExp {
  const alts: string[] = [];
  for (const raw of words) {
    const w = raw.trim();
    if (!w) continue;
    const last = w.slice(-1).toLowerCase();
    if (VOWEL_LONG[last]) alts.push(`${escapeRe(w.slice(0, -1))}${VOWEL_LONG[last]}(?:val|vel)`);
    else if (/[bcdfghjklmnpqrstvwxyz]/.test(last)) alts.push(`${escapeRe(w)}${last}(?:al|el)`);
    else alts.push(`${escapeRe(w)}(?:val|vel)`);
  }
  return new RegExp(`(?<![\\p{L}])(?:${alts.join("|") || "(?!)"})(?![\\p{L}])`, "iu");
}

export type EventSignals = {
  title: string;
  /** description, location, quoted source text … */
  text?: string | null;
  /** Calendar the event lives in (Google calendar id). */
  calendarId?: string | null;
  /** The parent whose calendar it is, when known (e.g. their iCloud calendar). */
  calendarOwner?: string | null;
  organizer?: string | null;
  creator?: string | null;
  attendees?: string[];
  /** For items from mail: the mail's sender and recipients. */
  participants?: string[];
  /** Kids already known (items). */
  kidIds?: string[];
  holiday?: boolean;
};

export type ClassifyContext = { parents: Parent[]; kids: Kid[]; selfEmail: string | null };

export type EventReading = {
  category: EventCategory;
  /** Parent e-mails (canonical) the event belongs to; 2+ means "közös". */
  owners: string[];
  kidIds: string[];
  kidRelated: boolean;
};

export function classifyEvent(s: EventSignals, ctx: ClassifyContext): EventReading {
  const text = `${s.title}\n${s.text ?? ""}`;
  const parents = ctx.parents.filter((p) => p.email);
  const byEmail = new Map(parents.map((p) => [canonicalEmail(p.email), p]));
  const self = ctx.selfEmail ? canonicalEmail(ctx.selfEmail) : parents[0] ? canonicalEmail(parents[0].email) : null;

  // kids: known ids, names in the text, class mailing lists among the guests
  const kidIds = new Set(s.kidIds ?? []);
  const people = [...(s.attendees ?? []), ...(s.participants ?? [])].map(canonicalEmail);
  for (const k of ctx.kids) {
    const re = nameRe([k.name, ...(k.fullName ? [k.fullName.split(/\s+/)[0]] : [])]);
    if (re?.test(text)) kidIds.add(k.id);
    if ((k.classGroupEmails ?? []).some((g) => people.includes(canonicalEmail(g)))) kidIds.add(k.id);
  }
  const category = categorize(text, { holiday: s.holiday });

  // owners
  const owners = new Set<string>();
  let parentNamed = false;
  // 1) named in the text ("Anna fogorvos", "anyukája") – the strongest signal, used alone.
  //    "…-val/-vel" (with someone) in my own entry means we go together.
  for (const p of parents) {
    const words = [parentShort(p), ...(p.aliases ?? [])];
    if (nameRe(words)?.test(text)) {
      parentNamed = true;
      owners.add(canonicalEmail(p.email));
      if (self && byEmail.has(self) && canonicalEmail(p.email) !== self && withRe(words).test(text)) owners.add(self);
    }
  }
  if (!owners.size) {
    const add = (email: string | null | undefined) => {
      const c = canonicalEmail(email);
      if (byEmail.has(c)) owners.add(c);
    };
    // 2) a parent's own (shared) calendar
    add(s.calendarOwner ?? s.calendarId);
    // 3) the other parent organised / created it
    for (const e of [s.organizer, s.creator]) if (e && canonicalEmail(e) !== self) add(e);
    // 4) parents among the guests / mail participants
    for (const e of people) add(e);
    if (s.holiday) for (const p of parents) owners.add(canonicalEmail(p.email));
    // 5) otherwise: it's in my calendar / my mailbox → mine
    if (!owners.size && self && byEmail.has(self)) owners.add(self);
  }

  const kidWords = KID_WORDS.test(text) && !FAMILY_WORDS.test(text) && !parentNamed;
  return { category, owners: Array.from(owners), kidIds: Array.from(kidIds), kidRelated: kidIds.size > 0 || category === "iskola" || kidWords };
}

export type OwnerTag = { key: string; label: string; color: string; initial: string };

/** Display tags for owners: one per parent, in family order. */
export function ownerTags(owners: string[], parents: Parent[]): OwnerTag[] {
  const set = new Set(owners);
  return parents
    .map((p, i) => ({ p, i }))
    .filter(({ p }) => set.has(canonicalEmail(p.email)))
    .map(({ p, i }) => {
      const label = parentShort(p);
      return { key: canonicalEmail(p.email), label, color: parentColor(p, i), initial: label.slice(0, 1).toUpperCase() };
    });
}
