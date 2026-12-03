import { flushSync } from 'react-dom';
import { motionReduced } from '../components/ModeSwitch';

type Prop = 'height' | 'gridTemplateRows' | 'gridTemplateColumns';

/**
 * Folds or unfolds something smoothly: reads the sizes before the change, applies it at once, reads them after, and
 * plays the difference back over a moment. Track lists in px interpolate, so a grid row or column glides too.
 * Reduced motion just applies the change.
 */
export function fold(el: HTMLElement | null | undefined, props: readonly Prop[], change: () => void, duration = 320) {
  if (!el || motionReduced() || typeof el.animate !== 'function') return change();
  const read = () => {
    const cs = getComputedStyle(el);
    return Object.fromEntries(props.map((p) => [p, cs[p]])) as Keyframe;
  };
  // A second click in mid-fold starts from where the first one has got to, not from its end.
  const before = read();
  for (const a of el.getAnimations()) if (a.id === 'fold') a.cancel();
  flushSync(change);
  const after = read();
  if (props.every((p) => before[p] === after[p])) return;
  el.animate(
    [
      { ...before, overflow: 'hidden' },
      { ...after, overflow: 'hidden' },
    ],
    {
      id: 'fold',
      duration,
      easing: 'cubic-bezier(0.4, 0, 0.2, 1)',
    },
  );
}

/**
 * Called after every render of an element whose height depends on its content: when the height changed (a list of
 * leftovers appeared or grew) it glides from the old height instead of jumping, so what sits beside it moves smoothly.
 * Takes the height of the last call and returns the new one; 0 means "not measured, start again next time".
 */
export function glide(el: HTMLElement | null | undefined, last: number): number {
  if (!el) return 0;
  const running = el.getAnimations().find((a) => a.id === 'glide');
  const from = running ? el.offsetHeight : last;
  running?.cancel();
  // A fold in progress owns the height: its numbers are not the element's own.
  if (el.getAnimations().length) return 0;
  const next = el.offsetHeight;
  if (from > 0 && Math.abs(next - from) >= 2 && !motionReduced() && typeof el.animate === 'function') {
    el.animate([{ height: `${from}px` }, { height: `${next}px` }], { id: 'glide', duration: 180, easing: 'ease-out' });
  }
  return next;
}
