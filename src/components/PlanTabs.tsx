import { useState } from 'react';
import { useT } from '../lib/i18n';
import { copyTab } from '../lib/share';
import { useStore } from '../store';
import { Glyph } from './Glyph';

/** The tabs on screen: factories in the factory planner, power plants in the power planner. */
function useTabs() {
  const { t } = useT();
  const power = useStore((s) => s.mode === 'power');
  const plans = useStore((s) => s.plans);
  const plants = useStore((s) => s.power);
  const active = useStore((s) => (power ? s.activePower : s.active));
  const set = useStore((s) => s.set);
  const store = useStore.getState;
  // Closing a tab takes one click, like a browser's; the toast after it offers Undo instead of asking first.
  // "Factory 3" for the third tab, or the next number that's free once some were closed or renamed.
  const nextName = (base: string, names: string[]) => {
    let n = names.length + 1;
    while (names.includes(`${base} ${n}`)) n++;
    return `${base} ${n}`;
  };
  const closing = (remove: (id: string) => void) => (id: string) => {
    const s = store();
    const name = (power ? s.power : s.plans).find((p) => p.id === id)?.name ?? '';
    const before = { plans: s.plans, power: s.power, active: s.active, activePower: s.activePower };
    remove(id);
    set({ closed: { name, before } });
  };
  return power
    ? {
        power,
        list: plants.map((p) => ({ id: p.id, name: p.name, icon: p.plants[0]?.generator, manual: undefined as boolean | undefined })),
        active,
        select: (id: string) => set({ activePower: id, inspect: undefined }),
        add: (_manual?: boolean) => {
          set({ overview: undefined });
          store().addPowerPlan(
            nextName(
              t('plantName'),
              plants.map((p) => p.name),
            ),
          );
        },
        duplicate: (id: string) => store().duplicatePowerPlan(id),
        remove: closing((id) => store().removePowerPlan(id)),
        rename: (id: string, name: string) => store().renamePowerPlan(id, name),
        label: t('plantName'),
        addLabel: t('newPlant'),
      }
    : {
        power,
        list: plans.map((p) => ({ id: p.id, name: p.name, icon: undefined as string | undefined, manual: p.floor === 'manual' })),
        active,
        select: (id: string) => set({ active: id, inspect: undefined }),
        add: (manual?: boolean) => {
          set({ overview: undefined });
          store().addPlan(
            nextName(
              t('planName'),
              plans.map((p) => p.name),
            ),
            manual,
          );
        },
        duplicate: (id: string) => store().duplicatePlan(id),
        remove: closing((id) => store().removePlan(id)),
        rename: (id: string, name: string) => store().renamePlan(id, name),
        label: t('planName'),
        addLabel: t('newPlan'),
      };
}

/** Rename, duplicate and delete for the tab on screen; a deleted tab can be brought back from the toast. */
export function PlanActions({ onDone }: { onDone?: () => void }) {
  const { t } = useT();
  const tabs = useTabs();
  const [copied, setCopied] = useState<'copied' | 'failed'>();
  const set = useStore((s) => s.set);
  const active = tabs.active;

  return (
    <>
      <button
        type="button"
        className="menu-item"
        onClick={() => {
          set({ renaming: active });
          onDone?.();
        }}
      >
        <Glyph name="rename" size={18} />
        {t('rename')}
      </button>
      <button
        type="button"
        className="menu-item"
        onClick={() => {
          tabs.duplicate(active);
          onDone?.();
        }}
      >
        <Glyph name="copy" size={18} />
        {t('duplicate')}
      </button>
      <button
        type="button"
        className="menu-item copy-factory"
        title={t('copyFactoryHint')}
        onClick={async () => {
          setCopied(await copyTab());
          // The row says what happened for a moment, then the menu goes.
          setTimeout(() => {
            setCopied(undefined);
            onDone?.();
          }, 900);
        }}
      >
        <Glyph name={copied === 'copied' ? 'check' : 'share'} size={18} />
        {copied === 'copied' ? t('linkCopied') : copied === 'failed' ? t('shareFailed') : t('copyFactory')}
      </button>
      <button
        type="button"
        className="menu-item delete"
        onClick={() => {
          tabs.remove(active);
          onDone?.();
        }}
      >
        <Glyph name="trash" size={18} />
        {t('deletePlan')}
      </button>
    </>
  );
}
