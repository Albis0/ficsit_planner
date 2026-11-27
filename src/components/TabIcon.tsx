import { useSyncExternalStore } from 'react';
import type { Plan } from '../store';
import { Icon } from './Icon';

const base = import.meta.env.BASE_URL;
const KEY = 'ficsit-own-icons';

// Pictures the player uploaded: kept in this browser only, by id, as small data URLs. Never in a backup or a link.
let own: Record<string, string> = read();
const listeners = new Set<() => void>();

function read(): Record<string, string> {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return v && typeof v === 'object' ? v : {};
  } catch {
    return {};
  }
}

export const useOwnIcons = () =>
  useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    () => own,
  );

/** Shrinks an uploaded picture to 96 px and keeps it; resolves to its icon id ("own:<id>"). */
export async function addOwnIcon(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 96;
  const k = Math.min(96 / bitmap.width, 96 / bitmap.height);
  const w = bitmap.width * k;
  const h = bitmap.height * k;
  canvas.getContext('2d')?.drawImage(bitmap, (96 - w) / 2, (96 - h) / 2, w, h);
  const url = canvas.toDataURL('image/webp', 0.85);
  const id = Math.random().toString(36).slice(2, 10);
  own = { ...own, [id]: url };
  localStorage.setItem(KEY, JSON.stringify(own));
  for (const fn of listeners) fn();
  return `own:${id}`;
}

/** What a factory makes first: the picture its tab shows until one is picked. */
export function madeIcon(plan: Plan): string {
  const out = plan.floor === 'manual' ? plan.model?.nodes.find((n) => n.k === 'out' && n.tag !== 'spare' && n.item) : undefined;
  return plan.targets[0]?.item ?? (out?.k === 'out' ? out.item : undefined) ?? 'Desc_IronPlate_C';
}

/** A tab's picture: a game icon, a foundation pattern or the player's own upload. */
export function TabIcon({ icon, size = 30 }: { icon: string; size?: number }) {
  const mine = useOwnIcons();
  if (icon.startsWith('pattern:') || icon.startsWith('own:')) {
    const src = icon.startsWith('own:') ? mine[icon.slice(4)] : `${base}icons/patterns/${icon.slice(8)}.webp`;
    if (!src) return <Icon id="Desc_IronPlate_C" size={size} />;
    return <img className="icon" src={src} width={size} height={size} alt="" draggable={false} />;
  }
  return <Icon id={icon} size={size} />;
}
