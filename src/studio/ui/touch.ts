/**
 * For surfaces that take swipes themselves (`touch-action: none`), as a `touchmove` listener that
 * is not passive. Without it the browser thinks the page still glides after a quick flick, and
 * spends the visitor's next tap on stopping it: the card they tap does not open.
 */
export function ownSwipe(e: Event): void {
  if (e.cancelable) e.preventDefault();
}
