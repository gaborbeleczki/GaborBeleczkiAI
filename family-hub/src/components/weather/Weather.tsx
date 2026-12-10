"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, ChevronLeft, ChevronRight, Droplets, Sunrise, Sunset, Umbrella, Wind, X } from "lucide-react";
import { Icon } from "@/components/icons/pastel";
import { describeWeather, weatherIconName } from "@/lib/weather/codes";
import { bestRunWindow } from "@/lib/weather/run-window";
import { rainOutlook, type RainOutlook } from "@/lib/weather/rain";
import type { Forecast, WeatherHour } from "@/lib/weather/types";
import { huDate, huRelative, huWeekday } from "@/lib/time";
import { cx } from "@/lib/ui";

const round = (n: number) => Math.round(n);
const deg = (n: number) => `${round(n) === 0 ? 0 : round(n)}°`;

function dayName(date: string, today: string, short = false) {
  const rel = huRelative(date, today);
  if (rel === "ma") return "Ma";
  if (rel === "holnap") return "Holnap";
  const w = huWeekday(date);
  const name = short ? w.slice(0, 3) : w;
  return name.charAt(0).toUpperCase() + name.slice(1);
}

/**
 * Current conditions, sitting on the sky scene. It's the way into the forecast: tapping it opens
 * the week (a day picker) with the chosen day's hour-by-hour detail.
 */
export function WeatherBadge({ forecast, today, nowHH }: { forecast: Forecast; today: string; nowHH: string }) {
  const [open, setOpen] = useState<number | null>(null);
  const n = forecast.now;
  const d = describeWeather(n.code);
  const day0 = forecast.days[0];
  const canOpen = forecast.days.length > 0;
  // late in the evening the rest of today hardly matters: say what tomorrow brings
  const evening = nowHH >= "21:00" && forecast.days.length > 1;
  const rainDay = evening ? forecast.days[1] : day0;
  const rain = rainDay ? rainOutlook(rainDay, evening || rainDay.date !== today ? undefined : nowHH) : null;
  return (
    <>
      <button
        type="button"
        disabled={!canOpen}
        onClick={() => setOpen(evening ? 1 : 0)}
        aria-haspopup="dialog"
        aria-label={`Most ${deg(n.temp)}, ${d.label.toLowerCase()}. ${rain ? `${evening ? "Holnap: " : ""}${rain.text} ` : ""}Koppints a heti előrejelzésért.`}
        className="group absolute left-2.5 top-2.5 flex touch-manipulation items-center gap-1.5 rounded-2xl bg-white/70 py-1 pl-1.5 pr-2 text-left shadow-[0_8px_24px_-12px_rgba(40,30,80,0.45)] ring-1 ring-white/80 backdrop-blur-md transition hover:bg-white/85 active:scale-95 sm:left-4 sm:top-4 sm:gap-2.5 sm:py-1.5 sm:pl-2 sm:pr-3"
      >
        <Icon name={weatherIconName(d.kind, n.isDay)} className="h-8 w-8 sm:h-12 sm:w-12" />
        <span className="block leading-tight">
          <span className="block font-display text-xl font-semibold tabular-nums text-stone-900 sm:text-4xl">
            {deg(n.temp)} <span className="font-sans text-[11px] font-medium text-stone-600 sm:hidden">{d.label}</span>
          </span>
          <span className="hidden text-[11px] font-medium text-stone-600 sm:block">
            {d.label} · érzésre {deg(n.feels)}
          </span>
          {rain && (
            <span className={cx("mt-0.5 flex items-center gap-1 text-[10px] font-semibold sm:text-[11px]", rain.level === "wet" ? "text-sky-700" : "text-stone-500")}>
              <Umbrella className="h-3 w-3 shrink-0" />
              {evening && "holnap: "}
              {rain.short}
            </span>
          )}
          {day0 && (
            <span className="hidden text-[11px] tabular-nums text-stone-500 sm:block">
              ↑{deg(day0.max)} ↓{deg(day0.min)} · {forecast.place}
              {forecast.demo && " · minta"}
            </span>
          )}
        </span>
        {canOpen && (
          <span className="ml-0.5 inline-flex h-6 items-center gap-0.5 rounded-full bg-white/85 px-1.5 text-[10px] font-bold text-stone-500 ring-1 ring-white transition group-hover:text-stone-800 sm:h-7 sm:px-2 sm:text-[11px]">
            {forecast.days.length} nap <ChevronDown className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
          </span>
        )}
      </button>
      {open !== null &&
        createPortal(<WeatherSheet forecast={forecast} index={open} today={today} nowHH={nowHH} onIndex={setOpen} onClose={() => setOpen(null)} />, document.body)}
    </>
  );
}

