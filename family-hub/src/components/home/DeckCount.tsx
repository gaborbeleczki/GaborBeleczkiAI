"use client";

import { createContext, useContext, useState, type ReactNode } from "react";

/** Shares the deck's live "cards left" number with the hero headline, so both always agree. */
const Ctx = createContext<{ remaining: number; setRemaining: (n: number) => void } | null>(null);

export function DeckCountProvider({ initial, children }: { initial: number; children: ReactNode }) {
  const [remaining, setRemaining] = useState(initial);
  return <Ctx.Provider value={{ remaining, setRemaining }}>{children}</Ctx.Provider>;
}

export function useDeckCount() {
  return useContext(Ctx);
}

