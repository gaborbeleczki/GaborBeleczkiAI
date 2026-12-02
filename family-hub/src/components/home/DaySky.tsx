import type { Kid, KidColor } from "@/lib/family/types";
import type { SkyKind } from "@/lib/weather/codes";

/**
 * The day as a living little world: the sun (or the moon) travels the sky with the clock, today's
 * agenda floats along its path as hot-air balloons in each child's colour, and the scenery – clouds,
 * birds, chimney smoke, fireflies, stars – moves gently. Pure SVG + CSS animation (no client JS);
 * everything stops under prefers-reduced-motion.
 */

export type SkyMood = "reggel" | "nappal" | "este" | "éjszaka";
export type SkyEntry = { key: string; time: string | null; endTime?: string | null; title: string; kind: "calendar" | "item"; kidIds: string[] };

const KID_HEX: Record<KidColor, string> = { sky: "#7cc8f8", rose: "#f9a1b4", violet: "#b9a6fb", amber: "#fbcf6a", emerald: "#7fdcb0", teal: "#6ed6cf" };

const PALETTE: Record<
  SkyMood,
  { sky: [string, string, string]; hills: [string, string, string]; sun: [string, string]; glow: string; tree: string; wall: string; roof: string; window: string; cloud: string; trail: [string, string] }
> = {
  reggel: { sky: ["#ffd3e6", "#ffe5d6", "#fff4dc"], hills: ["#e6d8ff", "#ffcde0", "#b9e6cc"], sun: ["#fff3c4", "#ffb27a"], glow: "#ffd1a6", tree: "#7ccf9c", wall: "#fffaf3", roof: "#f39a78", window: "#cfe8ff", cloud: "#ffffff", trail: ["#ffc89e", "#ff9fc4"] },
  nappal: { sky: ["#9ed3ff", "#cbeaff", "#effaff"], hills: ["#cde2ff", "#b5e7cf", "#8fd6b1"], sun: ["#fff8c9", "#ffc54d"], glow: "#fff0ad", tree: "#6cc791", wall: "#fffaf3", roof: "#f39a78", window: "#bfe3ff", cloud: "#ffffff", trail: ["#ffd97a", "#ffb36b"] },
  este: { sky: ["#b6a2ff", "#ffa8cb", "#ffd0a0"], hills: ["#c7b3f4", "#f4a8c5", "#e290b0"], sun: ["#ffe0a8", "#ff8a6b"], glow: "#ffb598", tree: "#5aa98a", wall: "#fff1ea", roof: "#d9707a", window: "#ffd76a", cloud: "#fff1f7", trail: ["#ffb08a", "#c7a6ff"] },
  éjszaka: { sky: ["#1f1c4c", "#383582", "#6c5fb2"], hills: ["#4d4b98", "#3d3b84", "#2d2c6b"], sun: ["#fffbe6", "#e8dcae"], glow: "#b7b2ff", tree: "#2f5f68", wall: "#d8d2f2", roof: "#8e5c86", window: "#ffd76a", cloud: "#8d88c9", trail: ["#8f88e6", "#c5b8ff"] },
};

/* the sun's path: 6:00 rises behind the left hills, 22:00 sets behind the right ones */
const ARC = { cx: 300, cy: 214, rx: 252, ry: 156, from: 6, to: 22 };
function arcPoint(hhmm: string, clamp = 0) {
  const h = Number(hhmm.slice(0, 2)) + Number(hhmm.slice(3, 5)) / 60;
  const raw = (h - ARC.from) / (ARC.to - ARC.from);
  const t = Math.min(1 - clamp, Math.max(clamp, raw));
  const th = Math.PI * (1 - t);
  return { x: ARC.cx + ARC.rx * Math.cos(th), y: ARC.cy - ARC.ry * Math.sin(th), t: raw };
}

// deterministic "random" stars (same on server and client)
const STARS = (() => {
  let seed = 7;
  const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
  return Array.from({ length: 26 }, () => ({ x: Math.round(rnd() * 600), y: Math.round(rnd() * 150), r: 0.8 + rnd() * 1.6, d: (rnd() * 4).toFixed(2) }));
})();

const RAYS = Array.from({ length: 12 }, (_, i) => i * 30);

// deterministic precipitation particles
const DROPS = (() => {
  let seed = 11;
  const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
  return Array.from({ length: 46 }, () => ({ x: Math.round(rnd() * 620) - 10, d: (rnd() * 1.6).toFixed(2), dur: (0.7 + rnd() * 0.5).toFixed(2), len: 8 + Math.round(rnd() * 8) }));
})();

