"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { cx } from "@/lib/ui";

/**
 * A row (or chip) that opens its details: a bottom sheet on a phone, a dialog on a wide screen.
 * The trigger and the details are rendered on the server and handed in; this only opens and closes.
 */
export function DetailSheet({
  label,
  eyebrow,
  trigger,
  className,
  defaultOpen = false,
  children,
}: {
  /** accessible name of the sheet, e.g. the entry's title */
  label: string;
  /** small caps line above the content */
  eyebrow?: ReactNode;
  trigger: ReactNode;
  className?: string;
  /** open on arrival, e.g. when a link pointed at this entry (?open=<id>) */
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (defaultOpen) button.current?.scrollIntoView({ block: "center" });
  }, [defaultOpen]);
  const close = useCallback(() => {
    setOpen(false);
    button.current?.focus({ preventScroll: true });
    // once seen, going back or reloading should not open it again
    const url = new URL(window.location.href);
    if (url.searchParams.has("open")) {
      url.searchParams.delete("open");
      window.history.replaceState(window.history.state, "", url);
    }
  }, []);
  return (
    <>
      <button
        ref={button}
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-expanded={open}
        className={cx("block touch-manipulation text-left", className)}
      >
        {trigger}
      </button>
      {open &&
        createPortal(
          <Sheet
            label={label}
            eyebrow={eyebrow}
            onClose={close}
          >
            {children}
          </Sheet>,
          document.body,
        )}
    </>
  );
}

function Sheet({ label, eyebrow, onClose, children }: { label: string; eyebrow?: ReactNode; onClose: () => void; children: ReactNode }) {
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    const html = document.documentElement;
    const prev = html.style.overflow;
    html.style.overflow = "hidden";
    panel.current?.focus();
    return () => {
      window.removeEventListener("keydown", key);
      html.style.overflow = prev;
    };
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center overscroll-contain bg-stone-900/25 backdrop-blur-sm sm:items-center sm:p-4" onClick={onClose} role="presentation">
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className="glass-bar pop-in max-h-[88dvh] w-full max-w-lg overflow-y-auto overscroll-contain rounded-t-[28px] border p-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-stone-800 shadow-2xl outline-none sm:rounded-[28px] sm:p-5"
      >
        <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-stone-300/80 sm:hidden" aria-hidden />
        <div className="flex items-center justify-between gap-2">
          <p className="min-w-0 truncate text-xs font-bold uppercase tracking-[0.16em] text-stone-500">{eyebrow}</p>
          <button type="button" onClick={onClose} className="-mr-1 grid h-10 w-10 shrink-0 place-items-center rounded-full text-stone-500 hover:bg-white" aria-label="Bezárás">
            <X className="h-5 w-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
