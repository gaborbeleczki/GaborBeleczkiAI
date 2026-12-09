"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowRight } from "lucide-react";
import { Icon } from "@/components/icons/pastel";
import { EVENT_CATEGORY, type OwnerTag } from "@/lib/events/classify";
import type { AgendaEvent } from "@/lib/events/agenda";
import { huDate, huRelative, huWeekday } from "@/lib/time";
import { cx, safeHref } from "@/lib/ui";

export function OwnerAvatars({ owners, size = "md" }: { owners: OwnerTag[]; size?: "sm" | "md" }) {
  if (!owners.length) return null;
  const dim = size === "sm" ? "h-5 w-5 text-[10px]" : "h-7 w-7 text-xs";
  return (
    <span className="flex shrink-0 -space-x-1.5" title={owners.length > 1 ? `Közös: ${owners.map((o) => o.label).join(", ")}` : owners[0].label}>
      {owners.map((o) => (
        <span key={o.key} className={cx("grid place-items-center rounded-full font-bold text-white ring-2 ring-white", dim)} style={{ background: o.color }} aria-label={o.label}>
          {o.initial}
        </span>
      ))}
    </span>
  );
}

function dayLabel(date: string, today: string) {
  const rel = huRelative(date, today);
  return rel === "ma" || rel === "holnap" ? `${rel} · ${huWeekday(date)}` : `${huWeekday(date)} · ${huDate(date)}`;
}

/** The parents' own programme for the next days, tagged by whose it is and what kind of event it is. */
export function AdultAgenda({
  events,
  parents,
  today,
  days,
  hint,
}: {
  events: AgendaEvent[];
  parents: OwnerTag[];
  today: string;
  days: number;
  hint?: string | null;
}) {
  const [filter, setFilter] = useState<string>("all");
  const shared = (e: AgendaEvent) => e.owners.length > 1;
  const shown = events.filter((e) => (filter === "all" ? true : filter === "shared" ? shared(e) : e.owners.some((o) => o.key === filter)));
  const byDay = new Map<string, AgendaEvent[]>();
  for (const e of shown) byDay.set(e.date, [...(byDay.get(e.date) ?? []), e]);

  const chips: { key: string; label: string; color?: string; n: number }[] = [
    { key: "all", label: "Mind", n: events.length },
    ...parents.map((p) => ({ key: p.key, label: p.label, color: p.color, n: events.filter((e) => e.owners.some((o) => o.key === p.key)).length })),
    ...(parents.length > 1 ? [{ key: "shared", label: "Közös", n: events.filter(shared).length }] : []),
  ];

  return (
    <section className="glass mb-8 rounded-[32px] p-4 sm:p-6" aria-labelledby="felnott-programok">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="felnott-programok" className="flex items-center gap-2 font-display text-xl font-semibold">
          <span className="grid h-10 w-10 place-items-center rounded-2xl bg-fuchsia-50">
            <Icon name="ticket" className="icon-float h-7 w-7" />
          </span>
          Felnőtt programok
          <span className="text-sm font-normal text-stone-500">· {days} nap</span>
        </h2>
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Kié">
          {chips.map((c) => (
            <button
              key={c.key}
              type="button"
              role="tab"
              aria-selected={filter === c.key}
              onClick={() => setFilter(c.key)}
              className={cx(
                "inline-flex min-h-9 touch-manipulation items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition active:scale-95",
                filter === c.key ? "bg-stone-900 text-white shadow" : "glass-strong text-stone-600 hover:bg-white",
              )}
            >
              {c.color && <span className="h-2.5 w-2.5 rounded-full" style={{ background: c.color }} />}
              {c.key === "shared" && (
                <span className="flex -space-x-1">
                  {parents.slice(0, 2).map((p) => (
                    <span key={p.key} className="h-2.5 w-2.5 rounded-full ring-1 ring-white" style={{ background: p.color }} />
                  ))}
                </span>
              )}
              {c.label}
              <span className={cx("tabular-nums", filter === c.key ? "text-white/70" : "text-stone-400")}>{c.n}</span>
            </button>
          ))}
        </div>
      </div>

      {byDay.size ? (
        <div className="mt-4 space-y-4">
          {Array.from(byDay.entries()).map(([date, list]) => (
            <div key={date}>
              <p className={cx("mb-1.5 text-[11px] font-bold uppercase tracking-[0.14em]", date === today ? "text-accent" : "text-stone-400")}>{dayLabel(date, today)}</p>
              <ul className="space-y-2">
                {list.map((e, i) => {
                  const cat = EVENT_CATEGORY[e.category];
                  const when = e.time ? `${e.time}${e.endTime ? `–${e.endTime}` : ""}` : e.endDate ? `${huDate(e.date)} – ${huDate(e.endDate)}` : "egész nap";
                  const body = (
                    <>
                      <span className={cx("grid h-11 w-11 shrink-0 place-items-center rounded-2xl", cat.tint)}>
                        <Icon name={cat.icon} className="h-7 w-7" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="line-clamp-2 block font-medium leading-snug break-words text-stone-800">{e.title}</span>
                        <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-stone-500">
                          <span className="font-mono tabular-nums">{when}</span>
                          <span className="rounded-full bg-white/70 px-2 py-px text-[10px] font-bold uppercase tracking-wide text-stone-500 ring-1 ring-white">{cat.label}</span>
                          {e.where && <span className="truncate">{e.where}</span>}
                        </span>
                      </span>
                      <span className="flex flex-col items-end gap-1">
                        <OwnerAvatars owners={e.owners} />
                        <span className="text-[10px] font-semibold text-stone-500">{e.owners.length > 1 ? "Közös" : (e.owners[0]?.label ?? "")}</span>
                      </span>
                    </>
                  );
                  const cls = "stagger flex items-center gap-3 rounded-2xl glass-strong px-3 py-2.5 transition active:scale-[0.98]";
                  return (
                    <li key={e.key} style={{ animationDelay: `${i * 50}ms` }}>
                      {e.href?.startsWith("/") ? (
                        <Link href={e.href} className={cls}>
                          {body}
                        </Link>
                      ) : safeHref(e.href) ? (
                        <a href={safeHref(e.href)} target="_blank" rel="noreferrer" className={cls}>
                          {body}
                        </a>
                      ) : (
                        <div className={cls}>{body}</div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      ) : (
        <div className="mt-4 glass-strong rounded-2xl px-4 py-6 text-center">
          <Icon name="leaf" className="mx-auto h-10 w-10" />
          <p className="mt-1 font-display text-lg">{filter === "all" ? "Nincs felnőtt program a következő napokban" : "Ebben a nézetben nincs program"}</p>
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-stone-500">
        {hint ? <p className="max-w-xl">{hint}</p> : <span />}
        <Link href="/naptar" className="inline-flex items-center gap-1 font-medium hover:text-stone-800">
          Heti naptár <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>
    </section>
  );
}
