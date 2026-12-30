import type { Item } from "@/lib/db/schema";
import { gmailUrl } from "@/lib/google/gmail";

export type SourceLink = { href: string; kind: "mail" | "facebook"; label: string };

/** Only real Facebook addresses count: the link text comes from an external log. */
export function facebookUrl(u: string | null | undefined): string | null {
  if (!u) return null;
  try {
    const url = new URL(u.trim());
    return url.protocol === "https:" && /(^|\.)facebook\.com$/i.test(url.hostname) ? url.toString() : null;
  } catch {
    return null;
  }
}

/** Where an item came from: the original mail, or the post in the class's Facebook group. */
export function sourceLink(i: Pick<Item, "source" | "sourceEmailId" | "url">, account: string | null): SourceLink | null {
  if (i.sourceEmailId) return { href: gmailUrl(i.sourceEmailId, account), kind: "mail", label: "Eredeti levél" };
  const fb = i.source === "facebook" ? facebookUrl(i.url) : null;
  return fb ? { href: fb, kind: "facebook", label: "Facebook-poszt" } : null;
}
