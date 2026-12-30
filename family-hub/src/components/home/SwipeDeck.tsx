"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition, type PointerEvent as RPointerEvent, type ReactNode } from "react";
import { CalendarClock, CalendarDays, CalendarPlus, Check, Clock, Headphones, Hourglass, MoreHorizontal, PartyPopper, Pencil, Quote, Star, ThumbsUp, Wallet, X } from "lucide-react";
import { triageItem, undoActivity } from "@/lib/actions";
import type { TriageAction } from "@/lib/attention";
import type { Kid } from "@/lib/family/types";
import type { SourceLink } from "@/lib/source-link";
import { SourceIcon } from "@/components/items/SourceIcon";
import type { Outcome } from "@/lib/outcome";
import { addDaysISO, huDate, todayISO, weekdayISO } from "@/lib/time";
import { ItemEditorDialog, type ItemLite } from "@/components/items/client";
import { useFeedback } from "@/components/feedback/Feedback";
import { KID_STYLES, cx } from "@/lib/ui";
import { useDeckCount } from "./DeckCount";

export type DeckKid = Pick<Kid, "id" | "name" | "color">;

export type SwipeCard = {
  id: string;
  type: string;
  typeLabel: string;
  typeChip: string;
  title: string;
  details: string | null;
  topics: string | null;
  kidIds: string[];
  subject: string | null;
  when: string | null;
  reason: string;
  urgent: boolean;
  amount: string | null;
  payee: string | null;
  quote: string | null;
  contact: string | null;
  link: SourceLink | null;
  needsReview: boolean;
  primary: { action: TriageAction; label: string };
  date: string | null;
  hasDate: boolean;
  lite: ItemLite;
};

type Dir = "right" | "left" | "up" | "down";
const THRESHOLD = 110;

function actionFor(card: SwipeCard, dir: Dir): { action: TriageAction; label: string } {
  if (dir === "right") return card.primary;
  if (dir === "left") return { action: "dismiss", label: "Elvetem" };
  if (dir === "up") return { action: "star", label: "Fontos" };
  return { action: "later", label: "Később" };
}

function PrimaryIcon({ action, className }: { action: TriageAction; className?: string }) {
  if (action === "paid") return <Wallet className={className} />;
  if (action === "calendar") return <CalendarPlus className={className} />;
  if (action === "spotify") return <Headphones className={className} />;
  return <Check className={className} />;
}

const DIR_STYLE: Record<Dir, { glow: string; stamp: string; pos: string }> = {
  right: { glow: "shadow-[0_0_80px_-10px_rgba(16,185,129,0.85)]", stamp: "border-emerald-500 text-emerald-600", pos: "left-5 top-6 -rotate-12" },
  left: { glow: "shadow-[0_0_80px_-10px_rgba(244,63,94,0.85)]", stamp: "border-rose-500 text-rose-600", pos: "right-5 top-6 rotate-12" },
  up: { glow: "shadow-[0_0_80px_-10px_rgba(245,158,11,0.9)]", stamp: "border-amber-500 text-amber-600", pos: "bottom-24 left-1/2 -translate-x-1/2" },
  down: { glow: "shadow-[0_0_80px_-10px_rgba(56,189,248,0.85)]", stamp: "border-sky-500 text-sky-600", pos: "left-1/2 top-6 -translate-x-1/2" },
};

type LogEntry = { id: string; title: string; result: string; tone: Outcome["tone"]; activityId?: string };

/** Which way the card flies out for a given decision (also used for the options sheet). */
function dirFor(action: TriageAction): Dir {
  if (action === "dismiss") return "left";
  if (action === "star") return "up";
  if (action === "later" || action === "reschedule" || action === "waiting") return "down";
  return "right";
}

function nextMonday(today: string): string {
  const wd = weekdayISO(today); // 1 = Monday
  return addDaysISO(today, 8 - wd);
}

