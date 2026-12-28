// Pointer-lit glass. Every glass surface carries a soft highlight that follows a mouse pointer
// across it (the CSS reads --mx and --my; see .glass::after in hud.css and .lit-glass in
// site.css). One delegated listener for the whole document, at most one update per frame,
// and nothing at all for touch, pens or reduced motion.

const SELECTOR = '.glass, .lit-glass';

export function trackGlass(doc: Document = document): void {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  let raf = 0;
  let last: PointerEvent | null = null;
  const apply = () => {
    raf = 0;
    const e = last;
    if (!e) return;
    const el = (e.target as Element | null)?.closest?.(SELECTOR) as HTMLElement | null;
    if (!el) return;
    const r = el.getBoundingClientRect();
    el.style.setProperty('--mx', `${Math.round(e.clientX - r.left)}px`);
    el.style.setProperty('--my', `${Math.round(e.clientY - r.top)}px`);
  };
  doc.addEventListener(
    'pointermove',
    (e) => {
      if (e.pointerType !== 'mouse') return;
      last = e;
      if (!raf) raf = requestAnimationFrame(apply);
    },
    { passive: true },
  );
}
