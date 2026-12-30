import Link from "next/link";
import { ArrowRight, CalendarCheck2, Clock, ExternalLink, Mail, MapPin, Quote, Users } from "lucide-react";
import type { Item } from "@/lib/db/schema";
import type { Kid } from "@/lib/family/types";
import type { GEvent } from "@/lib/google/calendar";
import type { OwnerTag } from "@/lib/events/classify";
import { eventWhen } from "@/lib/events/agenda";
import { sourceLink } from "@/lib/source-link";
import { SourceIcon } from "@/components/items/SourceIcon";
import { htmlToPlain } from "@/lib/google/mime";
import { formatHuf, huDate, huRelative, huWeekday } from "@/lib/time";
import { CATEGORY_LABEL, cx, safeHref } from "@/lib/ui";
import { AssessmentChip, KidChips, Pill, TypeChip } from "@/components/ui/primitives";
import { Icon, type IconName } from "@/components/icons/pastel";
import { CopyButton, ItemMenu } from "@/components/items/client";
import { toLite } from "@/components/items/ItemRow";
import { PayButton } from "@/components/items/PayButton";
import type { PayLink } from "@/lib/items/pay-links";
import { QuickDone, QuickTomorrow } from "./visual";

/** Where an item lives in the app, to open it among its peers. */
const LIST_PAGE: Record<string, { href: string; label: string }> = {
  task: { href: "/teendok", label: "Teendők" },
  reminder: { href: "/teendok", label: "Teendők" },
  event: { href: "/naptar", label: "Naptár" },
  assessment: { href: "/szamonkeresek", label: "Számonkérések" },
  payment: { href: "/befizetesek", label: "Befizetések" },
  bill: { href: "/szamlak", label: "Számlák" },
};

const RESPONSE: Record<string, { mark: string; label: string; cls: string }> = {
  accepted: { mark: "✓", label: "elfogadta", cls: "text-emerald-600" },
  declined: { mark: "✕", label: "elutasította", cls: "text-rose-500" },
  tentative: { mark: "?", label: "talán", cls: "text-amber-600" },
  needsAction: { mark: "·", label: "nem válaszolt", cls: "text-stone-400" },
};

