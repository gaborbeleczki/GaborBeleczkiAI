import type { Item } from "./db/schema";
import type { FamilyConfig } from "./family/types";
import { formatHuf, huDate, huRelative, huWeekday, todayISO } from "./time";
import { ASSESSMENT_KIND, TYPE_META } from "./ui";

/** Plain-language feedback for anything the user does or creates. Always shown in the UI. */
export type Outcome = {
  ok: boolean;
  tone: "ok" | "info" | "warn" | "error";
  title: string;
  lines: string[];
  /** Where to look at the result. */
  href?: string;
  /** Set when the action was logged – the UI offers "Vissza" (undo) for it. */
  activityId?: string;
};

export function fail(message: string): Outcome {
  return { ok: false, tone: "error", title: "Nem sikerült", lines: [message] };
}

function dayLabel(iso: string, today = todayISO()): string {
  const rel = huRelative(iso, today);
  const date = huDate(iso);
  return rel === "ma" || rel === "holnap" || rel === "tegnap" ? `${rel}, ${date} (${huWeekday(iso)})` : `${date} (${huWeekday(iso)})`;
}

/** "Számonkérés · Lili · dec. 7.–11. között" */
export function describeItem(i: Item, family: FamilyConfig): string {
  const kind = i.type === "assessment" ? (ASSESSMENT_KIND[i.assessmentKind ?? "egyeb"] ?? ASSESSMENT_KIND.egyeb).label : (TYPE_META[i.type] ?? TYPE_META.task).label;
  const kids = i.kidIds.map((k) => family.kids.find((x) => x.id === k)?.name ?? k).join(", ");
  let when = "dátum nélkül";
  if (i.date) {
    if (i.datePrecision !== "exact") when = `${huDate(i.date)}–${i.endDate ? huDate(i.endDate) : "?"} között`;
    else when = `${dayLabel(i.date)}${i.time ? ` ${i.time}` : ""}${i.endDate && i.endDate !== i.date ? ` – ${huDate(i.endDate)}` : ""}`;
  }
  const money = i.amount != null ? formatHuf(i.amount, i.currency ?? "HUF") : null;
  return [kind, kids || null, when, money].filter(Boolean).join(" · ");
}

const GOOGLE_MESSAGES: [RegExp, string][] = [
  [/invalid start time/i, "érvénytelen kezdési időpont – a következő szinkron újrapróbálja"],
  [/time range is empty/i, "a befejezés a kezdés előtt van – ellenőrizd az időpontokat"],
  [/insufficient permission|forbidden|403/i, "nincs írási jog a naptárhoz – kapcsold újra a Google-t a Beállításokban"],
  [/invalid_grant|401|unauthori[sz]ed/i, "lejárt a Google-kapcsolat – kapcsold újra a Beállításokban"],
  [/not ?found|404/i, "a naptár nem található – válassz naptárat a Beállításokban"],
  [/rate|quota|429/i, "a Google túl sok kérést kapott – később újrapróbálja"],
];

/** Turn raw Google API errors into one short Hungarian sentence (raw JSON never reaches the user). */
export function friendlyCalendarError(raw: string): string {
  for (const [re, text] of GOOGLE_MESSAGES) if (re.test(raw)) return `nem sikerült beírni (${text})`;
  const msg = raw.match(/"message"\s*:\s*"([^"]{1,120})"/)?.[1];
  return `nem sikerült beírni${msg ? ` (${msg})` : ""} – a következő szinkron újrapróbálja`;
}

/** What is in the Google Calendar for this item right now. */
export function calendarLines(i: Item, calendarConnected: boolean): string[] {
  if (!calendarConnected) return [];
  if (i.calendarError) return [`⚠️ Naptár: ${friendlyCalendarError(i.calendarError)}`];
  const plan = i.meta?.calendarPlan;
  if (!i.calendarEventId || !plan) return [];
  const m = plan.main;
  const main = m.start
    ? `📅 Naptárban: ${dayLabel(m.date)} ${m.start}${m.end ? `–${m.end}` : ""}`
    : `📅 Naptárban: ${dayLabel(m.date)}${m.endDate && m.endDate !== m.date ? ` – ${huDate(m.endDate)}` : ""}, egész napos`;
  const out = [main];
  if (plan.prep.length) {
    const list = plan.prep.map((b) => `${huDate(b.date)} ${b.start}–${b.end}`).join(", ");
    out.push(`📚 ${plan.prep.length} gyakorló idősáv: ${list}`);
  }
  return out;
}

export function hrefFor(i: Item): string {
  if (i.type === "assessment") return "/szamonkeresek";
  if (i.type === "payment") return "/befizetesek";
  if (i.type === "bill") return "/szamlak";
  return `/teendok?item=${i.id}`;
}
