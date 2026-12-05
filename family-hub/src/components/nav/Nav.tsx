"use client";

import Link, { useLinkStatus } from "next/link";
import { Logo } from "@/components/icons/pastel";
import { usePathname } from "next/navigation";
import {
  History,
  CalendarDays,
  Footprints,
  GraduationCap,
  Inbox,
  ListChecks,
  Menu,
  Newspaper,
  NotebookPen,
  PiggyBank,
  Receipt,
  Settings,
  Sun,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import { cx } from "@/lib/ui";

export const NAV = [
  { href: "/", label: "Ma", icon: Sun },
  { href: "/napi", label: "Napi összefoglaló", icon: Newspaper },
  { href: "/iskola", label: "Iskola", icon: GraduationCap },
  { href: "/szamonkeresek", label: "Számonkérések", icon: NotebookPen },
  { href: "/teendok", label: "Teendők", icon: ListChecks },
  { href: "/naptar", label: "Naptár", icon: CalendarDays },
  { href: "/edzes", label: "Edzésterv", icon: Footprints },
  { href: "/befizetesek", label: "Befizetések", icon: PiggyBank },
  { href: "/szamlak", label: "Számlák", icon: Receipt },
  { href: "/atnezendo", label: "Átnézendő", icon: Inbox, badgeKey: "review" as const },
  { href: "/elozmenyek", label: "Előzmények", icon: History },
  { href: "/beallitasok", label: "Beállítások", icon: Settings },
];

const MOBILE = ["/", "/iskola", "/teendok", "/befizetesek"];
/** The tab bar's "Több" button opens the drawer that lives in MobileNav. */
const OPEN_MENU = "familyhub:open-menu";

function isActive(path: string, href: string) {
  return href === "/" ? path === "/" : path.startsWith(href);
}

export function Sidebar({ reviewCount, kids, user }: { reviewCount: number; kids: { id: string; name: string; dot: string }[]; user: { name: string; email: string } }) {
  const path = usePathname();
  return (
    <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col border-r glass-bar px-4 py-6 lg:flex">
      <Link href="/" className="mb-8 flex items-center gap-2.5 px-2">
        <Logo className="h-9 w-9 shrink-0 drop-shadow-sm" />
        <span className="font-display text-xl font-semibold leading-none text-ink">
          Családi <span className="italic text-accent">Hub</span>
        </span>
      </Link>
      <nav className="soft-scroll -mx-1 flex-1 space-y-0.5 overflow-y-auto px-1">
        {NAV.map((n) => {
          const active = isActive(path, n.href);
          const Icon = n.icon;
          return (
            <Link
              key={n.href}
              href={n.href}
              className={cx(
                "flex items-center gap-3 rounded-xl px-3 py-2 text-[14px] font-medium transition-colors",
                active ? "bg-ink text-surface shadow-sm" : "text-ink-2 hover:bg-surface-2 hover:text-ink",
              )}
            >
              <Icon className="h-[18px] w-[18px]" strokeWidth={active ? 2.2 : 1.8} />
              <span className="flex-1">{n.label}</span>
              {n.badgeKey === "review" && reviewCount > 0 && (
                <span className={cx("rounded-full px-1.5 text-[11px] font-bold", active ? "bg-surface text-ink" : "bg-accent text-white")}>{reviewCount}</span>
              )}
            </Link>
          );
        })}
      </nav>
      {kids.length > 0 && (
        <div className="mt-4 rounded-2xl bg-surface-2 p-3">
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted">Gyerekek</p>
          <div className="flex flex-col gap-1.5">
            {kids.map((k) => (
              <Link key={k.id} href={`/iskola?kid=${k.id}`} className="flex items-center gap-2 text-sm text-ink-2 hover:text-ink">
                <span className={cx("h-2.5 w-2.5 rounded-full", k.dot)} />
                {k.name}
              </Link>
            ))}
          </div>
        </div>
      )}
      <div className="mt-4 flex items-center gap-2 px-2">
        <div className="grid h-8 w-8 place-items-center rounded-full bg-accent-soft text-sm font-semibold text-accent">{user.name.slice(0, 1)}</div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-ink">{user.name}</p>
          <p className="truncate text-[11px] text-muted">{user.email}</p>
        </div>
        <form action="/api/auth/logout" method="post">
          <button className="rounded-lg px-2 py-1 text-xs text-muted hover:bg-surface-2 hover:text-ink" title="Kijelentkezés">
            Ki
          </button>
        </form>
      </div>
    </aside>
  );
}

export function MobileNav({ reviewCount }: { reviewCount: number }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const onOpen = () => setOpen(true);
    window.addEventListener(OPEN_MENU, onOpen);
    return () => window.removeEventListener(OPEN_MENU, onOpen);
  }, []);
  return (
    <>
      <header className="sticky top-0 z-40 flex items-center justify-between border-b glass-bar px-4 py-3 lg:hidden">
        <Link href="/" className="flex items-center gap-2">
          <Logo className="h-8 w-8 shrink-0" />
          <span className="font-display text-lg font-semibold">
            Családi <span className="italic text-accent">Hub</span>
          </span>
        </Link>
        <button onClick={() => setOpen(true)} className="relative -mr-1.5 grid h-11 w-11 touch-manipulation place-items-center rounded-full text-ink-2 hover:bg-surface" aria-label="Menü">
          <Menu className="h-5 w-5" />
          {reviewCount > 0 && <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-accent" />}
        </button>
      </header>
      {open && (
        <div className="fixed inset-0 z-50 bg-stone-900/20 backdrop-blur-[2px] lg:hidden" onClick={() => setOpen(false)}>
          <div className="glass-bar absolute right-0 top-0 h-full w-72 border-l p-4 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="mb-4 flex justify-end">
              <button onClick={() => setOpen(false)} className="rounded-full p-2 hover:bg-surface-2" aria-label="Bezárás">
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="space-y-1">
              {NAV.map((n) => {
                const Icon = n.icon;
                return (
                  <Link
                    key={n.href}
                    href={n.href}
                    onClick={() => setOpen(false)}
                    className={cx("flex items-center gap-3 rounded-xl px-3 py-2.5 text-[15px]", isActive(path, n.href) ? "bg-ink text-surface" : "text-ink-2")}
                  >
                    <Icon className="h-5 w-5" />
                    <span className="flex-1">{n.label}</span>
                    {n.badgeKey === "review" && reviewCount > 0 && <span className="rounded-full bg-accent px-1.5 text-[11px] font-bold text-white">{reviewCount}</span>}
                  </Link>
                );
              })}
            </nav>
            <form action="/api/auth/logout" method="post" className="mt-6 border-t border-line pt-4">
              <button className="w-full rounded-xl px-3 py-2 text-left text-sm text-muted hover:bg-surface-2">Kijelentkezés</button>
            </form>
          </div>
        </div>
      )}
    </>
  );
}

