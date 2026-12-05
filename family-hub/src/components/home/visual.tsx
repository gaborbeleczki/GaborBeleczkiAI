"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { Check, Loader2, MoonStar } from "lucide-react";
import { snoozeToTomorrow, toggleDone } from "@/lib/actions";
import { useFeedback } from "@/components/feedback/Feedback";
import { cx } from "@/lib/ui";

function fmt(n: number, format: "int" | "huf") {
  return format === "huf" ? `${n.toLocaleString("hu-HU").replace(/\u00a0/g, " ")} Ft` : String(n);
}

/** Numbers that roll up when the page opens (written straight to the DOM – no re-renders). */
export function CountUp({ value, format = "int", className }: { value: number; format?: "int" | "huf"; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || !value || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t0 = performance.now();
    const dur = 900;
    let raf = 0;
    const tick = (t: number) => {
      const p = Math.min(1, (t - t0) / dur);
      el.textContent = fmt(Math.round(value * (1 - Math.pow(1 - p, 3))), format);
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      el.textContent = fmt(value, format);
    };
  }, [value, format]);
  return (
    <span ref={ref} className={cx("tabular-nums", className)}>
      {fmt(value, format)}
    </span>
  );
}

const BURST = ["#f9a8d4", "#a5b4fc", "#86efac", "#fcd34d", "#93c5fd", "#fdba74", "#c4b5fd", "#5eead4"];

/** Big round "done" button with a tiny confetti burst. */
export function QuickDone({ id, label, money }: { id: string; label: string; money?: boolean }) {
  const [pending, start] = useTransition();
  const [done, setDone] = useState(false);
  const [burst, setBurst] = useState(0);
  const fb = useFeedback();
  return (
    <button
      type="button"
      aria-label={`${money ? "Befizettem" : "Kész"}: ${label}`}
      title={money ? "Befizettem" : "Kész"}
      disabled={pending || done}
      onClick={() => {
        setDone(true);
        setBurst((b) => b + 1);
        start(async () => {
          const o = await toggleDone(id, true);
          fb.show(o);
          if (!o.ok) setDone(false);
        });
      }}
      className={cx(
        "relative grid h-10 w-10 shrink-0 place-items-center rounded-full transition-all duration-300",
        done ? "scale-110 bg-emerald-400 text-white shadow-[0_6px_18px_-4px_rgba(52,211,153,0.8)]" : "bg-white text-emerald-500 ring-2 ring-emerald-200 hover:scale-110 hover:bg-emerald-50",
      )}
    >
      {pending && !done ? <Loader2 className="h-5 w-5 animate-spin" /> : <Check className="h-5 w-5" strokeWidth={3} />}
      {burst > 0 && (
        <span key={burst} aria-hidden className="pointer-events-none absolute inset-0">
          {BURST.map((c, i) => {
            const a = (i / BURST.length) * Math.PI * 2;
            return (
              <span
                key={i}
                className="burst-dot absolute left-1/2 top-1/2 h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full"
                style={{ background: c, ["--dx" as string]: `${Math.cos(a) * 26}px`, ["--dy" as string]: `${Math.sin(a) * 26}px` }}
              />
            );
          })}
        </span>
      )}
    </button>
  );
}

/** Small "move to tomorrow" icon button. */
export function QuickTomorrow({ id, label }: { id: string; label: string }) {
  const [pending, start] = useTransition();
  const fb = useFeedback();
  return (
    <button
      type="button"
      aria-label={`Holnapra: ${label}`}
      title="Holnapra"
      disabled={pending}
      onClick={() => start(async () => fb.show(await snoozeToTomorrow(id)))}
      className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white text-indigo-400 ring-1 ring-indigo-100 transition hover:scale-110 hover:bg-indigo-50"
    >
      {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <MoonStar className="h-4 w-4" />}
    </button>
  );
}
