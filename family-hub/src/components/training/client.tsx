"use client";

import { useState, useTransition } from "react";
import { Check, Loader2, RotateCcw } from "lucide-react";
import { toggleWorkoutDone } from "@/lib/actions";
import { useFeedback } from "@/components/feedback/Feedback";
import { cx } from "@/lib/ui";

/** Big, thumb-friendly tick for a training session (optimistic). */
export function WorkoutDoneButton({ date, done, compact = false }: { date: string; done: boolean; compact?: boolean }) {
  const [on, setOn] = useState(done);
  const [seen, setSeen] = useState(done);
  if (seen !== done) {
    setSeen(done);
    setOn(done);
  }
  const [pending, start] = useTransition();
  const fb = useFeedback();
  const click = () => {
    const next = !on;
    setOn(next);
    start(async () => {
      const o = await toggleWorkoutDone(date, next);
      fb.show(o, { undo: () => void toggleWorkoutDone(date, !next).then((r) => fb.show(r)) });
      if (!o.ok) setOn(!next);
    });
  };
  return (
    <button
      type="button"
      onClick={click}
      aria-pressed={on}
      className={cx(
        "inline-flex touch-manipulation items-center justify-center gap-1.5 rounded-full font-semibold transition active:scale-95",
        compact ? "h-9 px-3 text-xs" : "h-11 px-4 text-sm",
        on ? "bg-emerald-500 text-white shadow-[0_8px_20px_-8px_rgba(16,185,129,0.8)]" : "bg-white/80 text-stone-700 ring-1 ring-white hover:bg-white",
      )}
    >
      {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : on ? <Check className="h-4 w-4" /> : <Check className="h-4 w-4 text-emerald-500" />}
      {on ? "Kész" : "Kipipálom"}
      {on && !compact && <RotateCcw className="h-3.5 w-3.5 opacity-70" aria-hidden />}
    </button>
  );
}
