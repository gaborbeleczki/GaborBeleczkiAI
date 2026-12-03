import type { ReactNode } from "react";

/**
 * Családi Hub's own duotone pastel icon set: a soft filled body + a deeper outline in the same hue,
 * drawn on one 24px grid so every icon has the same weight and rhythm. Pure SVG – works in server
 * and client components alike.
 */

type P = { className?: string; title?: string };

const HUE = {
  sky: { f: "#dbeefe", s: "#4a9ee0" },
  violet: { f: "#ebe4ff", s: "#8b6fe8" },
  mint: { f: "#d8f5e8", s: "#34b37a" },
  peach: { f: "#ffe6d5", s: "#f08a4b" },
  rose: { f: "#ffe1ea", s: "#e9668c" },
  butter: { f: "#fff1c7", s: "#e3a92b" },
  lilac: { f: "#f4e3ff", s: "#b066d8" },
  teal: { f: "#d5f4f1", s: "#2aa89e" },
  slate: { f: "#e9edf3", s: "#6b7a90" },
  indigo: { f: "#e3e7ff", s: "#5b6de0" },
} as const;
type Hue = keyof typeof HUE;

function Svg({ className, title, children }: P & { children: ReactNode }) {
  return (
    <svg viewBox="0 0 24 24" className={className ?? "h-6 w-6"} fill="none" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" role={title ? "img" : undefined} aria-hidden={title ? undefined : true}>
      {title && <title>{title}</title>}
      {children}
    </svg>
  );
}

const h = (k: Hue) => HUE[k];