function cap(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** "Csütörtök, december 3. (ma) · 16:00–17:30" */
export function whenText(w: { date: string; endDate?: string | null; time?: string | null; endTime?: string | null }, today: string): { day: string; time: string } {
  const rel = huRelative(w.date, today);
  let day = `${cap(huWeekday(w.date))}, ${huDate(w.date, { long: true })}${rel === "ma" || rel === "holnap" ? ` (${rel})` : ""}`;
  if (w.endDate && w.endDate !== w.date) day += ` – ${huWeekday(w.endDate)}, ${huDate(w.endDate, { long: true })}`;
  const time = w.time ? `${w.time}${w.endTime ? `–${w.endTime}` : ""}` : "egész nap";
  return { day, time };
}

/** Plain text with its web links made clickable. */
function Linkified({ text, className }: { text: string; className?: string }) {
  const parts = text.split(/(https?:\/\/[^\s<>"')]+)/g);
  return (
    <p className={cx("whitespace-pre-line break-words", className)}>
      {parts.map((p, i) =>
        /^https?:\/\//.test(p) ? (
          <a key={i} href={p} target="_blank" rel="noreferrer" className="font-medium text-sky-700 underline decoration-sky-300 underline-offset-2 hover:text-sky-900">
            {p.replace(/^https?:\/\/(www\.)?/, "").slice(0, 60)}
            {p.replace(/^https?:\/\/(www\.)?/, "").length > 60 ? "…" : ""}
          </a>
        ) : (
          p
        ),
      )}
    </p>
  );
}

function Fact({ icon, children, label }: { icon: React.ReactNode; children: React.ReactNode; label: string }) {
  return (
    <div className="flex items-start gap-3 py-2">
      <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-white/80 text-stone-500 ring-1 ring-white" aria-hidden>
        {icon}
      </span>
      <div className="min-w-0 flex-1 text-sm leading-snug text-stone-700">
        <p className="sr-only">{label}</p>
        {children}
      </div>
    </div>
  );
}

function Owners({ owners }: { owners: OwnerTag[] }) {
  if (!owners.length) return null;
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      {owners.map((o) => (
        <span key={o.key} className="inline-flex items-center gap-1.5 rounded-full bg-white/80 py-0.5 pl-0.5 pr-2 text-xs font-medium text-stone-700 ring-1 ring-white">
          <span className="grid h-5 w-5 place-items-center rounded-full text-[10px] font-bold text-white" style={{ background: o.color }}>
            {o.initial}
          </span>
          {o.label}
        </span>
      ))}
    </span>
  );
}

function Header({ icon, title, chips }: { icon: IconName; title: string; chips?: React.ReactNode }) {
  return (
    <div className="mt-1 flex items-start gap-3">
      <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-white/80 ring-1 ring-white">
        <Icon name={icon} className="h-8 w-8" />
      </span>
      <div className="min-w-0 flex-1">
        <h2 className="font-display text-xl font-semibold leading-tight text-balance text-stone-900">{title}</h2>
        {chips && <div className="mt-1.5 flex flex-wrap items-center gap-1.5">{chips}</div>}
      </div>
    </div>
  );
}

/* ---------- a calendar event ---------- */
export function EventDetail({ event: e, owners, kidIds, kids, today }: { event: GEvent; owners: OwnerTag[]; kidIds: string[]; kids: Kid[]; today: string }) {
  const w = whenText(eventWhen(e), today);
  const desc = e.description ? (/<[a-z][\s\S]*>/i.test(e.description) ? htmlToPlain(e.description) : e.description).trim() : "";
  const people = (e.attendees ?? []).filter((a) => !a.email?.endsWith("resource.calendar.google.com"));
  const organizer = e.organizer && !e.organizer.self ? (e.organizer.displayName ?? e.organizer.email) : null;
  return (
    <div>
      <Header icon="calendar" title={e.summary ?? "(esemény)"} chips={<Pill tone="sky">Naptár</Pill>} />
      <div className="mt-3 divide-y divide-white/70 rounded-2xl bg-white/50 px-3 ring-1 ring-white">
        <Fact icon={<Clock className="h-4 w-4" />} label="Időpont">
          <p className="font-medium text-stone-900">{w.time}</p>
          <p className="text-xs text-stone-500">{w.day}</p>
        </Fact>
        {e.location && (
          <Fact icon={<MapPin className="h-4 w-4" />} label="Helyszín">
            <a
              href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(e.location)}`}
              target="_blank"
              rel="noreferrer"
              className="font-medium text-stone-900 underline decoration-stone-300 underline-offset-2 hover:decoration-stone-600"
            >
              {e.location}
            </a>
            <p className="text-xs text-stone-500">Megnyitás térképen</p>
          </Fact>
        )}
        {(owners.length > 0 || kidIds.length > 0) && (
          <Fact icon={<Users className="h-4 w-4" />} label="Kié">
            <div className="flex flex-wrap items-center gap-1.5">
              <Owners owners={owners} />
              <KidChips kids={kids} ids={kidIds} />
            </div>
          </Fact>
        )}
        {(organizer || people.length > 0) && (
          <Fact icon={<Mail className="h-4 w-4" />} label="Résztvevők">
            {organizer && (
              <p className="text-xs text-stone-500">
                Szervező: <span className="font-medium text-stone-700">{organizer}</span>
              </p>
            )}
            {people.length > 0 && (
              <ul className="mt-1 flex flex-wrap gap-1.5">
                {people.slice(0, 14).map((a, i) => {
                  const r = RESPONSE[a.responseStatus ?? "needsAction"] ?? RESPONSE.needsAction;
                  return (
                    <li key={a.email ?? i} className="inline-flex max-w-full items-center gap-1 rounded-full bg-white/80 px-2 py-0.5 text-xs text-stone-700 ring-1 ring-white" title={r.label}>
                      <span className={cx("font-bold", r.cls)} aria-label={r.label}>
                        {r.mark}
                      </span>
                      <span className="truncate">{a.self ? "Te" : (a.displayName ?? a.email?.split("@")[0] ?? "?")}</span>
                    </li>
                  );
                })}
                {people.length > 14 && <li className="px-1 text-xs text-stone-500">+{people.length - 14}</li>}
              </ul>
            )}
          </Fact>
        )}
      </div>

      {desc && (
        <div className="mt-3 max-h-72 overflow-y-auto rounded-2xl bg-white/60 px-3.5 py-3 text-sm leading-relaxed text-stone-700 ring-1 ring-white">
          <Linkified text={desc} />
        </div>
      )}

      {e.htmlLink && (
        <a
          href={safeHref(e.htmlLink)}
          target="_blank"
          rel="noreferrer"
          className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-stone-900 px-4 py-3 text-sm font-semibold text-white shadow-lg transition hover:bg-stone-800 active:scale-[0.98]"
        >
          Megnyitás a Google Naptárban <ExternalLink className="h-4 w-4" />
        </a>
      )}
    </div>
  );
}

/* ---------- an item (task, event, payment, assessment …) ---------- */
export function ItemDetail({
  item: i,
  icon,
  owners,
  kids,
  today,
  account,
  calendarEnabled,
  payLink,
}: {
  item: Item;
  icon: IconName;
  owners: OwnerTag[];
  kids: Kid[];
  today: string;
  account: string | null;
  calendarEnabled: boolean;
  /** the payment page found in the item's email */
  payLink?: PayLink | null;
}) {
  const money = i.type === "payment" || i.type === "bill";
  const w =
    i.date && i.datePrecision === "week"
      ? { day: `${huDate(i.date, { long: true })} – ${i.endDate ? huDate(i.endDate, { long: true }) : ""} között`, time: "a hét folyamán" }
      : i.date
        ? whenText({ date: i.date, endDate: i.endDate, time: i.time, endTime: i.endTime }, today)
        : null;
  // a task or a bill has a due day rather than an all-day slot
  if (w && i.date && !i.time && i.datePrecision !== "week" && i.type !== "event") {
    const rel = huRelative(i.date, today);
    w.time = i.date < today ? `Lejárt · ${rel}` : `Határidő: ${rel}`;
  }
  const list = LIST_PAGE[i.type] ?? LIST_PAGE.task;
  const open = i.status === "open" || i.status === "waiting";
  const link = sourceLink(i, account);
  return (
    <div>
      <Header
        icon={icon}
        title={i.title}
        chips={
          <>
            {i.type === "assessment" ? <AssessmentChip kind={i.assessmentKind} /> : <TypeChip type={i.type} />}
            {i.priority === "high" && open && <Pill tone="red">fontos</Pill>}
            {i.status === "waiting" && <Pill tone="sky">várakozik</Pill>}
            {i.status === "done" && <Pill tone="emerald">kész</Pill>}
            {i.needsReview && <Pill tone="amber">átnézendő</Pill>}
            {i.category && CATEGORY_LABEL[i.category] && i.type === "task" && <span className="text-xs text-stone-500">{CATEGORY_LABEL[i.category]}</span>}
          </>
        }
      />

      {money && i.amount != null && (
        <div className="mt-3 rounded-2xl bg-emerald-50/80 px-4 py-3 ring-1 ring-white">
          <p className="font-display text-3xl font-semibold tabular-nums text-emerald-900">{formatHuf(i.amount, i.currency ?? "HUF")}</p>
          {i.payee && <p className="mt-0.5 text-sm text-emerald-900/80">{i.payee}</p>}
          {(i.paymentInfo?.account || i.paymentInfo?.reference) && (
            <div className="mt-2 grid gap-1.5 text-xs text-emerald-900/70">
              {i.paymentInfo?.account && (
                <span className="flex min-w-0 items-center gap-2">
                  <span className="w-20 shrink-0">Számlaszám</span> <CopyButton value={i.paymentInfo.account} label="Számlaszám" />
                </span>
              )}
              {i.paymentInfo?.reference && (
                <span className="flex min-w-0 items-center gap-2">
                  <span className="w-20 shrink-0">Közlemény</span> <CopyButton value={i.paymentInfo.reference} label="Közlemény" />
                </span>
              )}
            </div>
          )}
          {payLink && open && <PayButton link={payLink} className="mt-3" />}
        </div>
      )}
      {money && i.amount == null && payLink && open && <PayButton link={payLink} className="mt-3" />}

      <div className="mt-3 divide-y divide-white/70 rounded-2xl bg-white/50 px-3 ring-1 ring-white">
        {w && (
          <Fact icon={<Clock className="h-4 w-4" />} label="Időpont">
            <p className="font-medium text-stone-900">{w.time}</p>
            <p className="text-xs text-stone-500">{w.day}</p>
          </Fact>
        )}
        {(owners.length > 0 || i.kidIds.length > 0) && (
          <Fact icon={<Users className="h-4 w-4" />} label="Kié">
            <div className="flex flex-wrap items-center gap-1.5">
              <Owners owners={owners} />
              <KidChips kids={kids} ids={i.kidIds} />
            </div>
          </Fact>
        )}
        {i.subject && (
          <Fact icon={<Icon name="pencil" className="h-5 w-5" />} label="Tantárgy">
            <p className="font-medium text-stone-900">{i.subject}</p>
            {i.topics && <p className="mt-0.5 text-xs text-stone-600">{i.topics}</p>}
          </Fact>
        )}
        {i.calendarEventId && (
          <Fact icon={<CalendarCheck2 className="h-4 w-4 text-emerald-600" />} label="Naptár">
            <p className="text-stone-600">Benne van a Google Naptárban</p>
          </Fact>
        )}
      </div>

      {i.details && (
        <div className="mt-3 rounded-2xl bg-white/60 px-3.5 py-3 text-sm leading-relaxed text-stone-700 ring-1 ring-white">
          <Linkified text={i.details} />
        </div>
      )}

      {(i.sourceQuote || link) && (
        <div className="mt-3 rounded-2xl border-l-2 border-orange-300 bg-white/60 px-3.5 py-3 text-sm ring-1 ring-white">
          {i.sourceQuote && (
            <p className="italic leading-snug text-stone-700">
              <Quote className="mr-1 inline h-3.5 w-3.5 -translate-y-0.5 text-orange-400" aria-hidden />„{i.sourceQuote}”
            </p>
          )}
          <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-stone-500">
            {i.sourceContact && <span>— {i.sourceContact}</span>}
            {link && (
              <a href={link.href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium text-stone-700 underline-offset-2 hover:underline">
                <SourceIcon kind={link.kind} className="h-3.5 w-3.5" /> {link.label}
              </a>
            )}
          </p>
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-2">
        {open && i.type !== "assessment" && (
          <>
            <span className="inline-flex items-center gap-2 rounded-full bg-white/80 py-1 pl-1 pr-3 text-sm font-medium text-stone-700 ring-1 ring-white">
              <QuickDone id={i.id} label={i.title} money={money} />
              <span aria-hidden>{money ? "Befizettem" : "Kész"}</span>
            </span>
            <span className="inline-flex items-center gap-2 rounded-full bg-white/80 py-1 pl-1 pr-3 text-sm font-medium text-stone-700 ring-1 ring-white">
              <QuickTomorrow id={i.id} label={i.title} />
              <span aria-hidden>Holnapra</span>
            </span>
          </>
        )}
        <span className="ml-auto flex items-center gap-2">
          <Link href={list.href} className="inline-flex items-center gap-1 px-1 text-sm font-medium text-stone-500 hover:text-stone-900">
            {list.label} <ArrowRight className="h-4 w-4" />
          </Link>
          <span className="rounded-full bg-white/80 ring-1 ring-white">
            <ItemMenu item={toLite(i)} kids={kids} calendarEnabled={calendarEnabled} />
          </span>
        </span>
      </div>
    </div>
  );
}
