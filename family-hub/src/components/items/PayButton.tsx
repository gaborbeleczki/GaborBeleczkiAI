import { CreditCard, ExternalLink } from "lucide-react";
import type { PayLink } from "@/lib/items/pay-links";
import { cx, safeHref } from "@/lib/ui";

/** Opens the payment page found in the item's email, in a new tab. */
export function PayButton({ link, size = "md", className }: { link: PayLink; size?: "sm" | "md"; className?: string }) {
  return (
    <a
      href={safeHref(link.href)}
      target="_blank"
      rel="noopener noreferrer"
      title={`${link.label} – ${link.host}`}
      className={cx(
        "inline-flex max-w-full items-center gap-1.5 rounded-full bg-emerald-600 font-semibold text-white shadow-sm transition hover:bg-emerald-700 active:scale-[.98]",
        size === "sm" ? "px-3 py-1.5 text-xs" : "px-4 py-2 text-sm",
        className,
      )}
    >
      <CreditCard className={size === "sm" ? "h-3.5 w-3.5 shrink-0" : "h-4 w-4 shrink-0"} />
      <span className="truncate">{link.label === "Fizetés online" ? "Fizetés online" : link.label}</span>
      <span className="hidden truncate font-normal text-white/75 sm:inline">· {link.host}</span>
      <ExternalLink className="h-3.5 w-3.5 shrink-0 opacity-80" />
    </a>
  );
}
