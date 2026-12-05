import { INTENSITY, type Intensity, type Segment } from "@/lib/training/types";
import { cx } from "@/lib/ui";

/**
 * A workout's shape: one segmented bar, part widths ∝ distance, shaded by effort (single-hue ramp,
 * light = easy, dark = fast). Thin variant for cards; tall variant labels the parts that fit.
 */
export function StructureBar({ segments, tall = false, className }: { segments: Segment[]; tall?: boolean; className?: string }) {
  const total = segments.reduce((s, g) => s + g.km, 0) || 1;
  return (
    <div
      className={cx("flex w-full gap-[2px]", tall ? "h-7" : "h-2", className)}
      role="img"
      aria-label={segments.map((g) => `${g.label} ${g.km} km${g.pace ? ` ${g.pace}/km` : ""}`).join(", ")}
    >
      {segments.map((g, i) => {
        const pct = (g.km / total) * 100;
        const dark = g.intensity >= 3;
        return (
          <div
            key={i}
            className={cx("flex min-w-[3px] items-center overflow-hidden", tall ? "rounded-[4px] px-1.5" : "rounded-full")}
            style={{ width: `${pct}%`, background: INTENSITY[g.intensity].color }}
            title={`${g.label} · ${g.km} km${g.pace ? ` · ${g.pace}/km` : ""}`}
          >
            {tall && pct > 14 && <span className={cx("truncate text-[11px] font-semibold", dark ? "text-white" : "text-stone-900")}>{g.km} km</span>}
          </div>
        );
      })}
    </div>
  );
}

export function IntensityLegend({ used }: { used?: Intensity[] }) {
  const tiers = (used?.length ? Array.from(new Set(used)).sort() : [1, 2, 3, 4, 5]) as Intensity[];
  return (
    <ul className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-stone-600">
      {tiers.map((t) => (
        <li key={t} className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: INTENSITY[t].color }} />
          {INTENSITY[t].label} <span className="text-stone-400">{INTENSITY[t].short}</span>
        </li>
      ))}
    </ul>
  );
}
