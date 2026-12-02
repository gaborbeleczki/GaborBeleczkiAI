"use client";

import Link from "next/link";
import { useState } from "react";

const W = 680;

/**
 * Weekly volume: the plan as a light track, what was actually run as the blue bar inside it
 * (one baseline, one scale). The current week is marked; tap a week to open it.
 */
export function VolumeChart({ planned, actual, current, phases }: { planned: number[]; actual: number[]; current: number; phases: { from: number; to: number; name: string }[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const H = 170;
  const top = 18;
  const base = H - 34;
  const max = Math.max(...planned, ...actual, 10);
  const scale = (v: number) => (v / max) * (base - top);
  const n = planned.length;
  const step = (W - 16) / n;
  const bw = Math.min(14, step - 3);
  const hv = hover !== null ? { wk: hover + 1, p: planned[hover], a: actual[hover] } : null;
  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={`Heti terjedelem: terv és teljesítés, ${n} hét`} onPointerLeave={() => setHover(null)}>
        {/* phase bands */}
        {phases.map((ph, i) => (
          <g key={ph.name}>
            <rect x={8 + (ph.from - 1) * step} y={H - 16} width={(ph.to - ph.from + 1) * step - 2} height={4} rx={2} fill={["#c7d2fe", "#a5b4fc", "#818cf8", "#fbcfe8"][i % 4]} />
            <text x={8 + (ph.from - 1) * step} y={H - 2} fontSize="10" fill="#78716c">
              {ph.name}
            </text>
          </g>
        ))}
        <line x1={8} x2={W - 8} y1={base} y2={base} stroke="#e7e5e4" strokeWidth="1" />
        {planned.map((p, i) => {
          const x = 8 + i * step + (step - bw) / 2;
          const a = actual[i] ?? 0;
          const isCur = i + 1 === current;
          return (
            <Link key={i} href={`/edzes?het=${i + 1}`} aria-label={`${i + 1}. hét: terv ${p} km, futva ${a} km`}>
              <g onPointerEnter={() => setHover(i)} onFocus={() => setHover(i)}>
                <rect x={8 + i * step} y={top} width={step} height={base - top} fill="transparent" />
                <path d={bar(x, base, bw, scale(p))} fill={isCur ? "#c7d7f5" : "#e7e5e4"} />
                {a > 0 && <path d={bar(x + 2, base, bw - 4, Math.min(scale(a), base - top))} fill="#257de0" />}
                {isCur && <circle cx={x + bw / 2} cy={base - scale(Math.max(p, a)) - 7} r={3.5} fill="#c2553d" />}
              </g>
            </Link>
          );
        })}
        {/* label the peak planned week only */}
        {(() => {
          const i = planned.indexOf(Math.max(...planned));
          return (
            <text x={8 + i * step + step / 2} y={base - scale(planned[i]) - 4} textAnchor="middle" fontSize="11" fontWeight="600" fill="#44403c">
              {Math.round(planned[i])} km
            </text>
          );
        })()}
      </svg>
      {hv && (
        <div className="pointer-events-none absolute top-0 -translate-x-1/2 rounded-lg bg-stone-900 px-2 py-1 text-[11px] font-medium text-white shadow" style={{ left: `${((8 + (hover! + 0.5) * step) / W) * 100}%` }}>
          {hv.wk}. hét · terv {Math.round(hv.p)} km · futva {Math.round(hv.a)} km
        </div>
      )}
      <ul className="mt-1 flex flex-wrap gap-3 text-[11px] text-stone-600">
        <li className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-[3px] bg-stone-200" /> Terv
        </li>
        <li className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-[3px] bg-[#257de0]" /> Lefutva (Strava)
        </li>
        <li className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[#c2553d]" /> Ez a hét
        </li>
      </ul>
    </div>
  );
}

function bar(x: number, base: number, w: number, h: number): string {
  if (h <= 0) return "";
  const r = Math.min(4, h, w / 2);
  return `M${x} ${base} V${base - h + r} Q${x} ${base - h} ${x + r} ${base - h} H${x + w - r} Q${x + w} ${base - h} ${x + w} ${base - h + r} V${base} Z`;
}

/** Sunday long runs over the plan: planned distance as a line, actual long runs as dots. */
export function LongRunChart({ points }: { points: { week: number; planned: number; actual: number | null; date: string }[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const H = 150;
  const top = 16;
  const base = H - 22;
  const max = Math.max(...points.map((p) => Math.max(p.planned, p.actual ?? 0)), 10);
  const x = (i: number) => 14 + (i / Math.max(1, points.length - 1)) * (W - 28);
  const y = (v: number) => base - (v / max) * (base - top);
  const line = points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(p.planned).toFixed(1)}`).join(" ");
  const iMax = points.reduce((m, p, i) => (p.planned > points[m].planned ? i : m), 0);
  const hp = hover !== null ? points[hover] : null;
  return (
    <div className="relative">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="h-auto w-full touch-pan-y"
        role="img"
        aria-label="Hosszú futások: terv és teljesítés"
        onPointerMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          const rel = ((e.clientX - r.left) / r.width) * W;
          setHover(Math.max(0, Math.min(points.length - 1, Math.round(((rel - 14) / (W - 28)) * (points.length - 1)))));
        }}
        onPointerLeave={() => setHover(null)}
      >
        {[10, 20, 30, 40].filter((v) => v <= max).map((v) => (
          <g key={v}>
            <line x1={14} x2={W - 14} y1={y(v)} y2={y(v)} stroke="#f0eeec" strokeWidth="1" />
            <text x={14} y={y(v) - 3} textAnchor="start" fontSize="10" fill="#a8a29e">
              {v} km
            </text>
          </g>
        ))}
        <path d={`${line} L${x(points.length - 1)} ${base} L${x(0)} ${base} Z`} fill="#257de0" opacity="0.08" />
        <path d={line} fill="none" stroke="#257de0" strokeWidth="2" strokeLinejoin="round" />
        {points.map((p, i) =>
          p.actual != null ? <circle key={i} cx={x(i)} cy={y(p.actual)} r={4} fill="#f47230" stroke="white" strokeWidth="2" /> : null,
        )}
        <text x={Math.min(x(iMax), W - 6)} y={y(points[iMax].planned) - 8} textAnchor={x(iMax) > W - 40 ? "end" : "middle"} fontSize="11" fontWeight="600" fill="#44403c">
          {points[iMax].planned} km{iMax === points.length - 1 ? " · verseny" : ""}
        </text>
        {hp && hover !== null && <line x1={x(hover)} x2={x(hover)} y1={top} y2={base} stroke="#78716c" strokeWidth="1" />}
      </svg>
      {hp && hover !== null && (
        <div className="pointer-events-none absolute top-0 -translate-x-1/2 rounded-lg bg-stone-900 px-2 py-1 text-[11px] font-medium text-white shadow" style={{ left: `${(x(hover) / W) * 100}%` }}>
          {hp.week}. hét · terv {hp.planned} km{hp.actual != null ? ` · futva ${hp.actual} km` : ""}
        </div>
      )}
      <ul className="mt-1 flex flex-wrap gap-3 text-[11px] text-stone-600">
        <li className="inline-flex items-center gap-1.5">
          <span className="h-0.5 w-4 rounded bg-[#257de0]" /> Tervezett hosszú futás
        </li>
        <li className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[#f47230]" /> Lefutott hosszú futás
        </li>
      </ul>
    </div>
  );
}