export function SwipeDeck({ cards, kids, calendarEnabled }: { cards: SwipeCard[]; kids: Kid[]; calendarEnabled: boolean }) {
  const [gone, setGone] = useState<Set<string>>(new Set());
  const [front, setFront] = useState<string | null>(null);
  const [drag, setDrag] = useState({ x: 0, y: 0, active: false });
  const [exit, setExit] = useState<{ id: string; dir: Dir } | null>(null);
  const [log, setLog] = useState<LogEntry[]>([]);
  const [sheet, setSheet] = useState<SwipeCard | null>(null);
  const [editing, setEditing] = useState<SwipeCard | null>(null);
  const editorRef = useRef<HTMLDialogElement>(null);
  const [, start] = useTransition();
  const origin = useRef<{ x: number; y: number } | null>(null);
  const fb = useFeedback();

  const visible = useMemo(() => {
    const list = cards.filter((c) => !gone.has(c.id));
    if (front) {
      const i = list.findIndex((c) => c.id === front);
      if (i > 0) list.unshift(...list.splice(i, 1));
    }
    return list;
  }, [cards, gone, front]);
  const top = visible[0];
  // Counts are derived from one place: cards decided in this visit + cards still in the pack.
  const done = gone.size;
  const remaining = visible.length;
  const total = done + remaining;
  const deckCount = useDeckCount();
  const setRemaining = deckCount?.setRemaining;
  useEffect(() => {
    setRemaining?.(remaining);
  }, [remaining, setRemaining]);

  useEffect(() => {
    if (editing) editorRef.current?.showModal();
  }, [editing]);

  const restore = (id: string) =>
    setGone((g) => {
      const n = new Set(g);
      n.delete(id);
      return n;
    });

  const undo = useCallback(
    (entry: LogEntry) => {
      if (!entry.activityId) return;
      restore(entry.id);
      setFront(entry.id);
      setLog((l) => l.filter((x) => x !== entry));
      start(async () => fb.show(await undoActivity(entry.activityId!)));
    },
    [fb],
  );

  const commit = useCallback(
    (card: SwipeCard, action: TriageAction, opts?: { date?: string }) => {
      setGone((g) => new Set(g).add(card.id));
      setFront((f) => (f === card.id ? null : f));
      setExit(null);
      setDrag({ x: 0, y: 0, active: false });
      start(async () => {
        const res = await triageItem(card.id, action, opts);
        if (!res.ok) {
          restore(card.id);
          fb.show(res.outcome);
          return;
        }
        const entry: LogEntry = { id: card.id, title: card.title, result: res.outcome.title, tone: res.outcome.tone, activityId: res.outcome.activityId };
        setLog((l) => [entry, ...l].slice(0, 30));
        fb.show(res.outcome, { undo: () => undo(entry) });
      });
    },
    [fb, undo],
  );

  const decide = useCallback(
    (card: SwipeCard, action: TriageAction, opts?: { date?: string }) => {
      if (exit) return;
      setSheet(null);
      const reduce = typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (reduce || card.id !== top?.id) return commit(card, action, opts);
      setExit({ id: card.id, dir: dirFor(action) });
      setTimeout(() => commit(card, action, opts), 280);
    },
    [exit, top, commit],
  );

  const fling = useCallback((dir: Dir) => top && decide(top, actionFor(top, dir).action), [top, decide]);

  // Arrow keys work while the deck (or one of its buttons) has focus, so normal page scrolling is untouched.
  const onKeyDown = (e: import("react").KeyboardEvent<HTMLDivElement>) => {
    if (e.metaKey || e.ctrlKey || e.altKey || sheet || editing) return;
    const map: Record<string, Dir> = { ArrowRight: "right", ArrowLeft: "left", ArrowUp: "up", ArrowDown: "down" };
    if (map[e.key] && top) {
      e.preventDefault();
      fling(map[e.key]);
    } else if (e.key.toLowerCase() === "z" && log[0]?.activityId) {
      undo(log[0]);
    } else if (e.key === "Enter" && top) {
      setSheet(top);
    }
  };

  const onDown = (e: RPointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("a, button")) return;
    origin.current = { x: e.clientX, y: e.clientY };
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrag({ x: 0, y: 0, active: true });
  };
  const onMove = (e: RPointerEvent<HTMLDivElement>) => {
    if (!origin.current) return;
    setDrag({ x: e.clientX - origin.current.x, y: e.clientY - origin.current.y, active: true });
  };
  const onUp = () => {
    if (!origin.current) return;
    origin.current = null;
    const { x, y } = drag;
    const ax = Math.abs(x);
    const ay = Math.abs(y);
    if (ax > THRESHOLD && ax >= ay) return fling(x > 0 ? "right" : "left");
    if (ay > THRESHOLD && ay > ax) return fling(y < 0 ? "up" : "down");
    // a plain tap (no real drag) opens the options
    if (ax < 6 && ay < 6 && top) setSheet(top);
    setDrag({ x: 0, y: 0, active: false });
  };

  const liveDir: Dir | null = (() => {
    if (exit) return exit.dir;
    const ax = Math.abs(drag.x);
    const ay = Math.abs(drag.y);
    if (Math.max(ax, ay) < 24) return null;
    if (ax >= ay) return drag.x > 0 ? "right" : "left";
    return drag.y < 0 ? "up" : "down";
  })();
  const progress = exit ? 1 : Math.min(1, Math.max(Math.abs(drag.x), Math.abs(drag.y)) / THRESHOLD);

  const exitTransform = exit
    ? { right: "translate(140%, 10%) rotate(28deg)", left: "translate(-140%, 10%) rotate(-28deg)", up: "translate(0, -130%) scale(0.9)", down: "translate(0, 130%) scale(0.9)" }[exit.dir]
    : null;

  return (
    <div
      tabIndex={0}
      onKeyDown={onKeyDown}
      aria-label="Reggeli szkennelés kártyái – nyilakkal is dönthetsz, Enter: további lehetőségek"
      className="flex flex-col items-center rounded-[32px] outline-none focus-visible:ring-2 focus-visible:ring-violet-200"
    >
      {top ? (
        <>
          <div className="mb-3 flex w-full max-w-[440px] items-center justify-between text-xs text-stone-500">
            <span>
              <span className="font-semibold text-stone-800 tabular-nums">{Math.min(done + 1, total)}</span> / {total}
            </span>
            <div className="mx-3 h-1.5 flex-1 overflow-hidden rounded-full bg-white/60 ring-1 ring-white">
              <div className="h-full rounded-full bg-gradient-to-r from-amber-200 via-rose-300 to-violet-300 transition-all duration-500" style={{ width: `${(done / Math.max(total, 1)) * 100}%` }} />
            </div>
            <span className="tabular-nums">{remaining} hátra</span>
          </div>

          <div className="relative h-[400px] w-full max-w-[440px] [perspective:1200px] sm:h-[460px]">
            {visible
              .slice(0, 3)
              .reverse()
              .map((card) => {
                const depth = visible.indexOf(card);
                const isTop = depth === 0;
                const style = isTop
                  ? {
                      transform: exitTransform ?? `translate(${drag.x}px, ${drag.y}px) rotate(${drag.x / 16}deg)`,
                      transition: drag.active && !exit ? "none" : "transform 0.3s cubic-bezier(.2,.8,.2,1), opacity 0.3s",
                      opacity: exit ? 0 : 1,
                    }
                  : {
                      transform: `translateY(${depth * 16 + progress * -8 * depth}px) scale(${1 - depth * 0.05 + progress * 0.025 * depth})`,
                      transition: "transform 0.3s ease",
                      opacity: depth === 1 ? 0.85 : 0.55,
                    };
                return (
                  <div
                    key={card.id}
                    className={cx("absolute inset-0 select-none touch-none", isTop ? "z-30 cursor-grab active:cursor-grabbing" : depth === 1 ? "z-20" : "z-10")}
                    style={style}
                    onPointerDown={isTop ? onDown : undefined}
                    onPointerMove={isTop ? onMove : undefined}
                    onPointerUp={isTop ? onUp : undefined}
                    onPointerCancel={isTop ? onUp : undefined}
                    aria-hidden={!isTop}
                  >
                    <CardFace card={card} kids={kids} glow={isTop && liveDir ? DIR_STYLE[liveDir].glow : ""} />
                    {isTop && liveDir && (
                      <span
                        className={cx(
                          "pointer-events-none absolute rounded-xl border-4 bg-white/90 px-3 py-1 font-display text-2xl font-bold uppercase tracking-wider",
                          DIR_STYLE[liveDir].stamp,
                          DIR_STYLE[liveDir].pos,
                        )}
                        style={{ opacity: progress }}
                      >
                        {actionFor(card, liveDir).label}
                      </span>
                    )}
                  </div>
                );
              })}
          </div>

          <div className="mt-5 grid w-full max-w-[440px] grid-cols-5 items-start gap-1">
            <DeckButton label="Elvetem" hint="←" onClick={() => fling("left")} tone="bg-rose-50 text-rose-400 hover:bg-rose-100">
              <X className="h-5 w-5" />
            </DeckButton>
            <DeckButton label="Később" hint="↓" onClick={() => fling("down")} tone="bg-sky-50 text-sky-400 hover:bg-sky-100">
              <Clock className="h-5 w-5" />
            </DeckButton>
            <DeckButton label="Fontos" hint="↑" onClick={() => fling("up")} tone="bg-amber-50 text-amber-400 hover:bg-amber-100">
              <Star className="h-5 w-5" />
            </DeckButton>
            <DeckButton label="Több…" hint="Enter" onClick={() => setSheet(top)} tone="bg-white text-stone-500 hover:bg-stone-50">
              <MoreHorizontal className="h-5 w-5" />
            </DeckButton>
            <DeckButton label={top.primary.label} hint="→" onClick={() => fling("right")} tone="bg-emerald-300 text-white shadow-lg shadow-emerald-200 hover:bg-emerald-400" big>
              <PrimaryIcon action={top.primary.action} className="h-6 w-6" />
            </DeckButton>
          </div>
          <p className="mt-3 max-w-[440px] text-center text-[11px] leading-relaxed text-stone-400">
            Húzd: <b className="text-stone-600">→ {top.primary.label.toLowerCase()}</b> · ← elvetem · ↑ fontos · ↓ holnap újra · koppints = több
          </p>
        </>
      ) : (
        <div className="flex h-full min-h-[420px] w-full flex-col items-center justify-center gap-3 glass rounded-[28px] p-8 text-center">
          <PartyPopper className="h-10 w-10 text-amber-400" />
          <p className="font-display text-2xl font-semibold">Minden átnézve</p>
          <p className="max-w-xs text-sm text-stone-500">A reggeli szkennelés összes új tételéről döntöttél. Holnap reggel jönnek a következők.</p>
        </div>
      )}

      {log.length > 0 && (
        <div className="mt-6 w-full max-w-[440px] glass rounded-3xl p-3">
          <p className="mb-2 px-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-stone-400">Most feldolgozva · {log.length}</p>
          <ul className="space-y-1">
            {log.slice(0, 6).map((e) => (
              <li key={`${e.id}-${e.result}`} className="flex items-center gap-2 rounded-xl px-2 py-1.5 text-sm hover:bg-stone-50">
                <span className={cx("h-2 w-2 shrink-0 rounded-full", TONE_DOT[e.tone])} />
                <span className="min-w-0 flex-1 truncate text-stone-700">{e.result}</span>
                {e.activityId && (
                  <button type="button" onClick={() => undo(e)} className="shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold text-stone-500 ring-1 ring-stone-200 hover:bg-stone-100">
                    vissza
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {sheet && (
        <OptionsSheet
          card={sheet}
          calendarEnabled={calendarEnabled}
          onClose={() => setSheet(null)}
          onPick={(action, opts) => decide(sheet, action, opts)}
          onEdit={() => {
            setEditing(sheet);
            setSheet(null);
          }}
        />
      )}
      {editing && (
        <ItemEditorDialog
          key={editing.id}
          ref={(el) => {
            editorRef.current = el;
            el?.addEventListener("close", () => setEditing(null), { once: true });
          }}
          item={editing.lite}
          kids={kids}
        />
      )}
    </div>
  );
}

const TONE_DOT: Record<Outcome["tone"], string> = { ok: "bg-emerald-400", info: "bg-sky-400", warn: "bg-amber-400", error: "bg-red-400" };

function DeckButton({ children, label, hint, onClick, tone, big }: { children: ReactNode; label: string; hint: string; onClick: () => void; tone: string; big?: boolean }) {
  return (
    <button type="button" onClick={onClick} title={`${label} (${hint})`} className="group flex flex-col items-center gap-1.5 text-[11px] font-medium text-stone-500">
      <span className={cx("grid place-items-center rounded-full shadow-sm ring-1 ring-stone-100 transition-all duration-200 group-hover:scale-110 group-active:scale-95", big ? "h-14 w-14" : "h-12 w-12", tone)}>
        {children}
      </span>
      <span className="max-w-full truncate px-0.5 leading-tight">{label}</span>
    </button>
  );
}

type Option = { action: TriageAction; label: string; hint: string; icon: ReactNode; opts?: { date?: string }; danger?: boolean };

function OptionsSheet({
  card,
  calendarEnabled,
  onClose,
  onPick,
  onEdit,
}: {
  card: SwipeCard;
  calendarEnabled: boolean;
  onClose: () => void;
  onPick: (action: TriageAction, opts?: { date?: string }) => void;
  onEdit: () => void;
}) {
  const today = todayISO();
  const [custom, setCustom] = useState(card.date && card.date > today ? card.date : addDaysISO(today, 2));
  const money = card.type === "payment" || card.type === "bill";
  const timed = card.type === "event" || card.type === "assessment";

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const podcast = card.type === "podcast";
  const finish: Option[] = podcast
    ? [
        ...(card.primary.action === "spotify"
          ? [{ action: "spotify" as const, label: "Spotify listára teszem", hint: "Megkeresi az epizódot, és hozzáadja a podcast-listádhoz a Spotify-on.", icon: <Headphones className="h-4 w-4" /> }]
          : []),
        { action: "done", label: "Meghallgattam / nem kell – lezárom", hint: "Kikerül a döntésre váró tételek közül.", icon: <Check className="h-4 w-4" /> },
      ]
    : [
    money
      ? { action: "paid", label: "Befizettem", hint: "Fizetettnek jelöli mai dátummal.", icon: <Wallet className="h-4 w-4" /> }
      : {
          action: "done",
          label: card.type === "assessment" ? "Megírta – lezárom" : card.type === "event" ? "Megvolt – lezárom" : "Kész, elintéztem",
          hint: "Kipipálja; eltűnik a nyitott tételek közül.",
          icon: <Check className="h-4 w-4" />,
        },
  ];
  if (calendarEnabled && card.hasDate && !podcast) {
    finish.push({
      action: "calendar",
      label: card.type === "assessment" ? "Naptárba + gyakorló idősávok" : "Naptárba teszem",
      hint: card.type === "assessment" ? "Beírja a számonkérést és 1–3 gyakorlásra szánt idősávot a Google Naptárba." : "Beírja a Google Naptárba, emlékeztetővel.",
      icon: <CalendarPlus className="h-4 w-4" />,
    });
  }
  finish.push({ action: "ack", label: "Rendben, marad így", hint: "Jóváhagyja; nyitott tételként megmarad.", icon: <ThumbsUp className="h-4 w-4" /> });

  const when: Option[] = [
    { action: "reschedule", label: "Holnapra", hint: `Új dátum: ${huDate(addDaysISO(today, 1), { weekday: true })}.`, icon: <CalendarClock className="h-4 w-4" />, opts: { date: addDaysISO(today, 1) } },
    // on Sundays "next Monday" is tomorrow, so offer "in a week" instead of a duplicate
    nextMonday(today) === addDaysISO(today, 1)
      ? { action: "reschedule", label: "Egy hét múlva", hint: `Új dátum: ${huDate(addDaysISO(today, 7), { weekday: true })}.`, icon: <CalendarClock className="h-4 w-4" />, opts: { date: addDaysISO(today, 7) } }
      : { action: "reschedule", label: "Jövő hétfőre", hint: `Új dátum: ${huDate(nextMonday(today), { weekday: true })}.`, icon: <CalendarClock className="h-4 w-4" />, opts: { date: nextMonday(today) } },
  ];

  const state: Option[] = [
    { action: "waiting", label: "Várok valakire", hint: "Más lépésére vársz – a Várakozik listába kerül.", icon: <Hourglass className="h-4 w-4" /> },
    { action: "star", label: "Fontosnak jelölöm", hint: "Piros „fontos” címke, előrébb kerül a napi listán.", icon: <Star className="h-4 w-4" /> },
    { action: "later", label: "Később döntök", hint: "Holnap reggel újra itt lesz; semmi nem változik.", icon: <Clock className="h-4 w-4" /> },
  ];

  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-stone-900/25 backdrop-blur-sm sm:items-center" onClick={onClose} role="presentation">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Mit tegyek vele: ${card.title}`}
        onClick={(e) => e.stopPropagation()}
        className="rise max-h-[88dvh] w-full max-w-md overflow-y-auto glass-bar rounded-t-[28px] border p-5 text-ink shadow-2xl sm:rounded-[28px]"
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted">Mit tegyek vele?</p>
            <h3 className="mt-1 font-display text-xl font-semibold leading-snug">{card.title}</h3>
            {card.when && <p className="mt-0.5 text-sm text-muted">{card.when}</p>}
          </div>
          <button type="button" onClick={onClose} className="rounded-full p-1.5 text-muted hover:bg-surface-2" aria-label="Bezárás">
            <X className="h-5 w-5" />
          </button>
        </div>

        <OptionGroup title="Elintézés" options={finish} onPick={onPick} />
        <OptionGroup title={timed ? "Dátum módosítása" : "Áthelyezés"} options={when} onPick={onPick}>
          <div className="flex items-center gap-2 rounded-2xl px-3 py-2">
            <CalendarDays className="h-4 w-4 shrink-0 text-muted" />
            <input
              type="date"
              value={custom}
              min={today}
              onChange={(e) => setCustom(e.target.value)}
              aria-label="Másik nap"
              className="min-w-0 flex-1 rounded-xl border border-line bg-surface-2 px-3 py-1.5 text-sm"
            />
            <button
              type="button"
              disabled={!custom}
              onClick={() => onPick("reschedule", { date: custom })}
              className="shrink-0 rounded-full bg-ink px-3 py-1.5 text-xs font-semibold text-surface disabled:opacity-40"
            >
              Erre a napra
            </button>
          </div>
        </OptionGroup>
        <OptionGroup title="Állapot" options={state} onPick={onPick} />

        <div className="mt-4 grid grid-cols-2 gap-2 border-t border-line pt-4">
          <button type="button" onClick={onEdit} className="inline-flex items-center justify-center gap-2 rounded-full px-3 py-2 text-sm font-medium ring-1 ring-line ring-inset hover:bg-surface-2">
            <Pencil className="h-4 w-4" /> Szerkesztés
          </button>
          {card.link ? (
            <a href={card.link.href} target="_blank" rel="noreferrer" className="inline-flex items-center justify-center gap-2 rounded-full px-3 py-2 text-sm font-medium ring-1 ring-line ring-inset hover:bg-surface-2">
              <SourceIcon kind={card.link.kind} className="h-4 w-4" /> {card.link.label}
            </a>
          ) : (
            <span />
          )}
          <button
            type="button"
            onClick={() => onPick("dismiss")}
            className="col-span-2 inline-flex items-center justify-center gap-2 rounded-full px-3 py-2 text-sm font-semibold text-red-700 ring-1 ring-red-200 ring-inset hover:bg-red-50 dark:text-red-300 dark:ring-red-900 dark:hover:bg-red-950/40"
          >
            <X className="h-4 w-4" /> Elvetem – nem releváns
          </button>
        </div>
      </div>
    </div>
  );
}

function OptionGroup({ title, options, onPick, children }: { title: string; options: Option[]; onPick: (a: TriageAction, o?: { date?: string }) => void; children?: ReactNode }) {
  return (
    <section className="mb-3">
      <p className="mb-1 px-1 text-[11px] font-semibold uppercase tracking-[0.16em] text-muted">{title}</p>
      <div className="rounded-2xl bg-surface-2/60 ring-1 ring-line ring-inset">
        {options.map((o) => (
          <button
            key={`${o.action}-${o.label}`}
            type="button"
            onClick={() => onPick(o.action, o.opts)}
            className="flex w-full items-start gap-3 rounded-2xl px-3 py-2.5 text-left hover:bg-surface-2"
          >
            <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-surface text-ink-2 ring-1 ring-line">{o.icon}</span>
            <span className="min-w-0">
              <span className="block text-sm font-semibold">{o.label}</span>
              <span className="block text-xs text-muted">{o.hint}</span>
            </span>
          </button>
        ))}
        {children}
      </div>
    </section>
  );
}

/** Cards are always light, so drop the dark-mode variants of shared chip styles. */
const light = (cls: string) => cls.split(" ").filter((c) => !c.startsWith("dark:")).join(" ");

function CardFace({ card, kids, glow }: { card: SwipeCard; kids: DeckKid[]; glow: string }) {
  const cardKids = card.kidIds.map((id) => kids.find((k) => k.id === id)).filter(Boolean) as DeckKid[];
  const band = cardKids[0] ? KID_STYLES[cardKids[0].color].band : "bg-gradient-to-r from-amber-400 to-rose-400";
  return (
    <article
      className={cx(
        "relative flex h-full flex-col overflow-hidden rounded-[28px] bg-gradient-to-b from-white/90 to-white/65 p-6 text-stone-900 shadow-[inset_0_1px_0_rgba(255,255,255,0.95),0_30px_60px_-25px_rgba(80,60,140,0.45)] ring-1 ring-white backdrop-blur-xl backdrop-saturate-150 transition-shadow dark:from-stone-50 dark:to-stone-200",
        glow,
      )}
    >
      <span className={cx("absolute inset-x-0 top-0 h-1.5", band)} />
      <div className="flex flex-wrap items-center gap-2">
        <span className={cx("rounded-md px-1.5 py-0.5 text-[11px] font-bold uppercase tracking-wide", light(card.typeChip))}>{card.typeLabel}</span>
        {cardKids.map((k) => (
          <span key={k.id} className={cx("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset", light(KID_STYLES[k.color].chip))}>
            {k.name}
          </span>
        ))}
        {card.needsReview && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900">átnézendő</span>}
        {card.reason && (
          <span className={cx("ml-auto rounded-full px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide", card.urgent ? "bg-rose-100 text-rose-600" : "bg-stone-100 text-stone-600")}>
            {card.reason}
          </span>
        )}
      </div>

      <h3 className="mt-4 font-display text-[26px] font-semibold leading-[1.1] tracking-tight text-balance">{card.title}</h3>
      {card.when && <p className="mt-2 text-sm font-medium text-stone-600">{card.when}</p>}
      {(card.amount || card.payee) && (
        <p className="mt-2 flex items-baseline gap-2">
          {card.amount && <span className="font-display text-3xl font-semibold tabular-nums">{card.amount}</span>}
          {card.payee && <span className="truncate text-sm text-stone-500">{card.payee}</span>}
        </p>
      )}
      {(card.topics || card.details) && <p className="mt-3 line-clamp-3 text-sm leading-snug text-stone-600">{card.topics ?? card.details}</p>}

      <div className="mt-auto pt-4">
        {card.quote && (
          <figure className="rounded-2xl bg-stone-900/[0.04] p-4 ring-1 ring-stone-900/5">
            <Quote className="mb-1 h-4 w-4 text-stone-400" />
            <blockquote className="line-clamp-4 font-display text-[15px] italic leading-snug text-stone-700">„{card.quote}”</blockquote>
            <figcaption className="mt-2 flex items-center justify-between gap-2 text-xs text-stone-500">
              <span className="truncate">— {card.contact ?? "forrás"}</span>
              {card.link && (
                <a href={card.link.href} target="_blank" rel="noreferrer" className="inline-flex shrink-0 items-center gap-1 font-medium text-stone-700 hover:text-stone-950">
                  <SourceIcon kind={card.link.kind} className="h-3.5 w-3.5" /> {card.link.kind === "mail" ? "levél" : "poszt"}
                </a>
              )}
            </figcaption>
          </figure>
        )}
      </div>
    </article>
  );
}
