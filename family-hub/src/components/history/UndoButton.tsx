"use client";

import { useTransition } from "react";
import { Loader2, Undo2 } from "lucide-react";
import { undoActivity } from "@/lib/actions";
import { useFeedback } from "@/components/feedback/Feedback";

export function UndoButton({ id }: { id: string }) {
  const [pending, start] = useTransition();
  const fb = useFeedback();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => start(async () => fb.show(await undoActivity(id)))}
      className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-xs font-semibold text-stone-700 shadow-sm ring-1 ring-stone-200 transition hover:-translate-y-px hover:bg-stone-50 disabled:opacity-50"
      title="Visszavonás"
    >
      {pending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Undo2 className="h-3.5 w-3.5" />}
      Vissza
    </button>
  );
}
