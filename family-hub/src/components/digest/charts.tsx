"use client";

import { useState } from "react";

/** Fixed categorical order (validated palette): never re-coloured when a series is empty. */
export const LOAD_SERIES = [
  { key: "kids", label: "Gyerekek, iskola", color: "#257de0" },
  { key: "adult", label: "Felnőtt, otthon", color: "#f47230" },
  { key: "money", label: "Fizetnivaló", color: "#00b894" },
  { key: "training", label: "Edzés", color: "#f2a600" },
] as const;
export type LoadKey = (typeof LOAD_SERIES)[number]["key"];
export type LoadDay = { date: string; label: string; counts: Record<LoadKey, number>; today?: boolean };

/** The week's load: one stacked column per day (2px gaps between parts), totals on the caps, hover for detail. */
export function WeekLoadChart({ days }: { days: LoadDay[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 560;
  const H = 190;
  const top = 22;
  const base = H - 30;
  const totals = days.map((d) => LOAD_SERIES.reduce((s, x) => s + d.counts[x.key], 0));
  const max = Math.max(4, ...totals);
  const unit = (base - top) / max;
  const step = (W - 16) / days.length;
  const bw = Math.min(24, step * 0.5);
  const hd = hover !== null ? days[hover] : null;
  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={`A hét terhelése: ${days.map((d, i) => `${d.label} ${totals[i]}`).join(", ")}`} onPointerLeave={() => setHover(null)}>
        <line x1={8} x2={W - 8} y1={base} y2={base} stroke="#e7e5e4" strokeWidth="1" />
        {days.map((d, i) => {
          const x = 8 + i * step + (step - bw) / 2;
          let y = base;
          const parts = LOAD_SERIES.filter((s) => d.counts[s.key] > 0);
          return (
            <g key={d.date} onPointerEnter={() => setHover(i)}>
              <rect x={8 + i * step} y={top - 10} width={step} height={base - top + 34} fill={d.today ? "rgba(255,255,255,0.55)" : "transparent"} rx={10} />
              {parts.map((s, j) => {
                const h = d.counts[s.key] * unit;
                const yTop = y - h;
                const isTop = j === parts.length - 1;
                const r = isTop ? Math.min(4, h) : 0;
                const path = `M${x} ${y} V${yTop + r} ${r ? `Q${x} ${yTop} ${x + r} ${yTop} H${x + bw - r} Q${x + bw} ${yTop} ${x + bw} ${yTop + r}` : `H${x + bw}`} V${y} Z`;
                y = yTop - 2; // 2px surface gap between parts
                return <path key={s.key} d={path} fill={s.color} />;
              })}
              {totals[i] > 0 && (
                <text x={x + bw / 2} y={y - 4} textAnchor="middle" fontSize="12" fontWeight="600" fill="#44403c">
                  {totals[i]}
                </text>
              )}
              <text x={x + bw / 2} y={H - 10} textAnchor="middle" fontSize="11" fontWeight={d.today ? 700 : 500} fill={d.today ? "#c2553d" : "#78716c"}>
                {d.label}
              </text>
            </g>
          );
        })}
      </svg>
      {hd && hover !== null && (
        <div className="pointer-events-none absolute top-0 z-10 -translate-x-1/2 rounded-xl bg-stone-900 px-2.5 py-1.5 text-[11px] text-white shadow-lg" style={{ left: `${((8 + (hover + 0.5) * step) / W) * 100}%` }}>
          <p className="font-semibold">{hd.label}</p>
          {LOAD_SERIES.map((s) => (
            <p key={s.key} className="flex items-center gap-1.5 whitespace-nowrap">
              <span className="h-2 w-2 rounded-[2px]" style={{ background: s.color }} />
              {s.label}: {hd.counts[s.key]}
            </p>
          ))}
        </div>
      )}
      <ul className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-stone-600">
        {LOAD_SERIES.map((s) => (
          <li key={s.key} className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: s.color }} />
            {s.label}
          </li>
        ))}
      </ul>
    </div>
  );
}