/** The week as a day picker (each day's range on the week's scale) + the chosen day in detail. */
function WeatherSheet({ forecast, index, today, nowHH: now, onIndex, onClose }: { forecast: Forecast; index: number; today: string; nowHH: string; onIndex: (i: number) => void; onClose: () => void }) {
  const d = forecast.days[index];
  const w = describeWeather(d.code);
  const nowHH = d.date === today ? now : undefined;
  const run = bestRunWindow(d, 2, nowHH);
  const rain = rainOutlook(d, nowHH);
  const strip = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // start the hour strip at the current hour
    const el = strip.current?.querySelector<HTMLElement>("[data-now]");
    if (el && strip.current) strip.current.scrollLeft = el.offsetLeft - 8;
  }, [index]);
  const hours = d.hours;
  const lo = Math.min(...forecast.days.map((x) => x.min));
  const hi = Math.max(...forecast.days.map((x) => x.max));
  const span = Math.max(1, hi - lo);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowRight") onIndex(Math.min(forecast.days.length - 1, index + 1));
      if (e.key === "ArrowLeft") onIndex(Math.max(0, index - 1));
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [forecast.days.length, index, onClose, onIndex]);
  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center overscroll-contain bg-stone-900/25 backdrop-blur-sm sm:items-center" onClick={onClose} role="presentation">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Időjárás – ${forecast.place}`}
        onClick={(e) => e.stopPropagation()}
        className="glass-bar pop-in max-h-[90dvh] w-full max-w-xl overflow-y-auto overscroll-contain rounded-t-[28px] border p-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl sm:rounded-[28px] sm:p-5"
      >
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-stone-500">
            Előrejelzés · {forecast.place}
            {forecast.demo && " · minta"}
          </p>
          <button type="button" onClick={onClose} className="grid h-10 w-10 place-items-center rounded-full text-stone-500 hover:bg-white" aria-label="Bezárás">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-1 flex items-center justify-between gap-2">
          <div>
            <p className="font-display text-lg font-semibold text-stone-900">{dayName(d.date, today)}</p>
            <p className="text-xs text-stone-500">{huDate(d.date, { long: true })}</p>
          </div>
          <div className="flex">
            <button type="button" disabled={index === 0} onClick={() => onIndex(index - 1)} className="grid h-10 w-10 place-items-center rounded-full text-stone-500 hover:bg-white disabled:opacity-30" aria-label="Előző nap">
              <ChevronLeft className="h-5 w-5" />
            </button>
            <button type="button" disabled={index === forecast.days.length - 1} onClick={() => onIndex(index + 1)} className="grid h-10 w-10 place-items-center rounded-full text-stone-500 hover:bg-white disabled:opacity-30" aria-label="Következő nap">
              <ChevronRight className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="mt-1 flex items-center gap-4">
          <Icon name={weatherIconName(w.kind)} className="float-a h-16 w-16 sm:h-20 sm:w-20" />
          <div>
            <p className="font-display text-5xl font-semibold tabular-nums text-stone-900">{deg(d.max)}</p>
            <p className="text-sm text-stone-600">
              {w.label} · éjjel {deg(d.min)}
            </p>
          </div>
        </div>

        <RainCallout rain={rain} />
        <DayProgress nowHH={nowHH} sunrise={d.sunrise} sunset={d.sunset} />

        {hours.length > 0 && (
          <>
            <h3 className="mt-4 text-xs font-bold uppercase tracking-[0.14em] text-stone-400">Óránként</h3>
            <div ref={strip} className="relative -mx-1 mt-1.5 flex gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {hours.map((h) => {
                const hw = describeWeather(h.code);
                const isNow = h.time === nowHH;
                const past = Boolean(nowHH) && h.time < nowHH!;
                const wet = h.precipProb >= 40 || h.precip >= 0.2;
                return (
                  <div
                    key={h.time}
                    data-now={isNow ? "" : undefined}
                    className={cx(
                      "flex w-14 shrink-0 flex-col items-center gap-0.5 rounded-xl py-1.5",
                      isNow ? "bg-stone-900 text-white shadow-md" : wet ? "bg-sky-50 ring-1 ring-sky-100" : "bg-white/60",
                      past && "opacity-40",
                    )}
                  >
                    <span className={cx("text-[10px] font-bold", isNow ? "text-white" : "text-stone-500")}>{isNow ? "most" : h.time}</span>
                    <Icon name={weatherIconName(hw.kind, h.isDay)} className="h-6 w-6" />
                    <span className={cx("text-xs font-semibold tabular-nums", isNow ? "text-white" : "text-stone-800")}>{deg(h.temp)}</span>
                    <span className={cx("inline-flex items-center gap-0.5 text-[10px] font-semibold tabular-nums", isNow ? "text-sky-200" : wet ? "text-sky-700" : "text-stone-400")}>
                      <Droplets className="h-2.5 w-2.5" />
                      {h.precipProb}%
                    </span>
                  </div>
                );
              })}
            </div>
            <h3 className="mt-4 text-xs font-bold uppercase tracking-[0.14em] text-stone-400">Eső esélye</h3>
            <RainChart hours={hours} nowHH={nowHH} />
            <h3 className="mt-4 text-xs font-bold uppercase tracking-[0.14em] text-stone-400">Hőmérséklet</h3>
            <TempChart hours={hours} nowHH={nowHH} />
          </>
        )}

        <div className="mt-4 grid grid-cols-3 gap-2">
          <Stat icon={<Droplets className="h-4 w-4 text-sky-600" />} label="Csapadék" value={`${d.precipProb}%`} sub={d.precipSum ? `${d.precipSum.toFixed(1)} mm` : "nincs"} />
          <Stat icon={<Wind className="h-4 w-4 text-teal-600" />} label="Szél" value={`${round(d.windMax)}`} sub="km/h max" />
          <Stat icon={<Sunrise className="h-4 w-4 text-amber-600" />} label="UV" value={`${round(d.uv)}`} sub={d.uv >= 6 ? "erős" : d.uv >= 3 ? "közepes" : "gyenge"} />
        </div>

        {run && (
          <div className="mt-3 flex items-center gap-3 rounded-2xl bg-orange-50/80 px-3 py-2.5 ring-1 ring-white">
            <Icon name="runner" className="h-8 w-8 shrink-0" />
            <p className="text-sm text-stone-700">
              <span className="font-semibold">Futáshoz a legjobb: {run.from}–{run.to}</span>
              <span className="text-stone-500">
                {" "}
                · {run.temp}° · eső {run.precipProb}% · szél {run.wind} km/h
              </span>
            </p>
          </div>
        )}

        {/* the coming days, below the chosen day's hours */}
        <h3 className="mt-6 mb-1.5 text-xs font-bold uppercase tracking-[0.14em] text-stone-400">Következő napok</h3>
        <div className="-mx-1 flex snap-x gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="tablist" aria-label="Napok">
          {forecast.days.map((x, i) => {
            const xw = describeWeather(x.code);
            const on = i === index;
            return (
              <button
                key={x.date}
                type="button"
                role="tab"
                aria-selected={on}
                onClick={() => onIndex(i)}
                className={cx(
                  "flex w-[68px] shrink-0 snap-start touch-manipulation flex-col items-center gap-0.5 rounded-2xl px-1.5 py-2 text-center transition active:scale-95 sm:w-[74px]",
                  on ? "bg-stone-900 text-white shadow-lg" : "bg-white/70 text-stone-700 ring-1 ring-white hover:bg-white",
                )}
                aria-label={`${dayName(x.date, today)}: ${xw.label}, ${deg(x.max)} / ${deg(x.min)}, eső ${x.precipProb}%`}
              >
                <span className={cx("text-[11px] font-bold", on ? "text-white" : "text-stone-500")}>{dayName(x.date, today, true)}</span>
                <Icon name={weatherIconName(xw.kind)} className="h-8 w-8" />
                <span className="font-display text-base font-semibold leading-none tabular-nums">{deg(x.max)}</span>
                <span className={cx("relative my-0.5 h-1 w-full rounded-full", on ? "bg-white/25" : "bg-stone-200/80")}>
                  <span className="absolute inset-y-0 rounded-full bg-gradient-to-r from-sky-400 to-amber-400" style={{ left: `${((x.min - lo) / span) * 100}%`, right: `${((hi - x.max) / span) * 100}%` }} />
                </span>
                <span className={cx("text-[10px] tabular-nums", on ? "text-white/70" : "text-stone-500")}>{deg(x.min)}</span>
                <span className={cx("inline-flex items-center gap-0.5 text-[10px] font-semibold tabular-nums", on ? "text-sky-200" : x.precipProb >= 40 ? "text-sky-700" : "text-stone-400")}>
                  <Droplets className="h-2.5 w-2.5" />
                  {x.precipProb}%
                </span>
              </button>
            );
          })}
        </div>

        <p className="mt-4 text-center text-[10px] text-stone-400">
          Forrás: Open-Meteo · {forecast.place}
          {forecast.demo && " · mintaadat"}
        </p>
      </div>
    </div>
  );
}

