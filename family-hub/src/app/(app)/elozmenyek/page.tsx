import Link from "next/link";
import { and, eq, gte, isNotNull, or } from "drizzle-orm";
import { pageContext } from "@/lib/page-context";
import { listActivity } from "@/lib/activity";
import { getItems } from "@/lib/items/repo";
import { getDb, schema } from "@/lib/db";
import { HISTORY_FILTERS, actionMeta } from "@/lib/action-meta";
import { daysAgo, formatHuf, huDate, huRelative, huWeekday, todayISO, toLocal } from "@/lib/time";
import { KID_STYLES, cx } from "@/lib/ui";
import { UndoButton } from "@/components/history/UndoButton";
import { Icon, RichLine } from "@/components/icons/pastel";

export const metadata = { title: "Előzmények" };

type Entry = {
  key: string;
  at: Date;
  action: string;
  title: string;
  lines: string[];
  undoId: string | null;
  undone: boolean;
  kidIds: string[];
};

export default async function HistoryPage({ searchParams }: { searchParams: Promise<{ f?: string; d?: string }> }) {
  const sp = await searchParams;
  const { kids } = await pageContext();
  const days = Math.min(90, Math.max(7, Number(sp.d) || 30));
  const since = daysAgo(days);
  const weekAgo = daysAgo(7);
  const db = await getDb();

  const [acts, auto] = await Promise.all([
    listActivity({ since, limit: 500 }),
    // items the morning mail processing created – shown so you see what arrived, not only what you did
    db
      .select()
      .from(schema.items)
      .where(and(gte(schema.items.createdAt, since), or(eq(schema.items.createdBy, "claude"), and(eq(schema.items.source, "email"), isNotNull(schema.items.sourceQuote)))))
      .limit(300),
  ]);

  const touched = Array.from(new Set(acts.flatMap((a) => a.itemIds)));
  const items = await getItems(touched);
  const byId = new Map(items.map((i) => [i.id, i]));

  const entries: Entry[] = [
    ...acts.map((a) => ({
      key: a.id,
      at: a.at,
      action: a.action,
      title: a.title,
      lines: (a.lines as string[]) ?? [],
      undoId: a.undoable && !a.undoneAt ? a.id : null,
      undone: Boolean(a.undoneAt),
      kidIds: Array.from(new Set(a.itemIds.flatMap((id) => byId.get(id)?.kidIds ?? []))),
    })),
    // items from the mail processing: one compact entry per day instead of one row per item
    ...Array.from(
      auto.reduce((m, i) => {
        const d = toLocal(i.createdAt).date;
        m.set(d, [...(m.get(d) ?? []), i]);
        return m;
      }, new Map<string, typeof auto>()),
    ).map(([d, list]) => ({
      key: `auto-${d}`,
      at: list.reduce((a, i) => (i.createdAt > a ? i.createdAt : a), list[0].createdAt),
      action: "auto",
      title:
        list.length === 1
          ? `${list[0].source === "facebook" ? "Facebookról" : "Levélből"}: ${list[0].title}`
          : `${list.length} új tétel ${list.every((i) => i.source === "facebook") ? "a Facebook-csoportokból" : list.some((i) => i.source === "facebook") ? "a levelekből és a Facebook-csoportokból" : "a levelekből"}`,
      lines: list.map((i) => `＋ ${i.title}${i.sourceContact ? ` — ${i.sourceContact}` : ""}`),
      undoId: null,
      undone: false,
      kidIds: Array.from(new Set(list.flatMap((i) => i.kidIds))),
    })),
  ].sort((a, b) => +b.at - +a.at);

  const filter = HISTORY_FILTERS.find((f) => f.key === (sp.f ?? "")) ?? HISTORY_FILTERS[0];
  const shown = filter.actions.length ? entries.filter((e) => filter.actions.includes(e.action)) : entries;

  // last 7 days at a glance
  const week = acts.filter((a) => a.at >= weekAgo && !a.undoneAt);
  const paidSum = week
    .filter((a) => a.action === "paid")
    .flatMap((a) => a.itemIds)
    .reduce((s, id) => s + (byId.get(id)?.currency === "HUF" || !byId.get(id)?.currency ? (byId.get(id)?.amount ?? 0) : 0), 0);
  const tiles = [
    { label: "Kész", value: String(week.filter((a) => a.action === "done").length), meta: actionMeta("done") },
    { label: "Fizetve", value: formatHuf(paidSum), meta: actionMeta("paid") },
    { label: "Naptárba", value: String(week.filter((a) => a.action === "calendar").length), meta: actionMeta("calendar") },
    { label: "Új tétel", value: String(week.filter((a) => a.action === "create").length + auto.filter((i) => i.createdAt >= weekAgo).length), meta: actionMeta("create") },
  ];

  const groups = new Map<string, Entry[]>();
  for (const e of shown) {
    const d = toLocal(e.at).date;
    groups.set(d, [...(groups.get(d) ?? []), e]);
  }
  const today = todayISO();

  return (
    <div className="rise">
      <header className="mb-6">
        <p className="text-[11px] font-semibold uppercase tracking-[0.25em] text-muted">Utolsó {days} nap</p>
        <h1 className="mt-1 font-display text-4xl font-semibold tracking-tight">Előzmények</h1>
      </header>

      <section className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tiles.map((t, i) => (
          <div key={t.label} className="stagger rounded-3xl bg-white p-4 shadow-[0_10px_30px_-18px_rgba(40,30,80,0.35)] ring-1 ring-stone-100" style={{ animationDelay: `${i * 60}ms` }}>
            <span className={cx("grid h-11 w-11 place-items-center rounded-2xl", t.meta.tile)}>
              <Icon name={t.meta.icon} className="h-7 w-7" />
            </span>
            <p className="mt-3 font-display text-3xl font-semibold tabular-nums text-stone-800">{t.value}</p>
            <p className="text-xs text-stone-500">{t.label} · 7 nap</p>
          </div>
        ))}
      </section>

      <nav className="soft-scroll -mx-1 mb-6 flex gap-2 overflow-x-auto px-1 pb-1">
        {HISTORY_FILTERS.map((f) => (
          <Link
            key={f.key}
            href={f.key ? `/elozmenyek?f=${f.key}` : "/elozmenyek"}
            className={cx(
              "shrink-0 rounded-full px-3.5 py-1.5 text-sm font-medium ring-1 transition",
              filter.key === f.key ? "bg-stone-900 text-white ring-stone-900" : "bg-white text-stone-600 ring-stone-200 hover:bg-stone-50",
            )}
          >
            {f.label}
          </Link>
        ))}
      </nav>

      {shown.length === 0 ? (
        <div className="rounded-3xl bg-white p-10 text-center ring-1 ring-stone-100">
          <Icon name="leaf" className="mx-auto h-12 w-12" />
          <p className="mt-2 font-display text-xl">Még nincs itt semmi</p>
          <p className="mt-1 text-sm text-stone-500">Amit kipipálsz, áthelyezel vagy naptárba teszel, itt fog megjelenni – visszavonható.</p>
        </div>
      ) : (
        <div className="space-y-8">
          {Array.from(groups.entries()).map(([date, list]) => (
            <section key={date}>
              <h2 className="mb-3 flex items-baseline gap-2">
                <span className="font-display text-xl font-semibold first-letter:uppercase">{date === today ? "Ma" : huRelative(date, today)}</span>
                <span className="text-sm text-stone-400">
                  {huWeekday(date)}, {huDate(date)}
                </span>
              </h2>
              <ol className="relative space-y-2 pl-8">
                <span aria-hidden className="absolute bottom-3 left-[15px] top-3 w-0.5 rounded-full bg-gradient-to-b from-stone-200 to-transparent" />
                {list.map((e) => {
                  const m = actionMeta(e.action);
                  const eKids = e.kidIds.map((id) => kids.find((k) => k.id === id)).filter(Boolean) as typeof kids;
                  return (
                    <li key={e.key} className="relative">
                      <span className="absolute -left-8 top-2.5 grid h-8 w-8 place-items-center rounded-full bg-white shadow-sm ring-4 ring-[var(--background,#faf8f3)]">
                        <Icon name={m.icon} className="h-6 w-6" />
                      </span>
                      <div className={cx("flex items-start gap-3 rounded-3xl bg-white px-4 py-3 shadow-[0_8px_24px_-18px_rgba(40,30,80,0.4)] ring-1 ring-stone-100", e.undone && "opacity-55")}>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className={cx("rounded-full px-2 py-0.5 text-[11px] font-semibold", m.tile, m.text)}>{m.label}</span>
                            {eKids.map((k) => (
                              <span key={k.id} className="inline-flex items-center gap-1 text-[11px] text-stone-500">
                                <span className={cx("h-1.5 w-1.5 rounded-full", KID_STYLES[k.color].dot)} />
                                {k.name}
                              </span>
                            ))}
                            <span className="ml-auto font-mono text-[11px] text-stone-400">{toLocal(e.at).time}</span>
                          </div>
                          <p className={cx("mt-1 font-medium text-stone-800", e.undone && "line-through")}>{e.title}</p>
                          {e.lines.length > 0 && (
                            <details className="group mt-0.5">
                              <summary className="cursor-pointer list-none text-xs text-stone-400 hover:text-stone-600 [&::-webkit-details-marker]:hidden">
                                <span className="group-open:hidden">részletek ›</span>
                                <span className="hidden group-open:inline">bezár ‹</span>
                              </summary>
                              <ul className="mt-1 space-y-0.5 text-xs leading-snug text-stone-500">
                                {e.lines.map((l, i) => (
                                  <li key={i} className="whitespace-pre-wrap">
                                    <RichLine text={l} />
                                  </li>
                                ))}
                              </ul>
                            </details>
                          )}
                          {e.undone && <p className="mt-1 text-[11px] font-semibold uppercase tracking-wide text-stone-400">visszavonva</p>}
                        </div>
                        {e.undoId && <UndoButton id={e.undoId} />}
                      </div>
                    </li>
                  );
                })}
              </ol>
            </section>
          ))}
        </div>
      )}

      <p className="mt-8 text-center text-xs text-stone-400">
        {days < 90 ? (
          <Link href={`/elozmenyek?d=90${sp.f ? `&f=${sp.f}` : ""}`} className="underline underline-offset-2">
            Régebbiek (90 nap)
          </Link>
        ) : (
          "Az utolsó 90 nap látható."
        )}
      </p>
    </div>
  );
}