/** How the real weather changes the scene. */
const WEATHER_FX: Record<SkyKind, { veil: number; clouds: "few" | "some" | "many"; rain: number; snow: number; fog: boolean; flash: boolean; sunOpacity: number }> = {
  clear: { veil: 0, clouds: "few", rain: 0, snow: 0, fog: false, flash: false, sunOpacity: 1 },
  partly: { veil: 0, clouds: "some", rain: 0, snow: 0, fog: false, flash: false, sunOpacity: 1 },
  cloudy: { veil: 0.22, clouds: "many", rain: 0, snow: 0, fog: false, flash: false, sunOpacity: 0.55 },
  fog: { veil: 0.18, clouds: "some", rain: 0, snow: 0, fog: true, flash: false, sunOpacity: 0.45 },
  drizzle: { veil: 0.26, clouds: "many", rain: 18, snow: 0, fog: false, flash: false, sunOpacity: 0.4 },
  rain: { veil: 0.32, clouds: "many", rain: 40, snow: 0, fog: false, flash: false, sunOpacity: 0.35 },
  sleet: { veil: 0.3, clouds: "many", rain: 16, snow: 18, fog: false, flash: false, sunOpacity: 0.35 },
  snow: { veil: 0.2, clouds: "many", rain: 0, snow: 40, fog: false, flash: false, sunOpacity: 0.45 },
  storm: { veil: 0.45, clouds: "many", rain: 46, snow: 0, fog: false, flash: true, sunOpacity: 0.2 },
};

function Cloud({ y, scale, dur, delay, fill, opacity }: { y: number; scale: number; dur: number; delay: number; fill: string; opacity: number }) {
  return (
    <g className="sky-drift" style={{ animationDuration: `${dur}s`, animationDelay: `-${delay}s` }}>
      <g transform={`translate(0 ${y}) scale(${scale})`} fill={fill} opacity={opacity}>
        <ellipse cx="0" cy="10" rx="34" ry="11" />
        <circle cx="-12" cy="2" r="13" />
        <circle cx="8" cy="-3" r="17" />
        <circle cx="24" cy="5" r="11" />
      </g>
    </g>
  );
}

function Balloon({ color, past, next }: { color: string; past: boolean; next: boolean }) {
  return (
    <g opacity={past ? 0.45 : 1}>
      {next && <circle r="24" fill={color} opacity="0.25" className="sky-ping" />}
      <path d="M0,-16 C12,-16 16,-6 14,2 C12,9 5,13 2,16 L-2,16 C-5,13 -12,9 -14,2 C-16,-6 -12,-16 0,-16 Z" fill={color} stroke="white" strokeWidth="1.5" />
      <path d="M0,-16 C5,-12 6,6 2,16 L-2,16 C-6,6 -5,-12 0,-16 Z" fill="white" opacity="0.28" />
      <ellipse cx="-6" cy="-7" rx="2.6" ry="4.5" fill="white" opacity="0.5" />
      <path d="M-2,16 L-3.5,23 M2,16 L3.5,23" stroke="#9b7b5c" strokeWidth="1" />
      <rect x="-4.5" y="23" width="9" height="6" rx="1.8" fill="#c79a6a" />
    </g>
  );
}

function Face({ mood }: { mood: SkyMood }) {
  const ink = mood === "éjszaka" ? "#8a7d58" : "#7a4a2a";
  if (mood === "éjszaka") {
    return (
      <g stroke={ink} strokeWidth="2.2" strokeLinecap="round" fill="none">
        <path d="M-11,-3 q4,4 8,0" />
        <path d="M3,-3 q4,4 8,0" />
        <path d="M-4,8 q4,3 8,0" />
      </g>
    );
  }
  return (
    <g>
      <g className="sky-blink" fill={ink}>
        <ellipse cx="-8" cy="-4" rx="2.6" ry="3.2" />
        <ellipse cx="8" cy="-4" rx="2.6" ry="3.2" />
      </g>
      <circle cx="-14" cy="5" r="4" fill="#ff8fa3" opacity="0.45" />
      <circle cx="14" cy="5" r="4" fill="#ff8fa3" opacity="0.45" />
      <path d="M-7,5 q7,8 14,0" stroke={ink} strokeWidth="2.4" strokeLinecap="round" fill="none" />
    </g>
  );
}