export const Icons = {
  calendar: (p: P) => {
    const c = h("sky");
    return (
      <Svg {...p}>
        <rect x="3.5" y="5" width="17" height="15.5" rx="4" fill={c.f} stroke={c.s} />
        <path d="M3.5 10h17" stroke={c.s} />
        <path d="M8 3.2v3.6M16 3.2v3.6" stroke={c.s} />
        <circle cx="8.5" cy="14.2" r="1.1" fill={c.s} />
        <circle cx="12" cy="14.2" r="1.1" fill={c.s} />
        <circle cx="15.5" cy="14.2" r="1.1" fill={c.s} opacity=".45" />
        <circle cx="8.5" cy="17.3" r="1.1" fill={c.s} opacity=".45" />
      </Svg>
    );
  },
  pencil: (p: P) => {
    const c = h("violet");
    return (
      <Svg {...p}>
        <path d="M15.6 4.6a2.2 2.2 0 0 1 3.1 0l.7.7a2.2 2.2 0 0 1 0 3.1L9.2 18.6 4.5 19.5l.9-4.7z" fill={c.f} stroke={c.s} />
        <path d="M13.8 6.4l3.8 3.8" stroke={c.s} />
        <path d="M5.4 14.8l3.8 3.8" stroke={c.s} opacity=".5" />
      </Svg>
    );
  },
  card: (p: P) => {
    const c = h("mint");
    return (
      <Svg {...p}>
        <rect x="2.8" y="5.5" width="18.4" height="13" rx="3.2" fill={c.f} stroke={c.s} />
        <path d="M2.8 9.6h18.4" stroke={c.s} strokeWidth={2.2} />
        <path d="M6.3 15h3.4" stroke={c.s} />
        <circle cx="16.8" cy="15" r="1.4" fill={c.s} opacity=".5" />
      </Svg>
    );
  },
  sparkle: (p: P) => {
    const c = h("butter");
    return (
      <Svg {...p}>
        <path d="M11 3c.7 4.3 2.7 6.3 7 7-4.3.7-6.3 2.7-7 7-.7-4.3-2.7-6.3-7-7 4.3-.7 6.3-2.7 7-7z" fill={c.f} stroke={c.s} />
        <path d="M18.5 15.5c.3 1.6 1 2.3 2.6 2.6-1.6.3-2.3 1-2.6 2.6-.3-1.6-1-2.3-2.6-2.6 1.6-.3 2.3-1 2.6-2.6z" fill={c.s} stroke="none" />
      </Svg>
    );
  },
  clock: (p: P) => {
    const c = h("peach");
    return (
      <Svg {...p}>
        <circle cx="12" cy="12.5" r="8.5" fill={c.f} stroke={c.s} />
        <path d="M12 8v4.8l3 1.8" stroke={c.s} />
        <path d="M5 4.5 3.5 6M19 4.5 20.5 6" stroke={c.s} />
      </Svg>
    );
  },
  target: (p: P) => {
    const c = h("rose");
    return (
      <Svg {...p}>
        <circle cx="11" cy="13" r="8" fill={c.f} stroke={c.s} />
        <circle cx="11" cy="13" r="4.4" fill="#fff" stroke={c.s} />
        <circle cx="11" cy="13" r="1.3" fill={c.s} />
        <path d="M11 13l8-8M16.5 4.8 19 5l.2 2.5" stroke={c.s} />
      </Svg>
    );
  },
  pin: (p: P) => {
    const c = h("rose");
    return (
      <Svg {...p}>
        <path d="M12 21s-6.8-6-6.8-11.2a6.8 6.8 0 0 1 13.6 0C18.8 15 12 21 12 21z" fill={c.f} stroke={c.s} />
        <circle cx="12" cy="9.8" r="2.4" fill="#fff" stroke={c.s} />
      </Svg>
    );
  },
  bell: (p: P) => {
    const c = h("butter");
    return (
      <Svg {...p}>
        <path d="M6.2 16.5V11a5.8 5.8 0 0 1 11.6 0v5.5l1.5 1.8H4.7z" fill={c.f} stroke={c.s} />
        <path d="M10 20.6a2.2 2.2 0 0 0 4 0" stroke={c.s} />
        <path d="M12 3v2" stroke={c.s} />
      </Svg>
    );
  },
  check: (p: P) => {
    const c = h("mint");
    return (
      <Svg {...p}>
        <circle cx="12" cy="12" r="8.8" fill={c.f} stroke={c.s} />
        <path d="M8 12.3l2.8 2.8L16.3 9" stroke={c.s} strokeWidth={2} />
      </Svg>
    );
  },
  backpack: (p: P) => {
    const c = h("butter");
    return (
      <Svg {...p}>
        <path d="M9 5.2V4a3 3 0 0 1 6 0v1.2" stroke={c.s} />
        <rect x="5" y="5.2" width="14" height="15.6" rx="4.4" fill={c.f} stroke={c.s} />
        <rect x="8" y="13" width="8" height="5" rx="1.6" fill="#fff" stroke={c.s} />
        <path d="M8 10h8" stroke={c.s} opacity=".6" />
      </Svg>
    );
  },
  sunrise: (p: P) => {
    const c = h("peach");
    return (
      <Svg {...p}>
        <path d="M6 16.5a6 6 0 0 1 12 0z" fill={c.f} stroke={c.s} />
        <path d="M3 19.5h18M12 4.5v3M5.3 8.3l1.9 1.9M18.7 8.3l-1.9 1.9" stroke={c.s} />
      </Svg>
    );
  },
  sun: (p: P) => {
    const c = h("butter");
    return (
      <Svg {...p}>
        <circle cx="12" cy="12" r="4.6" fill={c.f} stroke={c.s} />
        <path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M5.5 18.5l1.7-1.7M16.8 7.2l1.7-1.7" stroke={c.s} />
      </Svg>
    );
  },
  sunset: (p: P) => {
    const c = h("lilac");
    return (
      <Svg {...p}>
        <path d="M6 15.5a6 6 0 0 1 12 0z" fill={c.f} stroke={c.s} />
        <path d="M3 18.5h18M7 21h10M12 4v3.5l-1.6-1.6M12 7.5l1.6-1.6" stroke={c.s} />
      </Svg>
    );
  },
  moon: (p: P) => {
    const c = h("indigo");
    return (
      <Svg {...p}>
        <path d="M19.5 14.6A8 8 0 1 1 9.4 4.5a6.4 6.4 0 0 0 10.1 10.1z" fill={c.f} stroke={c.s} />
        <path d="M16.5 4.2l.5 1.3 1.3.5-1.3.5-.5 1.3-.5-1.3-1.3-.5 1.3-.5z" fill={c.s} stroke="none" />
      </Svg>
    );
  },
  leaf: (p: P) => {
    const c = h("mint");
    return (
      <Svg {...p}>
        <path d="M5 19c0-8.5 5.5-14 15-14 0 9.5-5.5 15-14 15z" fill={c.f} stroke={c.s} />
        <path d="M5 19l8.5-8.5" stroke={c.s} />
      </Svg>
    );
  },
  party: (p: P) => {
    const c = h("lilac");
    return (
      <Svg {...p}>
        <path d="M4 20l4.5-12 7.5 7.5z" fill={c.f} stroke={c.s} />
        <path d="M14 4.5c.4 1.4 0 2.6-1.2 3.4M19.5 10c-1.4-.4-2.6 0-3.4 1.2" stroke={c.s} />
        <circle cx="18.5" cy="5.5" r="1.1" fill="#f08a4b" stroke="none" />
        <circle cx="20" cy="14.5" r="1" fill="#4a9ee0" stroke="none" />
        <circle cx="10" cy="3.8" r="1" fill="#34b37a" stroke="none" />
      </Svg>
    );
  },
  reschedule: (p: P) => {
    const c = h("indigo");
    return (
      <Svg {...p}>
        <rect x="3.5" y="6" width="12" height="12" rx="3" fill={c.f} stroke={c.s} />
        <path d="M14 4.5c3.6.4 6 3 6 6.5 0 2-.8 3.6-2.2 4.8" stroke={c.s} />
        <path d="M17.5 13.2v3.2h3.2" stroke={c.s} />
        <path d="M7 11h5M7 14h3" stroke={c.s} opacity=".6" />
      </Svg>
    );
  },
  hourglass: (p: P) => {
    const c = h("butter");
    return (
      <Svg {...p}>
        <path d="M7 3.5h10M7 20.5h10" stroke={c.s} />
        <path d="M8 3.5c0 4.5 4 5.5 4 8.5s-4 4-4 8.5h8c0-4.5-4-5.5-4-8.5s4-4 4-8.5z" fill={c.f} stroke={c.s} />
        <path d="M10 18.5h4" stroke={c.s} strokeWidth={2.2} />
      </Svg>
    );
  },
  star: (p: P) => {
    const c = h("butter");
    return (
      <Svg {...p}>
        <path d="M12 3.6l2.5 5.2 5.7.8-4.1 4 1 5.7L12 16.6l-5.1 2.7 1-5.7-4.1-4 5.7-.8z" fill={c.f} stroke={c.s} />
      </Svg>
    );
  },
  badge: (p: P) => {
    const c = h("teal");
    return (
      <Svg {...p}>
        <path d="M12 3l2.2 1.6 2.7-.2.8 2.6 2.3 1.5-.9 2.5.9 2.6-2.3 1.4-.8 2.6-2.7-.2L12 19l-2.2-1.6-2.7.2-.8-2.6L4 13.6l.9-2.6L4 8.5 6.3 7l.8-2.6 2.7.2z" fill={c.f} stroke={c.s} />
        <path d="M8.8 11.3l2.2 2.2 4.2-4.2" stroke={c.s} strokeWidth={1.9} />
      </Svg>
    );
  },
  cross: (p: P) => {
    const c = h("rose");
    return (
      <Svg {...p}>
        <circle cx="12" cy="12" r="8.8" fill={c.f} stroke={c.s} />
        <path d="M9 9l6 6M15 9l-6 6" stroke={c.s} strokeWidth={1.9} />
      </Svg>
    );
  },
  trash: (p: P) => {
    const c = h("rose");
    return (
      <Svg {...p}>
        <path d="M6 7.5h12l-1 12a2 2 0 0 1-2 1.8H9a2 2 0 0 1-2-1.8z" fill={c.f} stroke={c.s} />
        <path d="M4 7.5h16M9.5 7.5V5.2a1.5 1.5 0 0 1 1.5-1.5h2a1.5 1.5 0 0 1 1.5 1.5v2.3M10.3 11.5v6M13.7 11.5v6" stroke={c.s} />
      </Svg>
    );
  },
  plus: (p: P) => {
    const c = h("lilac");
    return (
      <Svg {...p}>
        <rect x="3.5" y="3.5" width="17" height="17" rx="5.5" fill={c.f} stroke={c.s} />
        <path d="M12 8v8M8 12h8" stroke={c.s} strokeWidth={1.9} />
      </Svg>
    );
  },
  edit: (p: P) => {
    const c = h("slate");
    return (
      <Svg {...p}>
        <rect x="3.5" y="4.5" width="13" height="15.5" rx="3" fill={c.f} stroke={c.s} />
        <path d="M7 9h6M7 12.5h4" stroke={c.s} />
        <path d="M18.4 9.6a1.6 1.6 0 0 1 2.3 2.3l-6 6-3 .7.7-3z" fill="#fff" stroke={c.s} />
      </Svg>
    );
  },
  reopen: (p: P) => {
    const c = h("peach");
    return (
      <Svg {...p}>
        <circle cx="12" cy="12" r="8.8" fill={c.f} stroke={c.s} />
        <path d="M15.8 9.2A4.6 4.6 0 1 0 16.6 13" stroke={c.s} />
        <path d="M16.4 6.3v3.1h-3.1" stroke={c.s} />
      </Svg>
    );
  },
  undo: (p: P) => {
    const c = h("slate");
    return (
      <Svg {...p}>
        <rect x="3.5" y="3.5" width="17" height="17" rx="5.5" fill={c.f} stroke={c.s} />
        <path d="M9.5 8.5 7 11l2.5 2.5" stroke={c.s} />
        <path d="M7 11h6.5a3.3 3.3 0 0 1 0 6.6H11" stroke={c.s} />
      </Svg>
    );
  },
  mail: (p: P) => {
    const c = h("lilac");
    return (
      <Svg {...p}>
        <rect x="3" y="5.5" width="18" height="13.5" rx="3.2" fill={c.f} stroke={c.s} />
        <path d="M3.8 7.2 12 13l8.2-5.8" stroke={c.s} />
        <path d="M19 2.6c.3 1.3.9 1.9 2.2 2.2-1.3.3-1.9.9-2.2 2.2-.3-1.3-.9-1.9-2.2-2.2 1.3-.3 1.9-.9 2.2-2.2z" fill="#e3a92b" stroke="none" />
      </Svg>
    );
  },
  balloon: (p: P) => {
    const c = h("teal");
    return (
      <Svg {...p}>
        <path d="M12 16c-3.6 0-6-3.1-6-6.6a6 6 0 0 1 12 0C18 12.9 15.6 16 12 16z" fill={c.f} stroke={c.s} />
        <path d="M11 16h2l-.5 1.4h-1zM12 17.4c0 1.4-1.5 1.6-1.5 3.1" stroke={c.s} />
        <path d="M9 8.2a3 3 0 0 1 2.2-2.2" stroke="#fff" strokeWidth={1.8} />
      </Svg>
    );
  },
  warn: (p: P) => {
    const c = h("butter");
    return (
      <Svg {...p}>
        <path d="M10.3 4.4a2 2 0 0 1 3.4 0l7 12.2a2 2 0 0 1-1.7 3H5a2 2 0 0 1-1.7-3z" fill={c.f} stroke={c.s} />
        <path d="M12 9.5v4" stroke={c.s} strokeWidth={1.9} />
        <circle cx="12" cy="16.6" r="1" fill={c.s} stroke="none" />
      </Svg>
    );
  },
  briefcase: (p: P) => {
    const c = h("indigo");
    return (
      <Svg {...p}>
        <rect x="3.2" y="7.2" width="17.6" height="12.3" rx="3" fill={c.f} stroke={c.s} />
        <path d="M9 7.2V5.8A1.6 1.6 0 0 1 10.6 4.2h2.8A1.6 1.6 0 0 1 15 5.8v1.4" stroke={c.s} />
        <path d="M3.2 12.2c5.6 2.2 12 2.2 17.6 0" stroke={c.s} />
        <rect x="10.6" y="11.8" width="2.8" height="2.6" rx=".8" fill="#fff" stroke={c.s} />
      </Svg>
    );
  },
  heart: (p: P) => {
    const c = h("rose");
    return (
      <Svg {...p}>
        <path d="M12 19.6s-7.6-4.5-7.6-10a4.2 4.2 0 0 1 7.6-2.5 4.2 4.2 0 0 1 7.6 2.5c0 5.5-7.6 10-7.6 10z" fill={c.f} stroke={c.s} />
        <path d="M7.6 11.2h2.2l1.1-2 1.8 4 1.1-2h2.6" stroke={c.s} />
      </Svg>
    );
  },
  ball: (p: P) => {
    const c = h("peach");
    return (
      <Svg {...p}>
        <circle cx="12" cy="12" r="8.2" fill={c.f} stroke={c.s} />
        <path d="M5.2 8.2c3.6 1.2 6.4 4.4 7.2 11.9M18.8 8.2c-3.6 1.2-6.2 4.6-6.8 11.9M3.9 12.8h16.2" stroke={c.s} opacity=".8" />
      </Svg>
    );
  },
  plane: (p: P) => {
    const c = h("sky");
    return (
      <Svg {...p}>
        <path d="M20.4 3.6c.9.9.4 2.6-.6 3.6l-3.3 3.3 1.9 8.1-1.7 1.7-3.6-6.6-3.3 3.3.4 2.7-1.3 1.3-1.8-3.6-3.6-1.8 1.3-1.3 2.7.4 3.3-3.3-6.6-3.6 1.7-1.7 8.1 1.9 3.3-3.3c1-1 2.7-1.5 3.6-.6z" fill={c.f} stroke={c.s} />
      </Svg>
    );
  },
  ticket: (p: P) => {
    const c = h("lilac");
    return (
      <Svg {...p}>
        <path d="M3.5 7.9a2.4 2.4 0 0 1 2.4-2.4h12.2a2.4 2.4 0 0 1 2.4 2.4v.6a2 2 0 0 0 0 4v3.6a2.4 2.4 0 0 1-2.4 2.4H5.9a2.4 2.4 0 0 1-2.4-2.4v-3.6a2 2 0 0 0 0-4z" fill={c.f} stroke={c.s} />
        <path d="M14.5 6v12" stroke={c.s} strokeDasharray="1.6 1.8" />
        <path d="M7.4 10.3l1 1 1.9-2" stroke={c.s} />
      </Svg>
    );
  },
  home: (p: P) => {
    const c = h("mint");
    return (
      <Svg {...p}>
        <path d="M4 10.6 12 4l8 6.6v7.9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z" fill={c.f} stroke={c.s} />
        <path d="M9.8 20.5v-5a1.4 1.4 0 0 1 1.4-1.4h1.6a1.4 1.4 0 0 1 1.4 1.4v5" stroke={c.s} />
      </Svg>
    );
  },
  doc: (p: P) => {
    const c = h("slate");
    return (
      <Svg {...p}>
        <path d="M6.5 3.5h7.6l4.4 4.4v10.6a2 2 0 0 1-2 2h-10a2 2 0 0 1-2-2v-13a2 2 0 0 1 2-2z" fill={c.f} stroke={c.s} />
        <path d="M14 3.6v4.4h4.4M8 12h8M8 15.4h5.4" stroke={c.s} />
      </Svg>
    );
  },
  cloud: (p: P) => {
    const c = h("slate");
    return (
      <Svg {...p}>
        <path d="M7 18.5a4 4 0 0 1-.6-7.96A5.5 5.5 0 0 1 17 9.2a4.2 4.2 0 0 1 .6 9.3z" fill={c.f} stroke={c.s} />
        <path d="M8.6 12.2a3.4 3.4 0 0 1 3-2" stroke="#fff" strokeWidth={1.8} />
      </Svg>
    );
  },
  cloudSun: (p: P) => {
    const s = h("butter");
    const c = h("slate");
    return (
      <Svg {...p}>
        <circle cx="9" cy="8.5" r="3.6" fill={s.f} stroke={s.s} />
        <path d="M9 2.4v1.4M3 8.5h1.4M4.8 4.3l1 1M13.2 4.3l-1 1" stroke={s.s} />
        <path d="M9 20.5a3.6 3.6 0 0 1-.5-7.16A4.9 4.9 0 0 1 17.9 12a3.8 3.8 0 0 1 .5 8.5z" fill="#fff" stroke={c.s} />
      </Svg>
    );
  },
  cloudMoon: (p: P) => {
    const m = h("indigo");
    const c = h("slate");
    return (
      <Svg {...p}>
        <path d="M13.6 9.6A5 5 0 1 1 8.4 3.2a4 4 0 0 0 5.2 6.4z" fill={m.f} stroke={m.s} />
        <path d="M9 20.5a3.6 3.6 0 0 1-.5-7.16A4.9 4.9 0 0 1 17.9 12a3.8 3.8 0 0 1 .5 8.5z" fill="#fff" stroke={c.s} />
      </Svg>
    );
  },
  rain: (p: P) => {
    const c = h("sky");
    return (
      <Svg {...p}>
        <path d="M7 14.5a3.8 3.8 0 0 1-.6-7.56A5.2 5.2 0 0 1 16.4 5.8a4 4 0 0 1 .6 8.7z" fill={c.f} stroke={c.s} />
        <path d="M8 17l-1 2.6M12 17l-1 2.6M16 17l-1 2.6" stroke={c.s} strokeWidth={1.9} />
      </Svg>
    );
  },
  snow: (p: P) => {
    const c = h("indigo");
    return (
      <Svg {...p}>
        <path d="M7 14.5a3.8 3.8 0 0 1-.6-7.56A5.2 5.2 0 0 1 16.4 5.8a4 4 0 0 1 .6 8.7z" fill={c.f} stroke={c.s} />
        <circle cx="8" cy="18" r="1.1" fill={c.s} />
        <circle cx="12" cy="19.5" r="1.1" fill={c.s} />
        <circle cx="16" cy="18" r="1.1" fill={c.s} />
      </Svg>
    );
  },
  storm: (p: P) => {
    const c = h("violet");
    const b = h("butter");
    return (
      <Svg {...p}>
        <path d="M7 14.5a3.8 3.8 0 0 1-.6-7.56A5.2 5.2 0 0 1 16.4 5.8a4 4 0 0 1 .6 8.7z" fill={c.f} stroke={c.s} />
        <path d="M12.6 13.5l-2.4 4h3l-1.8 4" fill="none" stroke={b.s} strokeWidth={1.9} />
      </Svg>
    );
  },
  fog: (p: P) => {
    const c = h("slate");
    return (
      <Svg {...p}>
        <path d="M7 12.5a3.6 3.6 0 0 1-.5-7.16A4.9 4.9 0 0 1 16 4.2a3.8 3.8 0 0 1 .8 8.3z" fill={c.f} stroke={c.s} />
        <path d="M4 15.5h16M6 18.5h12M8 21h8" stroke={c.s} />
      </Svg>
    );
  },
  runner: (p: P) => {
    const c = h("peach");
    return (
      <Svg {...p}>
        <circle cx="14.5" cy="4.6" r="2" fill={c.f} stroke={c.s} />
        <path d="M9.5 9.6l3-1.6 2.6 2.2 2.6.6M12.5 8l-1.4 5 3.2 2.4-1 4.8M11.1 13l-2.6 3.4-3.4-.6" stroke={c.s} strokeWidth={1.9} />
      </Svg>
    );
  },
  books: (p: P) => {
    const c = h("teal");
    return (
      <Svg {...p}>
        <rect x="4" y="4.5" width="5" height="15.5" rx="1.6" fill={c.f} stroke={c.s} />
        <rect x="9" y="6.5" width="5" height="13.5" rx="1.6" fill="#fff" stroke={c.s} />
        <path d="M15.2 7.6l3.6-1 3 12.8-3.6 1z" fill={c.f} stroke={c.s} />
        <path d="M5.8 8h1.4M10.8 10h1.4" stroke={c.s} />
      </Svg>
    );
  },
  dumbbell: (p: P) => {
    const c = h("lilac");
    return (
      <Svg {...p}>
        <rect x="2.6" y="8.6" width="3.4" height="6.8" rx="1.3" fill={c.f} stroke={c.s} />
        <rect x="5.4" y="6.8" width="3.2" height="10.4" rx="1.3" fill={c.f} stroke={c.s} />
        <rect x="15.4" y="6.8" width="3.2" height="10.4" rx="1.3" fill={c.f} stroke={c.s} />
        <rect x="18" y="8.6" width="3.4" height="6.8" rx="1.3" fill={c.f} stroke={c.s} />
        <path d="M8.6 12h6.8" stroke={c.s} strokeWidth={2.2} />
      </Svg>
    );
  },
  bike: (p: P) => {
    const c = h("teal");
    return (
      <Svg {...p}>
        <circle cx="6" cy="15.5" r="3.8" fill={c.f} stroke={c.s} />
        <circle cx="18" cy="15.5" r="3.8" fill={c.f} stroke={c.s} />
        <path d="M6 15.5l3.6-6.3h6.2L18 15.5M9.6 9.2l3 6.3 3.2-6.3M8.4 6.6h3M15.8 9.2l-.9-2.8h2.3" stroke={c.s} />
      </Svg>
    );
  },
} as const;

