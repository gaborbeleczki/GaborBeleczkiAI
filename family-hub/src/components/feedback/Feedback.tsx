"use client";

import Link from "next/link";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { AlertTriangle, CheckCircle2, Info, Undo2, X, XCircle } from "lucide-react";
import type { Outcome } from "@/lib/outcome";
import { undoActivity } from "@/lib/actions";
import { cx } from "@/lib/ui";
import { RichLine } from "@/components/icons/pastel";

type Notice = Outcome & { id: number; undo?: () => void };
type Api = { show: (o: Outcome, opts?: { undo?: () => void }) => void };

const Ctx = createContext<Api | null>(null);
const TTL = 9000;

/** Every action in the app reports what it did through here, so the user always sees the result. */
export function FeedbackProvider({ children }: { children: ReactNode }) {
  const [notices, setNotices] = useState<Notice[]>([]);
  const seq = useRef(0);
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>());

  const dismiss = useCallback((id: number) => {
    setNotices((n) => n.filter((x) => x.id !== id));
    const t = timers.current.get(id);
    if (t) clearTimeout(t);
    timers.current.delete(id);
  }, []);

  const arm = useCallback((id: number, ms = TTL) => timers.current.set(id, setTimeout(() => dismiss(id), ms)), [dismiss]);

  const showRef = useRef<Api["show"]>(() => {});
  const show = useCallback<Api["show"]>(
    (o, opts) => {
      const id = ++seq.current;
      // every logged action can be undone from here, even when the caller did not pass its own undo
      const undo =
        opts?.undo ??
        (o.activityId
          ? () => {
              void undoActivity(o.activityId!).then((r) => showRef.current(r));
            }
          : undefined);
      setNotices((n) => [...n.slice(-2), { ...o, id, undo }]);
      // errors and warnings stay until closed – they need attention
      if (o.tone === "ok" || o.tone === "info") arm(id, undo ? TTL + 3000 : TTL);
    },
    [arm],
  );
  useEffect(() => {
    showRef.current = show;
  }, [show]);

  useEffect(() => {
    const t = timers.current;
    return () => t.forEach((x) => clearTimeout(x));
  }, []);

  return (
    <Ctx.Provider value={{ show }}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-24 z-[60] flex flex-col items-center gap-2 px-3 lg:bottom-6 lg:left-auto lg:right-6 lg:items-end">
        {notices.map((n) => (
          <FeedbackCard
            key={n.id}
            n={n}
            onClose={() => dismiss(n.id)}
            onHold={() => {
              const t = timers.current.get(n.id);
              if (t) clearTimeout(t);
            }}
            onRelease={() => {
              if (n.tone === "ok" || n.tone === "info") arm(n.id, 4000);
            }}
          />
        ))}
      </div>
    </Ctx.Provider>
  );
}

export function useFeedback(): Api {
  // Outside the provider (e.g. login page) fall back to a no-op so components never crash.
  return useContext(Ctx) ?? { show: () => {} };
}

const TONE = {
  ok: { icon: CheckCircle2, card: "bg-emerald-50/70 ring-white/80", iconCls: "text-emerald-500 bg-emerald-100" },
  info: { icon: Info, card: "bg-sky-50/70 ring-white/80", iconCls: "text-sky-500 bg-sky-100" },
  warn: { icon: AlertTriangle, card: "bg-amber-50/75 ring-white/80", iconCls: "text-amber-600 bg-amber-100" },
  error: { icon: XCircle, card: "bg-rose-50/75 ring-white/80", iconCls: "text-rose-500 bg-rose-100" },
} as const;

function FeedbackCard({ n, onClose, onHold, onRelease }: { n: Notice; onClose: () => void; onHold: () => void; onRelease: () => void }) {
  const t = TONE[n.tone];
  const Icon = t.icon;
  const [open, setOpen] = useState(n.lines.length <= 3);
  const lines = open ? n.lines : n.lines.slice(0, 2);
  return (
    <div
      role={n.tone === "error" ? "alert" : "status"}
      onMouseEnter={onHold}
      onMouseLeave={onRelease}
      onTouchStart={onHold}
      className={cx("pop-in pointer-events-auto w-full max-w-md rounded-3xl p-3.5 text-stone-800 shadow-[0_20px_50px_-15px_rgba(30,30,60,0.35)] ring-1 backdrop-blur-2xl backdrop-saturate-[1.8]", t.card)}
    >
      <div className="flex items-start gap-3">
        <span className={cx("grid h-8 w-8 shrink-0 place-items-center rounded-full", t.iconCls)}>
          <Icon className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold leading-snug">{n.title}</p>
          {lines.length > 0 && (
            <ul className="mt-1 space-y-0.5 text-[13px] leading-snug text-stone-600">
              {lines.map((l, i) => (
                <li key={i} className="whitespace-pre-wrap break-words">
                  <RichLine text={l} />
                </li>
              ))}
            </ul>
          )}
          {!open && (
            <button type="button" onClick={() => setOpen(true)} className="mt-1 text-xs font-medium text-stone-500 underline-offset-2 hover:underline">
              + még {n.lines.length - 2} sor
            </button>
          )}
          {(n.undo || n.href) && (
            <div className="mt-2 flex flex-wrap gap-2">
              {n.undo && (
                <button
                  type="button"
                  onClick={() => {
                    n.undo?.();
                    onClose();
                  }}
                  className="inline-flex items-center gap-1 rounded-full bg-stone-900 px-3 py-1 text-xs font-semibold text-white hover:bg-stone-700"
                >
                  <Undo2 className="h-3.5 w-3.5" /> Vissza
                </button>
              )}
              {n.href &&
                (/^https?:\/\//.test(n.href) ? (
                  <a href={n.href.startsWith("https://") ? n.href : undefined} target="_blank" rel="noopener noreferrer" onClick={onClose} className="inline-flex items-center rounded-full bg-white/70 px-3 py-1 text-xs font-semibold text-stone-700 ring-1 ring-white hover:bg-white">
                    Megnyitás
                  </a>
                ) : (
                  <Link href={n.href} onClick={onClose} className="inline-flex items-center rounded-full bg-white/70 px-3 py-1 text-xs font-semibold text-stone-700 ring-1 ring-white hover:bg-white">
                    Megnézem
                  </Link>
                ))}
            </div>
          )}
        </div>
        <button type="button" onClick={onClose} className="rounded-full p-1 text-stone-400 hover:bg-white hover:text-stone-700" aria-label="Bezárás">
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
