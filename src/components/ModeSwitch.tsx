import { useStore } from '../store';

/** Whether to skip the big transitions: the player's setting first, then the system's. */
export function motionReduced(): boolean {
  const pref = useStore.getState().settings.motion;
  if (pref !== 'system') return pref === 'reduce';
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}