/** The app mark (same art as the home-screen icon). */
export function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className ?? "h-9 w-9"} aria-hidden>
      <defs>
        <linearGradient id="logo-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#f08a5d" />
          <stop offset=".55" stopColor="#c2553d" />
          <stop offset="1" stopColor="#7a2e3b" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="16" fill="url(#logo-g)" />
      <circle cx="47.5" cy="16.5" r="6" fill="#ffd36e" />
      <path d="M32 15.5 50.8 30.8q1 .8 1 2.1v14.6q0 3.3-3.3 3.3h-33q-3.3 0-3.3-3.3V32.9q0-1.3 1-2.1Z" fill="#fff" />
      <path d="M32 46.4c-3.8-2.9-7.3-5.8-7.3-9.2 0-2.2 1.8-3.9 3.9-3.9 1.5 0 2.7.8 3.4 2 .7-1.2 1.9-2 3.4-2 2.1 0 3.9 1.7 3.9 3.9 0 3.4-3.5 6.3-7.3 9.2Z" fill="#c2553d" />
    </svg>
  );
}

const LINE_MARKERS: [string, IconName][] = [
  ["📅", "calendar"],
  ["📚", "books"],
  ["⚠️", "warn"],
];

/** A feedback/history text line; a leading 📅 / 📚 / ⚠️ marker becomes the matching pastel icon. */
export function RichLine({ text }: { text: string }) {
  const lead = text.match(/^\s*/)?.[0] ?? "";
  const body = text.slice(lead.length);
  const hit = LINE_MARKERS.find(([m]) => body.startsWith(m));
  if (!hit) return <>{text}</>;
  return (
    <span className="inline-flex items-start gap-1.5" style={{ paddingLeft: lead.length ? "1rem" : undefined }}>
      <Icon name={hit[1]} className="mt-px h-4 w-4 shrink-0" />
      <span>{body.slice(hit[0].length).trimStart()}</span>
    </span>
  );
}

export type IconName = keyof typeof Icons;

export function Icon({ name, className, title }: { name: IconName; className?: string; title?: string }) {
  const C = Icons[name];
  return <C className={className} title={title} />;
}
