import Link from "next/link";
import { Droplets, Wind } from "lucide-react";
import { Icon } from "@/components/icons/pastel";
import { StructureBar } from "./Structure";
import { WorkoutDoneButton } from "./client";
import { KIND, type Activity, type Workout } from "@/lib/training/types";
import { STATUS, estimateSec, formatDuration, formatPace, type WorkoutStatus } from "@/lib/training/plan";
import type { RunWindow } from "@/lib/weather/run-window";
import { cx } from "@/lib/ui";

/** "15,8 km · 4:31/km" for the runs matched to a session; sport + minutes for everything else. */
export function loggedLine(w: Workout, acts: Activity[], km: number): string {
  if (!acts.length) return "";
  if (w.type === "run") {
    const sec = acts.reduce((s, a) => s + a.movingSec, 0);
    const pace = km ? formatPace(sec / km) : "–";
    return `${acts.length > 1 ? `${acts.length} futás, ` : ""}${km.toLocaleString("hu-HU")} km · ${pace}/km`;
  }
  const min = Math.round(acts.reduce((s, a) => s + a.movingSec, 0) / 60);
  return `${acts.map((a) => a.name).join(", ")}${min ? ` · ${min} perc` : ""}`;
}

export function sessionMeta(w: Workout): string {
  const k = KIND[w.kind];
  if (w.type === "run") return `${k.label} · ${w.km.toLocaleString("hu-HU")} km · ~${formatDuration(estimateSec(w))}`;
  if (w.type === "strength") return `${w.min ?? 45} perc · ${w.items?.length ?? 0} gyakorlat`;
  if (w.type === "xt") return `${w.min ?? 60} perc · könnyű, beszélgetős tempó`;
  return k.label;
}

/** One training session as a row: what (shape for runs), how it went, tick. */
export function SessionRow({
  w,
  status,
  acts,
  km,
  today,
  win,
  className,
}: {
  w: Workout;
  status: WorkoutStatus;
  acts: Activity[];
  km: number;
  today: string;
  /** best weather window, for today's/tomorrow's runs */
  win?: RunWindow | null;
  className?: string;
}) {
  const k = KIND[w.kind];
  const logged = loggedLine(w, acts, km);
  const href = `/edzes/${w.id}`;
  return (
    <div className={cx("rounded-2xl bg-white/70 p-3 ring-1 ring-white", status === "skipped" && "opacity-60", className)}>
      <div className="flex items-start gap-3">
        <Link href={href} className={cx("grid h-11 w-11 shrink-0 place-items-center rounded-2xl", k.tint)} aria-label={`${w.title} részletei`}>
          <Icon name={k.icon} className="h-7 w-7" />
        </Link>
        <div className="min-w-0 flex-1">
          <Link href={href} className="block font-display text-[15px] font-semibold leading-snug text-stone-900 hover:underline sm:text-base">
            {w.title}
          </Link>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-stone-500">
            <span>{sessionMeta(w)}</span>
            {w.key && <span className="rounded-full bg-orange-100 px-1.5 py-px text-[10px] font-bold uppercase text-orange-700">kulcsedzés</span>}
            {w.optional && <span className="rounded-full bg-stone-100 px-1.5 py-px text-[10px] font-bold uppercase text-stone-500">opcionális</span>}
          </p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1.5">
          <span className={cx("rounded-full px-2 py-0.5 text-[10px] font-bold uppercase", STATUS[status].cls)}>{STATUS[status].label}</span>
          {w.date <= today && <WorkoutDoneButton id={w.id} done={status === "done"} compact />}
        </div>
      </div>

      {w.type === "run" && w.segments.length > 0 && <StructureBar segments={w.segments} className="mt-2.5" />}
      {w.type === "run" && w.pace && <p className="mt-1.5 text-[11px] leading-snug text-stone-600">{w.pace}</p>}

      {(win || logged) && (
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5">
          {logged && <span className="text-xs font-medium text-emerald-700">✓ Strava: {logged}</span>}
          {win && !logged && (
            <span className="inline-flex flex-wrap items-center gap-x-2 text-[11px] text-stone-600">
              <span className="inline-flex items-center gap-1 whitespace-nowrap font-medium text-stone-700">
                <Icon name="sun" className="h-4 w-4" /> legjobb idősáv {win.from}–{win.to} · {win.temp}°
              </span>
              <span className="inline-flex items-center gap-0.5 whitespace-nowrap">
                <Droplets className="h-3 w-3 text-sky-600" />
                {win.precipProb}%
              </span>
              <span className="inline-flex items-center gap-0.5 whitespace-nowrap">
                <Wind className="h-3 w-3 text-teal-600" />
                {win.wind} km/h
              </span>
            </span>
          )}
        </div>
      )}
    </div>
  );
}
