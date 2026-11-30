"use client";

import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import dynamic from "next/dynamic";
import { ArrowRight, Inbox, Sparkles, X } from "lucide-react";
import type { Kid } from "@/lib/family/types";
import { KID_STYLES, cx } from "@/lib/ui";
import { DeckCountProvider, useDeckCount } from "./DeckCount";
import { Icon } from "@/components/icons/pastel";
import type { SwipeCard } from "./SwipeDeck";

// The swipe deck is the heaviest client code on the home page and only needed once opened:
// load it on demand (warmed up when the pointer nears the launcher).
const loadDeck = () => import("./SwipeDeck");
const SwipeDeck = dynamic(() => loadDeck().then((m) => m.SwipeDeck), { ssr: false });

/** "New items to decide" – lives below the day overview and opens the swipe deck full screen. */
export function DeckLauncher({ cards, kids, calendarEnabled }: { cards: SwipeCard[]; kids: Kid[]; calendarEnabled: boolean }) {
  return (
    <DeckCountProvider initial={cards.length}>
      <Launcher cards={cards} kids={kids} calendarEnabled={calendarEnabled} />
    </DeckCountProvider>
  );
}

function Launcher({ cards, kids, calendarEnabled }: { cards: SwipeCard[]; kids: Kid[]; calendarEnabled: boolean }) {
  const [open, setOpen] = useState(false);
  // the deck stays mounted after the first open, so its "most feldolgozva" log survives closing
  const [mounted, setMounted] = useState(false);
  const openDeck = useCallback(() => {
    setMounted(true);
    setOpen(true);
  }, []);
  const close = useCallback(() => {
    setOpen(false);
    if (window.location.hash === "#dontesre") history.replaceState(null, "", window.location.pathname + window.location.search);
  }, []);
  const live = useDeckCount()?.remaining;
  // before the deck is opened the server list is the truth; after that the deck reports its live count
  const remaining = mounted && live != null ? live : cards.length;
  const preview = cards.slice(0, 3);

  // #dontesre in the URL (from the day overview shortcut) opens the deck directly
  useEffect(() => {
    const check = () => {
      if (window.location.hash === "#dontesre" && cards.length) openDeck();
    };
    check();
    window.addEventListener("hashchange", check);
    return () => window.removeEventListener("hashchange", check);
  }, [cards.length, openDeck]);

  useEffect(() => {
    if (!open) return;
    // No body scroll lock: toggling body overflow makes iOS Safari misplace fixed/sticky bars
    // (the bottom menu ended up mid-screen). The overlay is opaque and contains its own overscroll.
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !document.querySelector("[role=dialog][aria-modal=true], dialog[open]")) close();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
    };
  }, [open, close]);

  return (
    <>
      <section id="dontesre" className="relative mb-8 scroll-mt-24 overflow-hidden rounded-[32px] bg-gradient-to-br from-[#f5efff] via-[#fdf0f6] to-[#fff6ea] text-stone-800 shadow-[0_24px_60px_-35px_rgba(80,60,140,0.5)] ring-1 ring-white">
        <div aria-hidden className="pointer-events-none absolute -right-16 -top-24 h-64 w-64 rounded-full bg-[#ffc9de] opacity-70 blur-3xl float-a" />
        <div aria-hidden className="pointer-events-none absolute -bottom-24 left-10 h-56 w-72 rounded-full bg-[#d6ccff] opacity-70 blur-3xl float-b" />
        <div className="relative flex flex-col gap-6 p-5 sm:flex-row sm:items-center sm:p-7">
          <div className="min-w-0 flex-1">
            <p className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.22em] text-stone-400">
              <Sparkles className="h-3.5 w-3.5 text-amber-400" /> Levelekből
            </p>
            <h2 className="mt-2 font-display text-2xl font-semibold leading-tight sm:text-3xl">
              {remaining ? (
                <>
                  <span className="tabular-nums text-violet-500">{remaining}</span> új tétel döntésre vár
                </>
              ) : (
                "Minden új tételről döntöttél"
              )}
            </h2>
            <div className="mt-3 flex flex-wrap gap-1.5" aria-hidden>
              {(["check", "calendar", "reschedule", "hourglass", "star", "cross"] as const).map((n, i) => (
                <span key={n} className="stagger grid h-10 w-10 place-items-center rounded-2xl bg-white/85 shadow-sm ring-1 ring-white" style={{ animationDelay: `${i * 60}ms` }}>
                  <Icon name={n} className="h-6 w-6" />
                </span>
              ))}
            </div>
            {remaining > 0 && (
              <button
                type="button"
                onClick={openDeck}
                onPointerEnter={loadDeck}
                onFocus={loadDeck}
                className="mt-4 inline-flex items-center gap-2 rounded-full bg-violet-400 px-5 py-2.5 text-sm font-semibold text-white shadow-[0_10px_24px_-8px_rgba(139,92,246,0.7)] transition-transform hover:scale-[1.04] active:scale-95"
              >
                Átnézés <ArrowRight className="h-4 w-4" />
              </button>
            )}
          </div>

          {preview.length > 0 ? (
            <button type="button" onClick={openDeck} onPointerEnter={loadDeck} onFocus={loadDeck} onTouchStart={loadDeck} className="group relative mx-auto h-36 w-56 shrink-0 transition-transform hover:-translate-y-1 sm:mx-0" aria-label="Átnézés indítása">
              {preview
                .slice()
                .reverse()
                .map((c, idx, arr) => {
                  const depth = arr.length - 1 - idx;
                  const kid = kids.find((k) => k.id === c.kidIds[0]);
                  return (
                    <div
                      key={c.id}
                      className={cx(
                        "absolute inset-x-0 top-0 h-[104px] rounded-2xl p-3 text-left text-stone-900 shadow-[0_14px_30px_-14px_rgba(80,60,140,0.5)] ring-1 ring-white transition-transform duration-300 group-hover:rotate-0",
                        depth === 0 ? "bg-white" : depth === 1 ? "bg-violet-100" : "bg-rose-100",
                      )}
                      style={{ transform: `translateY(${depth * 12}px) rotate(${depth * 3.5}deg) scale(${1 - depth * 0.05})` }}
                    >
                      <span className={cx("absolute inset-x-0 top-0 h-1 rounded-t-2xl", kid ? KID_STYLES[kid.color].band : "bg-amber-400")} />
                      {/* only the front card shows text – the ones behind are just the stack */}
                      {depth === 0 && (
                        <>
                          <p className="mt-1 text-[10px] font-bold uppercase tracking-wide text-stone-500">{c.typeLabel}</p>
                          <p className="line-clamp-2 font-display text-[15px] font-semibold leading-snug">{c.title}</p>
                          {c.when && <p className="mt-1 truncate text-[11px] text-stone-500">{c.when}</p>}
                        </>
                      )}
                    </div>
                  );
                })}
            </button>
          ) : (
            <div className="mx-auto grid h-28 w-28 shrink-0 place-items-center rounded-full bg-white/80 ring-1 ring-white sm:mx-0">
              <Inbox className="h-10 w-10 text-violet-300" />
            </div>
          )}
        </div>
      </section>

      {/* portal: animated/blurred ancestors would otherwise trap a position:fixed layer */}
      {mounted &&
        createPortal(
          <div
          className={cx("fixed inset-0 z-[55] overflow-y-auto overscroll-contain bg-gradient-to-br from-[#f6f1ff] via-[#fdf2f7] to-[#fff7ec] transition-[opacity,visibility]", open ? "visible opacity-100" : "pointer-events-none invisible opacity-0")}
          aria-hidden={!open}
          role={open ? "dialog" : undefined}
          aria-label="Új tételek átnézése"
        >
          <div aria-hidden className="pointer-events-none absolute -left-24 -top-32 h-[420px] w-[420px] rounded-full bg-[#dccfff] opacity-70 blur-3xl" />
          <div aria-hidden className="pointer-events-none absolute -right-20 top-10 h-[380px] w-[380px] rounded-full bg-[#ffd0e3] opacity-70 blur-3xl" />
          <div className="relative mx-auto flex min-h-full max-w-xl flex-col px-4 pb-10 pt-[max(1rem,env(safe-area-inset-top))] text-stone-800">
            <div className="mb-4 flex items-center justify-between">
              <p className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.22em] text-stone-400">
                <Sparkles className="h-3.5 w-3.5 text-amber-400" /> Döntésre vár
              </p>
              <button type="button" onClick={close} className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-sm font-medium text-stone-600 shadow-sm ring-1 ring-stone-100 hover:bg-stone-50">
                <X className="h-4 w-4" /> Bezárás
              </button>
            </div>
            <SwipeDeck cards={cards} kids={kids} calendarEnabled={calendarEnabled} />
          </div>
        </div>,
          document.body,
        )}
    </>
  );
}
