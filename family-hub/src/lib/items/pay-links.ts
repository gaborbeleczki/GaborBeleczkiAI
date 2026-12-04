/**
 * Picks the link in a bill or payment-request email that takes you to pay it
 * (a card payment page, the provider's billing page, a ticket/fee portal).
 * Pure, so it can be tested without any mail.
 */
export type MailLink = { text: string; href: string };
export type PayLink = { href: string; host: string; label: string };

/** Card payment processors: a deep link to one is a payment page, their bare home page is just a logo. */
const PROCESSORS = /(^|\.)(simplepay\.hu|barion\.com|paypal\.com|paypal\.me|stripe\.com|revolut\.me)$/i;
/** Ticket and club-fee portals where the family pays school and club fees. */
const PORTALS = /(^|\.)(oneticket\.hu|egyesuletonline\.hu|allyoucanmove\.hu)$/i;
/** Words in the link text or address that mean "go and pay". */
const PAY_WORDS = /(fizet|befizet|tovább a számlá|számláim|egyenleg|billing|\bpay\b|payment|checkout|kártyás|bankkárty|online fizet|díjbefizet|jegyvásárl|tickets?\b)/i;
/** Signs of a link that is something else: legal pages, surveys, chat, ads, unsubscribing, mailing lists. */
const NOT_PAY = /(aszf|ászf|adatv[eé]delm|privacy|adatkezel|unsubscribe|leiratkoz|survey|kérdőív|research\.net|\bchat\b|groups\.google|facebook|instagram|youtube|twitter|linkedin|tiktok|apps\.apple|play\.google|maps\.google|impresszum|jognyilatkozat|legal|cookie|hirlevel|hírlevél|newsletter|feedback|vállalkozó vagy|használd te is|ertekel|értékel)/i;
/** Marketing redirectors that track rather than lead to a bill. */
const TRACKERS = /(^|\.)(click\.|links?\.|email\.|e\.|mailing\.|list-manage\.com|sendgrid\.net|mcusercontent\.com)/i;
const INVOICE_WORDS = /(letölt|számla (pdf|megtekint)|invoice|download)/i;

function host(href: string): string | null {
  try {
    const u = new URL(href);
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    return u.hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return null;
  }
}

export function scorePayLink(l: MailLink): number {
  const h = host(l.href);
  if (!h) return -1;
  const hay = `${l.text} ${l.href}`;
  if (NOT_PAY.test(hay)) return -1;
  const u = new URL(l.href);
  const bare = (u.pathname === "/" || u.pathname === "") && !u.search;
  let s = 0;
  if (PORTALS.test(h)) s += 5;
  if (PROCESSORS.test(h)) s += bare ? 1 : 5;
  if (PAY_WORDS.test(l.text)) s += 4;
  if (PAY_WORDS.test(u.pathname)) s += 2;
  if (INVOICE_WORDS.test(l.text) && !PAY_WORDS.test(l.text)) s -= 2; // an invoice download, not a payment
  if (TRACKERS.test(h) && !PAY_WORDS.test(l.text)) s -= 3;
  return s;
}

/** The best way to pay found among an email's links, or null when none looks like one. */
export function pickPayLink(links: MailLink[] | null | undefined): PayLink | null {
  let best: { l: MailLink; s: number } | null = null;
  for (const l of links ?? []) {
    const s = scorePayLink(l);
    if (s >= 4 && (!best || s > best.s)) best = { l, s };
  }
  if (!best) return null;
  const h = host(best.l.href)!;
  const text = best.l.text.replace(/\s+/g, " ").trim();
  return { href: best.l.href, host: h, label: text && text.length <= 40 && !/^https?:|^www\./i.test(text) ? text.replace(/\s*[»›→]+$/, "") : "Fizetés online" };
}