function TabPending() {
  // shows only while this link's navigation is in flight
  const { pending } = useLinkStatus();
  return <span aria-hidden className={cx("absolute right-1/2 top-1.5 h-1.5 w-1.5 translate-x-[14px] rounded-full bg-accent transition-opacity", pending ? "animate-pulse opacity-100" : "opacity-0")} />;
}

/**
 * Bottom tab bar on phones. Edge to edge with no dead zones: every pixel (including the corners
 * and the home-indicator strip) belongs to a tab. The highlight slides to a tab the moment it is
 * tapped, before the page arrives, so a tap never feels ignored. Sticky at the end of the page
 * column rather than position:fixed – iOS home-screen apps can strand fixed bars mid-screen.
 */
export function MobileTabBar() {
  const path = usePathname();
  const tabs = NAV.filter((n) => MOBILE.includes(n.href));
  const [tapped, setTapped] = useState<string | null>(null);
  const [seenPath, setSeenPath] = useState(path);
  if (seenPath !== path) {
    // the route changed: the real path is the truth again
    setSeenPath(path);
    setTapped(null);
  }
  const current = tapped ?? tabs.find((t) => isActive(path, t.href))?.href ?? "more";
  const index = current === "more" ? tabs.length : tabs.findIndex((t) => t.href === current);
  const cell = "relative z-10 flex min-h-[62px] touch-manipulation select-none flex-col items-center justify-start gap-1 pt-2.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] text-[11px] font-semibold [-webkit-tap-highlight-color:transparent] focus-visible:outline-offset-[-4px]";

  return (
    <nav aria-label="Fő menü" className="sticky bottom-0 z-40 border-t glass-bar lg:hidden">
      <div className="relative grid grid-cols-5">
        {/* sliding highlight – one cell wide, moved by whole cells */}
        <span aria-hidden className="pointer-events-none absolute left-0 top-1.5 h-[50px] w-1/5 transition-transform duration-500 ease-[cubic-bezier(0.22,1.2,0.36,1)]" style={{ transform: `translateX(${index * 100}%)` }}>
          <span className="absolute inset-x-2 inset-y-0 rounded-[18px] bg-white/85 shadow-[0_8px_20px_-10px_rgba(80,60,140,0.55)] ring-1 ring-white" />
        </span>
        {tabs.map((n) => {
          const Icon = n.icon;
          const active = current === n.href;
          return (
            <Link key={n.href} href={n.href} onClick={() => setTapped(n.href)} aria-current={active ? "page" : undefined} className={cx(cell, active ? "text-accent" : "text-muted")}>
              <Icon className={cx("h-[22px] w-[22px] transition-transform duration-300", active && "tab-pop")} strokeWidth={active ? 2.3 : 1.8} />
              <span className="max-w-full truncate px-0.5">{n.label === "Befizetések" ? "Pénz" : n.label}</span>
              <TabPending />
            </Link>
          );
        })}
        <button type="button" onClick={() => window.dispatchEvent(new Event(OPEN_MENU))} className={cx(cell, current === "more" ? "text-accent" : "text-muted")}>
          <Menu className={cx("h-[22px] w-[22px]", current === "more" && "tab-pop")} strokeWidth={current === "more" ? 2.3 : 1.8} />
          <span>Több</span>
        </button>
      </div>
    </nav>
  );
}
