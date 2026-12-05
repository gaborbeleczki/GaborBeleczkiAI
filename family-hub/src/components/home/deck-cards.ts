import type { Item } from "@/lib/db/schema";
import { primaryAction, urgency } from "@/lib/attention";
import { gmailUrl } from "@/lib/google/gmail";
import { formatHuf, huDate, huRelative } from "@/lib/time";
import { ASSESSMENT_KIND, TYPE_META } from "@/lib/ui";
import { toLite } from "@/components/items/ItemRow";
import type { SwipeCard } from "./SwipeDeck";

export function whenLabel(i: Item, today: string): string | null {
  if (!i.date) return null;
  if (i.datePrecision !== "exact") return `${huDate(i.date)}–${i.endDate ? huDate(i.endDate) : "?"} között · pontos nap még nem ismert`;
  const time = i.time ? ` · ${i.time}${i.endTime ? `–${i.endTime}` : ""}` : "";
  const range = i.endDate && i.endDate !== i.date ? ` – ${huDate(i.endDate)}` : "";
  const rel = huRelative(i.date, today);
  // huRelative already names the weekday for dates later this week; only add it for "ma"/"holnap"
  const date = huDate(i.date, { weekday: rel === "ma" || rel === "holnap" });
  return `${rel.charAt(0).toUpperCase()}${rel.slice(1)} · ${date}${range}${time}`;
}

export function toCard(i: Item, today: string, account: string | null, calendarEnabled: boolean, spotifyEnabled = false): SwipeCard {
  const podcast = i.type === "podcast";
  const m = (i.meta ?? {}) as { why?: string; show?: string };
  const kind = i.type === "assessment" ? ASSESSMENT_KIND[i.assessmentKind ?? "egyeb"] ?? ASSESSMENT_KIND.egyeb : null;
  const tm = TYPE_META[i.type] ?? TYPE_META.task;
  const u = urgency(i, today);
  return {
    id: i.id,
    type: i.type,
    typeLabel: kind ? kind.label : tm.label,
    typeChip: kind ? kind.chip : tm.chip,
    title: i.subject && i.type === "assessment" && !i.title.toLowerCase().includes(i.subject.toLowerCase()) ? `${i.subject} – ${i.title}` : i.title,
    details: podcast ? m.why || i.details : i.details,
    topics: i.type === "assessment" ? i.topics : null,
    kidIds: i.kidIds,
    subject: i.subject,
    when: podcast ? (m.show ? `Podcast · ${m.show}` : "Podcast epizód") : whenLabel(i, today),
    reason: u.reason,
    urgent: u.score >= 70,
    amount: i.amount != null ? formatHuf(i.amount, i.currency ?? "HUF") : null,
    payee: i.payee,
    quote: i.sourceQuote,
    contact: i.sourceContact,
    mailUrl: i.sourceEmailId ? gmailUrl(i.sourceEmailId, account) : null,
    needsReview: i.needsReview,
    primary: primaryAction(i.type, calendarEnabled, spotifyEnabled),
    date: i.date,
    hasDate: !podcast && Boolean(i.date),
    lite: toLite(i),
  };
}
