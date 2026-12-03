"use client";

import { useState, useTransition } from "react";
import { Check, Loader2, RotateCcw } from "lucide-react";
import { toggleWorkoutDone } from "@/lib/actions";
import { useFeedback } from "@/components/feedback/Feedback";
import { cx } from "@/lib/ui";

/** Big, thumb-friendly tick for a training session (optimistic). */
export function WorkoutDoneButton({ id, done, compact = false, className }: { id: string; done: boolean; compact?: boolean; className?: string }) {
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
      const o = await toggleWorkoutDone(id, next);
      fb.show(o, { undo: () => void toggleWorkoutDone(id, !next).then((r) => fb.show(r)) });
      if (!o.ok) setOn(!next);
    });
  };
  return (
    <button
      type="button"
      onClick={click}
      aria-pressed={on}
      aria-label={on ? "Kész – visszanyitás" : "Kipipálom"}
      className={cx(
        "inline-flex touch-manipulation items-center justify-center gap-1.5 rounded-full font-semibold transition active:scale-95",
        compact ? "h-9 min-w-9 px-2.5 text-xs sm:px-3" : "h-11 px-4 text-sm",
        className,
        on ? "bg-emerald-500 text-white shadow-[0_8px_20px_-8px_rgba(16,185,129,0.8)]" : "bg-white/80 text-stone-700 ring-1 ring-white hover:bg-white",
      )}
    >
      {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : on ? <Check className="h-4 w-4" /> : <Check className="h-4 w-4 text-emerald-500" />}
      <span className={compact ? "hidden sm:inline" : undefined}>{on ? "Kész" : "Kipipálom"}</span>
      {on && !compact && <RotateCcw className="h-3.5 w-3.5 opacity-70" aria-hidden />}
    </button>
  );
}