function Stat({ icon, label, value, sub }: { icon: React.ReactNode; label: string; value: string; sub: string }) {
  return (
    <div className="rounded-2xl bg-white/70 px-3 py-2 ring-1 ring-white">
      <p className="flex items-center gap-1 text-[11px] font-semibold text-stone-500">
        {icon}
        {label}
      </p>
      <p className="font-display text-xl font-semibold tabular-nums text-stone-800">{value}</p>
      {sub && <p className="text-[11px] text-stone-500">{sub}</p>}
    </div>
  );
}

const W = 480;
const H = 120;
const PAD = { l: 8, r: 8, t: 22, b: 18 };

/** One series: a 2px line with a soft wash, min/max labelled, crosshair on hover/touch. */
function TempChart({ hours, nowHH }: { hours: WeatherHour[]; nowHH?: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const temps = hours.map((h) => h.temp);
  const lo = Math.floor(Math.min(...temps)) - 1;
  const hi = Math.ceil(Math.max(...temps)) + 1;
  const x = (i: number) => PAD.l + (i / Math.max(1, hours.length - 1)) * (W - PAD.l - PAD.r);
  const y = (t: number) => PAD.t + (1 - (t - lo) / Math.max(1, hi - lo)) * (H - PAD.t - PAD.b);
  const line = hours.map((h, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(h.temp).toFixed(1)}`).join(" ");
  const area = `${line} L${x(hours.length - 1).toFixed(1)} ${H - PAD.b} L${x(0).toFixed(1)} ${H - PAD.b} Z`;
  const iMax = temps.indexOf(Math.max(...temps));
  const iMin = temps.indexOf(Math.min(...temps));
  const iNow = nowHH ? hours.findIndex((h) => h.time === nowHH) : -1;
  const pick = (clientX: number, el: SVGSVGElement) => {
    const r = el.getBoundingClientRect();
    const rel = ((clientX - r.left) / r.width) * W;
    const i = Math.round(((rel - PAD.l) / (W - PAD.l - PAD.r)) * (hours.length - 1));
    setHover(Math.max(0, Math.min(hours.length - 1, i)));
  };
  const hv = hover !== null ? hours[hover] : null;
  return (
    <div className="relative mt-1">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="h-auto w-full touch-pan-y"
        role="img"
        aria-label={`Hőmérséklet: ${Math.round(Math.min(...temps))}° és ${Math.round(Math.max(...temps))}° között`}
        onPointerMove={(e) => pick(e.clientX, e.currentTarget)}
        onPointerDown={(e) => pick(e.clientX, e.currentTarget)}
        onPointerLeave={() => setHover(null)}
      >
        <line x1={PAD.l} x2={W - PAD.r} y1={H - PAD.b} y2={H - PAD.b} stroke="#e7e5e4" strokeWidth="1" />
        <path d={area} fill="#f47230" opacity="0.1" />
        <path d={line} fill="none" stroke="#f47230" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
        {iNow >= 0 && (
          <g>
            <rect x={PAD.l} y={PAD.t - 6} width={Math.max(0, x(iNow) - PAD.l)} height={H - PAD.b - PAD.t + 6} fill="#f5f5f4" opacity="0.7" />
            <line x1={x(iNow)} x2={x(iNow)} y1={PAD.t - 6} y2={H - PAD.b} stroke="#c2553d" strokeWidth="1.5" />
            <text x={x(iNow)} y={PAD.t - 9} fontSize="10" fontWeight="700" fill="#c2553d" textAnchor="middle">
              most
            </text>
          </g>
        )}
        {[iMax, iMin].map((i, k) => (
          <g key={k}>
            <circle cx={x(i)} cy={y(temps[i])} r="4" fill="#f47230" stroke="white" strokeWidth="2" />
            <text x={Math.min(W - 18, Math.max(18, x(i)))} y={k === 0 ? y(temps[i]) - 9 : y(temps[i]) + 15} textAnchor="middle" fontSize="12" fontWeight="600" fill="#44403c">
              {deg(temps[i])}
            </text>
          </g>
        ))}
        {[0, 6, 12, 18].map((hh) => {
          const i = hours.findIndex((h) => Number(h.time.slice(0, 2)) === hh);
          return i < 0 ? null : (
            <text key={hh} x={x(i)} y={H - 4} fontSize="10" fill="#a8a29e" textAnchor={i === 0 ? "start" : "middle"}>
              {String(hh).padStart(2, "0")}h
            </text>
          );
        })}
        {hv && hover !== null && (
          <g>
            <line x1={x(hover)} x2={x(hover)} y1={PAD.t - 6} y2={H - PAD.b} stroke="#78716c" strokeWidth="1" />
            <circle cx={x(hover)} cy={y(hv.temp)} r="4.5" fill="#f47230" stroke="white" strokeWidth="2" />
          </g>
        )}
      </svg>
      {hv && hover !== null && (
        <div className="pointer-events-none absolute top-0 -translate-x-1/2 rounded-lg bg-stone-900 px-2 py-1 text-[11px] font-medium text-white shadow" style={{ left: `${(x(hover) / W) * 100}%` }}>
          {hv.time} · {deg(hv.temp)} · eső {hv.precipProb}%
        </div>
      )}
    </div>
  );
}

/** Rain probability per hour – its own chart (never a second axis on the temperature chart). */
function RainChart({ hours, nowHH }: { hours: WeatherHour[]; nowHH?: string }) {
  const h = 64;
  const bw = Math.min(14, (W - 16) / hours.length - 2);
  const step = (W - 16) / hours.length;
  const iMax = hours.reduce((m, x, i) => (x.precipProb > hours[m].precipProb ? i : m), 0);
  const iNow = nowHH ? hours.findIndex((x) => x.time === nowHH) : -1;
  return (
    <svg viewBox={`0 0 ${W} ${h + 14}`} className="mt-1 h-auto w-full" role="img" aria-label={`Eső esélye legfeljebb ${hours[iMax]?.precipProb ?? 0}%`}>
      <line x1="8" x2={W - 8} y1={h} y2={h} stroke="#e7e5e4" strokeWidth="1" />
      {hours.map((x, i) => {
        const bh = (x.precipProb / 100) * (h - 14);
        const bx = 8 + i * step + (step - bw) / 2;
        return (
          <g key={x.time}>
            <title>{`${x.time}: ${x.precipProb}%`}</title>
            {bh > 0 && <path d={`M${bx} ${h} V${h - bh + 3} q0 -3 3 -3 h${bw - 6} q3 0 3 3 V${h} Z`} fill="#257de0" opacity={iNow >= 0 && i < iNow ? 0.25 : 0.85} />}
            <rect x={8 + i * step} y="0" width={step} height={h} fill="transparent" />
          </g>
        );
      })}
      {/* 40% line: above it, plan for rain */}
      <line x1="8" x2={W - 8} y1={h - 0.4 * (h - 14)} y2={h - 0.4 * (h - 14)} stroke="#93c5fd" strokeWidth="1" strokeDasharray="3 4" />
      {[0, 6, 12, 18].map((t) => {
        const i = hours.findIndex((x) => Number(x.time.slice(0, 2)) === t);
        return i < 0 ? null : (
          <text key={t} x={8 + i * step + step / 2} y={h + 12} fontSize="10" fill="#a8a29e" textAnchor="middle">
            {String(t).padStart(2, "0")}h
          </text>
        );
      })}
      {iNow >= 0 && (
        <g>
          <line x1={8 + iNow * step + step / 2} x2={8 + iNow * step + step / 2} y1="10" y2={h} stroke="#c2553d" strokeWidth="1.5" />
          <text x={8 + iNow * step + step / 2} y="8" fontSize="10" fontWeight="700" fill="#c2553d" textAnchor="middle">
            most
          </text>
        </g>
      )}
      {hours[iMax]?.precipProb > 0 && (
        <text x={8 + iMax * step + step / 2} y={h - (hours[iMax].precipProb / 100) * (h - 14) - 4} textAnchor="middle" fontSize="11" fontWeight="600" fill="#44403c">
          {hours[iMax].precipProb}%
        </text>
      )}
    </svg>
  );
}

/** The day's rain in a few words, coloured by how much it matters. */
function RainCallout({ rain }: { rain: RainOutlook }) {
  const tone = rain.level === "wet" ? "bg-sky-100/90 text-sky-900 ring-sky-200" : rain.level === "maybe" ? "bg-sky-50/80 text-sky-800 ring-white" : "bg-emerald-50/80 text-emerald-800 ring-white";
  return (
    <div className={cx("mt-3 flex items-center gap-2.5 rounded-2xl px-3 py-2.5 ring-1", tone)}>
      <Umbrella className="h-5 w-5 shrink-0" />
      <p className="text-base font-semibold tabular-nums">{rain.text}</p>
    </div>
  );
}

const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

/** The day as a bar: night, daylight between sunrise and sunset, and (today) a "now" marker. */
function DayProgress({ nowHH, sunrise, sunset }: { nowHH?: string; sunrise: string; sunset: string }) {
  if (!sunrise || !sunset) return null;
  const rise = mins(sunrise);
  const set = mins(sunset);
  const now = nowHH ? mins(nowHH) : null;
  const pct = (m: number) => `${(m / 1440) * 100}%`;
  return (
    <div className="mt-4 px-1" role="img" aria-label={`Napkelte ${sunrise}, napnyugta ${sunset}${nowHH ? `, most ${nowHH}` : ""}`}>
      <div className="relative h-3 rounded-full bg-indigo-200/70">
        <span className="absolute inset-y-0 rounded-full bg-gradient-to-r from-amber-200 via-amber-300 to-orange-200" style={{ left: pct(rise), width: pct(set - rise) }} />
        {now != null && <span className="absolute inset-y-0 left-0 rounded-l-full bg-stone-900/20" style={{ width: pct(now) }} />}
        {now != null && (
          <span className="absolute -top-1.5 -translate-x-1/2" style={{ left: pct(now) }}>
            <span className="block h-6 w-1.5 rounded-full bg-rose-600 ring-2 ring-white" />
          </span>
        )}
      </div>
      <div className="relative mt-1.5 h-5 text-[11px] font-semibold tabular-nums text-stone-600">
        <span className="absolute flex -translate-x-1/2 items-center gap-0.5" style={{ left: pct(rise) }}>
          <Sunrise className="h-3.5 w-3.5 text-amber-600" />
          {sunrise}
        </span>
        <span className="absolute flex -translate-x-1/2 items-center gap-0.5" style={{ left: pct(set) }}>
          <Sunset className="h-3.5 w-3.5 text-rose-500" />
          {sunset}
        </span>
        {now != null && (now < rise - 120 || now > set + 120 || (now > rise + 120 && now < set - 120)) && (
          <span className="absolute -translate-x-1/2 font-bold text-rose-600" style={{ left: pct(now) }}>
            most
          </span>
        )}
      </div>
    </div>
  );
}
