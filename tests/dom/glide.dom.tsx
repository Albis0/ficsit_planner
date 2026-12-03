import { describe, expect, test } from 'bun:test';

import { glide } from '../../src/lib/fold';
import { useStore } from '../../src/store';

/** An element that only knows what glide asks of it: its height, its animations and animate(). */
function fake(height: number) {
  const running: { id: string; cancel: () => void }[] = [];
  const played: Keyframe[][] = [];
  const el = {
    offsetHeight: height,
    getAnimations: () => running.slice(),
    animate: (frames: Keyframe[], opts: { id: string }) => {
      played.push(frames);
      const a = { id: opts.id, cancel: () => running.splice(running.indexOf(a), 1) };
      running.push(a);
      return a;
    },
  };
  return { el: el as unknown as HTMLElement, set: (h: number) => (el.offsetHeight = h), played, running };
}

describe('glide: a height that changed on its own moves over instead of jumping', () => {
  useStore.getState().set({ settings: { ...useStore.getState().settings, motion: 'full' } });

  test('a changed height plays from the old one to the new one, and a small change or the first look plays nothing', () => {
    const f = fake(100);
    expect(glide(f.el, 0)).toBe(100);
    expect(f.played).toHaveLength(0);
    f.set(101);
    expect(glide(f.el, 100)).toBe(101);
    expect(f.played).toHaveLength(0);
    f.set(160);
    expect(glide(f.el, 101)).toBe(160);
    expect(f.played).toEqual([[{ height: '101px' }, { height: '160px' }]]);
  });

  test('a second change in mid-glide starts from where the height is shown, and only one glide runs', () => {
    const f = fake(100);
    f.set(160);
    glide(f.el, 100);
    // Mid-way the element shows 130; its own height is now 90.
    f.set(130);
    expect(glide(f.el, 160)).toBe(130);
    expect(f.running.filter((a) => a.id === 'glide')).toHaveLength(0);
  });

  test('while another animation (a fold) owns the height, nothing glides and the next call starts afresh', () => {
    const f = fake(100);
    f.el.animate([{ height: '100px' }, { height: '40px' }], { id: 'fold' });
    f.set(60);
    expect(glide(f.el, 100)).toBe(0);
    expect(f.played).toHaveLength(1);
  });
});
