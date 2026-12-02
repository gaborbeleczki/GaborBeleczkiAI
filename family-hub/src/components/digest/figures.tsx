import { cx } from "@/lib/ui";

/** One whole split into parts (tall segmented bar): share printed inside where it fits, legend below. */
export function SegmentedBar({ parts, label }: { parts: { label: string; value: number; color: string; dark?: boolean }[]; label: string }) {
  const total = parts.reduce((s, p) => s + p.value, 0) || 1;
  const shown = parts.filter((p) => p.value > 0);
  return (
    <div>
      <div className="flex h-7 w-full gap-[2px]" role="img" aria-label={`${label}: ${shown.map((p) => `${p.label} ${p.value}`).join(", ")}`}>
        {shown.map((p) => {
          const pct = (p.value / total) * 100;
          return (
            <div key={p.label} className="flex items-center overflow-hidden rounded-[4px] px-1.5" style={{ width: `${pct}%`, background: p.color }} title={`${p.label}: ${p.value} (${Math.round(pct)}%)`}>
              {pct >= 12 && <span className={cx("text-[11px] font-semibold tabular-nums", p.dark ? "text-white" : "text-stone-900")}>{Math.round(pct)}%</span>}
            </div>
          );
        })}
      </div>
      <ul className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-stone-600">
        {parts.map((p) => (
          <li key={p.label} className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: p.color }} />
            {p.label} <span className="tabular-nums text-stone-400">{p.value}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Amounts as bars on one shared scale (magnitude → length). */
export function AmountBars({ rows }: { rows: { key: string; label: string; sub: string; value: number; display: string; href?: string }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="space-y-2.5">
      {rows.map((r) => (
        <li key={r.key}>
          <div className="flex items-baseline justify-between gap-2 text-sm">
            <span className="min-w-0 truncate font-medium text-stone-800">{r.label}</span>
            <span className="shrink-0 font-semibold tabular-nums text-stone-800">{r.display}</span>
          </div>
          <div className="mt-1 flex items-center gap-2">
            <div className="h-2 flex-1 overflow-hidden rounded-full bg-white/70 ring-1 ring-white">
              <div className="h-full rounded-full bg-[#00b894]" style={{ width: `${Math.max(3, (r.value / max) * 100)}%` }} />
            </div>
            <span className="w-24 shrink-0 text-right text-[11px] text-stone-500">{r.sub}</span>
          </div>
        </li>
      ))}
    </ul>
  );
}
