"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowRight, Inbox, Sparkles, X } from "lucide-react";
import type { Kid } from "@/lib/family/types";
import { KID_STYLES, cx } from "@/lib/ui";
import { DeckCountProvider, useDeckCount } from "./DeckCount";
import { SwipeDeck, type SwipeCard } from "./SwipeDeck";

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
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !document.querySelector("[role=dialog][aria-modal=true], dialog[open]")) close();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [open, close]);

  return (
    <>
      <section id="dontesre" className="relative mb-8 scroll-mt-24 overflow-hidden rounded-[28px] bg-gradient-to-br from-[#1a1424] via-[#231a2e] to-[#2b1a22] text-white shadow-xl ring-1 ring-white/5">
        <div aria-hidden className="pointer-events-none absolute -right-16 -top-24 h-64 w-64 rounded-full bg-rose-500/25 blur-[90px]" />
        <div aria-hidden className="pointer-events-none absolute -bottom-24 left-10 h-56 w-72 rounded-full bg-violet-500/25 blur-[90px]" />
        <div className="relative flex flex-col gap-6 p-5 sm:flex-row sm:items-center sm:p-7">
          <div className="min-w-0 flex-1">
            <p className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.22em] text-white/50">
              <Sparkles className="h-3.5 w-3.5 text-amber-300" /> Új tételek a levelekből
            </p>
            <h2 className="mt-2 font-display text-2xl font-semibold leading-tight sm:text-3xl">
              {remaining ? (
                <>
                  <span className="tabular-nums text-amber-200">{remaining}</span> új tétel vár döntésre
                </>
              ) : (
                "Minden új tételről döntöttél"
              )}
            </h2>
            <p className="mt-1.5 max-w-md text-sm text-white/60">
              {remaining
                ? "Egyenként átpörgetheted őket: kész, naptárba, áthelyezés, várakozik vagy elvetés – mindegyik után látod, mi történt."
                : "Ha új levél érkezik, a reggeli feldolgozás után itt jelennek meg a belőle kinyert teendők."}
            </p>
            {remaining > 0 && (
              <button
                type="button"
                onClick={openDeck}
                className="mt-4 inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-sm font-semibold text-stone-900 shadow-lg transition-transform hover:scale-[1.03] active:scale-95"
              >
                Átnézés indítása <ArrowRight className="h-4 w-4" />
              </button>
            )}
          </div>

          {preview.length > 0 ? (
            <button type="button" onClick={openDeck} className="relative mx-auto h-36 w-56 shrink-0 sm:mx-0" aria-label="Átnézés indítása">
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
                        "absolute inset-x-0 top-0 h-[104px] rounded-2xl p-3 text-left text-stone-900 shadow-xl ring-1 ring-black/5 transition-transform duration-300",
                        depth === 0 ? "bg-white" : depth === 1 ? "bg-stone-200" : "bg-stone-300",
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
            <div className="mx-auto grid h-28 w-28 shrink-0 place-items-center rounded-full bg-white/5 ring-1 ring-white/10 sm:mx-0">
              <Inbox className="h-10 w-10 text-white/40" />
            </div>
          )}
        </div>
      </section>

      <div
        className={cx("fixed inset-0 z-[55] overflow-y-auto bg-[#0b0a12]/97 backdrop-blur-md transition-opacity", open ? "opacity-100" : "pointer-events-none opacity-0")}
        aria-hidden={!open}
        role={open ? "dialog" : undefined}
        aria-label="Új tételek átnézése"
      >
        <div aria-hidden className="pointer-events-none fixed -left-24 -top-32 h-[420px] w-[420px] rounded-full bg-violet-600/30 blur-[110px]" />
        <div aria-hidden className="pointer-events-none fixed -right-20 top-10 h-[380px] w-[380px] rounded-full bg-rose-500/25 blur-[120px]" />
        <div className="relative mx-auto flex min-h-full max-w-xl flex-col px-4 pb-10 pt-[max(1rem,env(safe-area-inset-top))] text-white">
          <div className="mb-4 flex items-center justify-between">
            <p className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.22em] text-white/50">
              <Sparkles className="h-3.5 w-3.5 text-amber-300" /> Döntésre vár
            </p>
            <button type="button" onClick={close} className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-sm font-medium hover:bg-white/20">
              <X className="h-4 w-4" /> Bezárás
            </button>
          </div>
          {mounted && <SwipeDeck cards={cards} kids={kids} calendarEnabled={calendarEnabled} />}
        </div>
      </div>
    </>
  );
}