export function DaySky({ now, mood, entries, kids, weather }: { now: string; mood: SkyMood; entries: SkyEntry[]; kids: Kid[]; weather?: SkyKind | null }) {
  const c = PALETTE[mood];
  const fx = WEATHER_FX[weather ?? "partly"];
  const grey = mood === "éjszaka" ? "#1a1838" : weather === "storm" ? "#5b5876" : "#8f95a8";
  const cloudFill = fx.clouds === "many" ? (mood === "éjszaka" ? "#6f6aa8" : weather === "storm" ? "#c9c6db" : "#eef0f6") : c.cloud;
  const night = mood === "éjszaka";
  const dusk = mood === "este";
  const body = arcPoint(now, 0.02);
  // at night (and outside 6–22) the moon rests high on the right instead of sitting behind the hills
  const outside = night || body.t <= 0 || body.t >= 1;
  const pos = outside ? { x: 470, y: 62 } : body;
  const start = { x: ARC.cx - ARC.rx, y: ARC.cy };
  const full = `M ${start.x} ${start.y} A ${ARC.rx} ${ARC.ry} 0 0 1 ${ARC.cx + ARC.rx} ${ARC.cy}`;
  const trail = outside ? null : `M ${start.x} ${start.y} A ${ARC.rx} ${ARC.ry} 0 0 1 ${pos.x.toFixed(1)} ${pos.y.toFixed(1)}`;

  const timed = entries.filter((e) => e.time);
  const nextKey = timed.find((e) => e.time! > now)?.key;

  return (
    <svg viewBox="0 0 600 260" className="block h-auto w-full" role="img" aria-label={`A nap: most ${now}, ${timed.length} időponthoz kötött program`}>
      <defs>
        <linearGradient id={`ds-sky-${mood}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={c.sky[0]} />
          <stop offset="0.6" stopColor={c.sky[1]} />
          <stop offset="1" stopColor={c.sky[2]} />
        </linearGradient>
        <radialGradient id={`ds-body-${mood}`} cx="0.4" cy="0.35">
          <stop offset="0" stopColor={c.sun[0]} />
          <stop offset="1" stopColor={c.sun[1]} />
        </radialGradient>
        <radialGradient id={`ds-glow-${mood}`}>
          <stop offset="0" stopColor={c.glow} stopOpacity="0.9" />
          <stop offset="1" stopColor={c.glow} stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`ds-trail-${mood}`} x1="0" x2="1">
          <stop offset="0" stopColor={c.trail[0]} />
          <stop offset="1" stopColor={c.trail[1]} />
        </linearGradient>
        <linearGradient id={`ds-shoot-${mood}`} x1="0" x2="1">
          <stop offset="0" stopColor="white" stopOpacity="0" />
          <stop offset="1" stopColor="white" />
        </linearGradient>
      </defs>

      <rect width="600" height="260" fill={`url(#ds-sky-${mood})`} />
      {/* real weather: overcast veil + lightning */}
      {fx.veil > 0 && <rect width="600" height="260" fill={grey} opacity={fx.veil} />}
      {fx.flash && <rect width="600" height="260" fill="white" className="sky-flash" />}

      {/* stars + shooting star */}
      {(night || dusk) && (
        <g fill="white">
          {STARS.slice(0, night ? 26 : 8).map((s, i) => (
            <circle key={i} cx={s.x} cy={s.y} r={s.r} className="sky-twinkle" style={{ animationDelay: `${s.d}s` }} opacity={night ? 0.9 : 0.6} />
          ))}
        </g>
      )}
      {night && (
        <g className="sky-shoot">
          <line x1="0" y1="0" x2="70" y2="22" stroke={`url(#ds-shoot-${mood})`} strokeWidth="2.5" strokeLinecap="round" transform="translate(120 30)" />
        </g>
      )}

      {/* glow behind the sun / moon */}
      <circle cx={pos.x} cy={pos.y} r="86" fill={`url(#ds-glow-${mood})`} className="sky-glow" />

      {/* the day's path and how far we are */}
      <path d={full} fill="none" stroke="white" strokeOpacity={night ? 0.25 : 0.7} strokeWidth="3" strokeLinecap="round" strokeDasharray="1 11" />
      {trail && <path d={trail} fill="none" stroke={`url(#ds-trail-${mood})`} strokeWidth="5" strokeLinecap="round" className="draw-arc" opacity={night ? 0.6 : 0.9} style={{ ["--arc-len" as string]: 900 }} />}

      {/* clouds behind the sun */}
      {fx.clouds !== "few" && <Cloud y={52} scale={0.9} dur={58} delay={8} fill={cloudFill} opacity={night ? 0.35 : 0.9} />}

      {/* sun or moon */}
      <g transform={`translate(${pos.x.toFixed(1)} ${pos.y.toFixed(1)})`} opacity={fx.sunOpacity}>
        {night ? (
          <g className="sky-bob-slow">
            <circle r="27" fill={`url(#ds-body-${mood})`} stroke="white" strokeOpacity="0.6" strokeWidth="2" />
            <circle cx="10" cy="-11" r="4" fill="#d8cc9c" opacity="0.5" />
            <circle cx="-13" cy="11" r="3" fill="#d8cc9c" opacity="0.45" />
            <Face mood={mood} />
            <g fill="white" fontSize="13" fontWeight="700" fontFamily="inherit">
              <text x="26" y="-22" className="sky-zzz">z</text>
              <text x="26" y="-22" className="sky-zzz" style={{ animationDelay: "1.3s" }}>z</text>
              <text x="26" y="-22" className="sky-zzz" style={{ animationDelay: "2.6s" }}>z</text>
            </g>
          </g>
        ) : (
          <g className="sky-bob-slow">
            <g className="sky-spin" fill={c.sun[1]} opacity="0.85">
              {RAYS.map((a) => (
                <rect key={a} x="-3.5" y="-47" width="7" height="15" rx="3.5" transform={`rotate(${a})`} />
              ))}
            </g>
            <circle r="28" fill={`url(#ds-body-${mood})`} stroke="white" strokeOpacity="0.7" strokeWidth="2" />
            <Face mood={mood} />
          </g>
        )}
      </g>

      {/* today's agenda as balloons along the path */}
      {timed.map((e, i) => {
        const p = arcPoint(e.time!, 0.05);
        const kid = kids.find((k) => k.id === e.kidIds[0]);
        const color = kid ? KID_HEX[kid.color] : e.kind === "calendar" ? "#93c5fd" : "#c4b5fd";
        const past = (e.endTime ?? e.time!) <= now;
        let x = p.x + (i % 2 ? 6 : -6);
        const y = p.y - 26;
        // never hide the sun's face: a balloon too close floats aside
        if (Math.hypot(x - pos.x, y - pos.y) < 62) {
          const side = x < pos.x ? -1 : 1;
          x = pos.x + side * 66;
          if (x < 24 || x > 576) x = pos.x - side * 66;
        }
        return (
          <g key={e.key} transform={`translate(${x.toFixed(1)} ${y.toFixed(1)})`}>
            <g className="sky-bob" style={{ animationDelay: `${(i * 0.7) % 3}s` }}>
              <title>{`${e.time} · ${e.title}`}</title>
              <Balloon color={color} past={past} next={e.key === nextKey} />
            </g>
          </g>
        );
      })}

      {/* birds by day */}
      {!night && (
        <g className="sky-drift" style={{ animationDuration: "26s", animationDelay: "-6s" }}>
          <g transform="translate(0 92)" stroke={dusk ? "#6d5a86" : "#5f6a8a"} strokeWidth="2.2" strokeLinecap="round" fill="none">
            <path d="M0 0 q6 -6 12 0 q6 -6 12 0" className="sky-flap" />
            <path d="M30 -14 q5 -5 10 0 q5 -5 10 0" className="sky-flap" style={{ animationDelay: "0.25s" }} />
          </g>
        </g>
      )}

      {/* clouds in front – more and heavier when it is overcast */}
      <Cloud y={118} scale={0.7} dur={44} delay={30} fill={cloudFill} opacity={night ? 0.3 : 0.85} />
      {fx.clouds !== "few" && <Cloud y={30} scale={0.55} dur={70} delay={50} fill={cloudFill} opacity={night ? 0.25 : 0.75} />}
      {fx.clouds === "many" && (
        <>
          <Cloud y={40} scale={1.25} dur={64} delay={20} fill={cloudFill} opacity={night ? 0.45 : 0.95} />
          <Cloud y={78} scale={1.05} dur={52} delay={4} fill={cloudFill} opacity={night ? 0.4 : 0.9} />
          <Cloud y={20} scale={1.1} dur={80} delay={60} fill={cloudFill} opacity={night ? 0.4 : 0.9} />
        </>
      )}
      {/* rain / snow */}
      {fx.rain > 0 && (
        <g stroke={night ? "#b9c6ff" : "#7aa7e6"} strokeWidth="1.6" strokeLinecap="round" opacity="0.75">
          {DROPS.slice(0, fx.rain).map((d, i) => (
            <line key={i} x1={d.x} y1={-20} x2={d.x - 3} y2={-20 + d.len} className="sky-rain" style={{ animationDelay: `-${d.d}s`, animationDuration: `${weather === "drizzle" ? Number(d.dur) * 1.5 : d.dur}s` }} />
          ))}
        </g>
      )}
      {fx.snow > 0 && (
        <g fill="white" opacity="0.95">
          {DROPS.slice(0, fx.snow).map((d, i) => (
            <circle key={i} cx={d.x} cy={-10} r={1.6 + (i % 3) * 0.7} className="sky-snow" style={{ animationDelay: `-${Number(d.d) * 3}s`, animationDuration: `${(Number(d.dur) * 6).toFixed(1)}s` }} />
          ))}
        </g>
      )}

      {/* fog banks drift over the hills */}
      {fx.fog && (
        <g fill="white" opacity="0.55">
          <rect x="-60" y="150" width="420" height="26" rx="13" className="sky-fog" />
          <rect x="260" y="176" width="420" height="22" rx="11" className="sky-fog" style={{ animationDelay: "-6s" }} />
          <rect x="-40" y="204" width="380" height="20" rx="10" className="sky-fog" style={{ animationDelay: "-11s" }} />
        </g>
      )}

      {/* hills */}
      <path d="M0 190 C 90 150, 170 160, 260 182 S 450 150, 600 172 L600 260 L0 260 Z" fill={c.hills[0]} />
      <path d="M0 214 C 110 178, 220 196, 320 210 S 500 184, 600 200 L600 260 L0 260 Z" fill={c.hills[1]} />

      {/* tree */}
      <g transform="translate(118 206)">
        <g className="sky-sway">
          <rect x="-4" y="-6" width="8" height="34" rx="3" fill={night ? "#5b4a6e" : "#a7795a"} />
          <circle cx="0" cy="-20" r="22" fill={c.tree} />
          <circle cx="-14" cy="-6" r="14" fill={c.tree} />
          <circle cx="14" cy="-8" r="15" fill={c.tree} />
          <circle cx="-6" cy="-28" r="7" fill="white" opacity="0.18" />
        </g>
      </g>

      {/* front hill */}
      <path d="M0 236 C 120 212, 230 226, 330 234 S 520 214, 600 226 L600 260 L0 260 Z" fill={c.hills[2]} />

      {/* home */}
      <g transform="translate(452 186)">
        {/* chimney smoke */}
        <g fill="white" opacity={night ? 0.5 : 0.8}>
          {[0, 1.3, 2.6].map((d) => (
            <circle key={d} cx="16" cy="-24" r="5" className="sky-smoke" style={{ animationDelay: `${d}s` }} />
          ))}
        </g>
        <rect x="11" y="-26" width="9" height="16" rx="2" fill={c.roof} />
        <path d="M-30 -2 L0 -30 L30 -2 Z" fill={c.roof} stroke="white" strokeWidth="2" strokeLinejoin="round" />
        <rect x="-24" y="-4" width="48" height="36" rx="4" fill={c.wall} />
        <rect x="-17" y="4" width="13" height="12" rx="2.5" fill={c.window} className={night || dusk ? "sky-flicker" : undefined} />
        {(night || dusk) && <rect x="-21" y="0" width="21" height="20" rx="6" fill={c.window} opacity="0.35" className="sky-flicker" />}
        <rect x="5" y="8" width="12" height="24" rx="5" fill={c.roof} opacity="0.85" />
        <path d="M0 -14 c-3 -4 -8 -1 -6 3 l6 5 l6 -5 c2 -4 -3 -7 -6 -3 Z" fill="#ff7a8a" />
      </g>

      {/* fireflies at dusk and night */}
      {(night || dusk) && (
        <g fill="#fff3a0">
          {[
            [86, 190, 0],
            [150, 176, 1.1],
            [200, 214, 2.2],
            [64, 222, 0.6],
            [180, 196, 1.7],
          ].map(([x, y, d]) => (
            <circle key={`${x}-${y}`} cx={x} cy={y} r="2.2" className="sky-firefly" style={{ animationDelay: `${d}s` }} />
          ))}
        </g>
      )}

      {/* grass tufts */}
      <g stroke={night ? "#24235a" : "#6cbf92"} strokeWidth="2" strokeLinecap="round" opacity="0.7">
        <path d="M40 246 l2 -8 M44 246 l3 -10 M48 246 l1 -7" />
        <path d="M300 250 l2 -8 M304 250 l3 -10 M308 250 l1 -7" />
        <path d="M540 244 l2 -8 M544 244 l3 -10 M548 244 l1 -7" />
      </g>
    </svg>
  );
}
