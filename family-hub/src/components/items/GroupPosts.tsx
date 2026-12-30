import { MessagesSquare } from "lucide-react";
import type { GroupPost } from "@/lib/db/schema";
import type { Kid } from "@/lib/family/types";
import { facebookUrl } from "@/lib/source-link";
import { huDate, huRelative, todayISO } from "@/lib/time";
import { KidChips, Pill } from "@/components/ui/primitives";

/** Posts from the class Facebook groups: who wrote it, what it says, a quote and the link to the original. */
export function GroupPosts({ posts, kids, showKids = false }: { posts: GroupPost[]; kids: Kid[]; showKids?: boolean }) {
  const today = todayISO();
  return (
    <ul className="space-y-4">
      {posts.map((p) => {
        const href = facebookUrl(p.url);
        const day = todayISO(p.occurredAt);
        return (
          <li key={p.eventId}>
            <div className="flex items-baseline justify-between gap-2">
              <p className="min-w-0 text-sm font-semibold text-ink">{p.author ?? "Ismeretlen hozzászóló"}</p>
              <span className="shrink-0 text-xs text-muted">{day >= today ? huRelative(day, today) : huDate(day)}</span>
            </div>
            {p.summary && <p className="mt-0.5 text-sm leading-snug text-ink-2">{p.summary}</p>}
            {p.quote && <p className="mt-1 line-clamp-4 whitespace-pre-line border-l-2 border-accent/50 pl-2.5 text-[13px] italic leading-snug text-muted">„{p.quote}”</p>}
            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
              {showKids && <KidChips kids={kids} ids={p.kidIds} />}
              {p.kind === "decision" && <Pill tone="amber">döntés kell</Pill>}
              {href && (
                <a href={href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-muted hover:text-ink">
                  <MessagesSquare className="h-3.5 w-3.5" /> Poszt megnyitása
                </a>
              )}
              {p.itemIds.length > 0 && <span className="text-emerald-700 dark:text-emerald-300">{p.itemIds.length} teendő belőle</span>}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
