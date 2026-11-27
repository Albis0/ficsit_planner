import { useEffect, useMemo, useRef, useState } from 'react';
import codexIcons from '../data/codex-icons.json';
import manifest from '../data/icon-manifest.json';
import patterns from '../data/pattern-icons.json';
import { data } from '../lib/data';
import { useT } from '../lib/i18n';
import { useStore } from '../store';
import { nextName } from './TabBar';
import { addOwnIcon, TabIcon, useOwnIcons } from './TabIcon';

type Group = 'items' | 'buildings' | 'patterns' | 'own';
interface Pick {
  icon: string;
  name: string;
}

const hasIcon = (id: string) => id in manifest || id in codexIcons;
// "Arrows__IconDesc_UTurnArrow" reads as "U Turn Arrow".
const patternName = (p: string) => p.replace(/^.*IconDesc_/, '').replace(/([a-z])([A-Z0-9])/g, '$1 $2');

function groups(): Record<Exclude<Group, 'own'>, Pick[]> {
  const items = Object.values(data.items)
    .filter((i) => hasIcon(i.id))
    .map((i) => ({ icon: i.id, name: i.name }));
  const seen = new Set<string>();
  const buildings = [...Object.values(data.machines), ...data.extractors, ...data.generators, ...data.stations, ...data.vehicles]
    .filter((b) => hasIcon(b.id) && !seen.has(b.id) && seen.add(b.id))
    .map((b) => ({ icon: b.id, name: b.name }));
  return { items, buildings, patterns: patterns.map((p) => ({ icon: `pattern:${p}`, name: patternName(p) })) };
}

/**
 * New factory: a screen that rolls down from the top bar, with the name, Auto or Manual, and the tab's picture.
 * Given a factory (`iconOf`), the same screen changes that factory's name and picture; its kind stays as it is.
 */
export function NewTabSheet({ iconOf, onClose }: { iconOf?: string; onClose: () => void }) {
  const { t } = useT();
  const plan = useStore((s) => (iconOf ? s.plans.find((p) => p.id === iconOf) : undefined));
  const [name, setName] = useState(plan?.name ?? '');
  const [manual, setManual] = useState(false);
  const [icon, setIcon] = useState<string | undefined>(plan?.icon);
  const [group, setGroup] = useState<Group>(icon?.startsWith('pattern:') ? 'patterns' : icon?.startsWith('own:') ? 'own' : 'items');
  const [query, setQuery] = useState('');
  const [failed, setFailed] = useState(false);
  const own = useOwnIcons();
  const all = useMemo(groups, []);
  const nameField = useRef<HTMLInputElement>(null);
  const placeholder = useMemo(
    () =>
      nextName(
        t('planName'),
        useStore.getState().plans.map((p) => p.name),
      ),
    [t],
  );

  useEffect(() => {
    nameField.current?.focus();
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [onClose]);

  const lists: Record<Group, Pick[]> = { ...all, own: Object.keys(own).map((id) => ({ icon: `own:${id}`, name: t('iconOwn') })) };
  const q = query.trim().toLowerCase();
  const shown = q ? lists[group].filter((p) => p.name.toLowerCase().includes(q)) : lists[group];

  const done = () => {
    const s = useStore.getState();
    const clean = name.trim();
    if (plan) {
      if (clean && clean !== plan.name) s.renamePlan(plan.id, clean);
      s.setPlanIcon(plan.id, icon);
    } else {
      s.set({ overview: undefined, mode: 'factory' });
      s.addPlan(clean || placeholder, manual, icon);
    }
    onClose();
  };

  return (
    <>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: a click beside the screen closes it, as Cancel and Escape do */}
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: Escape closes it from the keyboard */}
      <div className="new-sheet-shade" onClick={onClose} />
      <section className="new-sheet" aria-label={plan ? plan.name : t('newPlan')}>
        <form
          className="new-sheet-grid"
          onSubmit={(e) => {
            e.preventDefault();
            done();
          }}
        >
          <h2>{plan ? plan.name : t('newPlan')}</h2>
          <label className="sheet-field">
            <span>{t('newFactoryName')}</span>
            <input
              ref={nameField}
              className="sheet-input"
              value={name}
              placeholder={placeholder}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          {!plan && (
            <div className="sheet-field">
              <span>{t('newFactoryKind')}</span>
              <div className="sheet-seg" role="radiogroup" aria-label={t('newFactoryKind')}>
                <button type="button" role="radio" aria-checked={!manual} className={manual ? '' : 'on'} onClick={() => setManual(false)}>
                  {t('kindAuto')}
                </button>
                <button type="button" role="radio" aria-checked={manual} className={manual ? 'on' : ''} onClick={() => setManual(true)}>
                  {t('kindManual')}
                </button>
              </div>
            </div>
          )}
          <label className="sheet-field">
            <span>{t('newFactoryIcon')}</span>
            <input
              className="sheet-input search"
              type="search"
              value={query}
              placeholder={t('searchIcons')}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <div className="sheet-cats" role="tablist" aria-label={t('newFactoryIcon')}>
            {(
              [
                ['items', t('iconItems')],
                ['buildings', t('iconBuildings')],
                ['patterns', t('iconPatterns')],
                ['own', t('iconOwn')],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={group === id}
                className={group === id ? 'on' : ''}
                onClick={() => setGroup(id)}
              >
                {label}
                <i>{lists[id].length}</i>
              </button>
            ))}
          </div>
          <div className={`sheet-icons${group === 'own' ? ' own' : ''}`} role="radiogroup" aria-label={t('newFactoryIcon')}>
            {group === 'own' && (
              <label className="upload">
                <b aria-hidden>+</b>
                <em>{t('iconUpload')}</em>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="sr-only"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    try {
                      setIcon(await addOwnIcon(file));
                      setFailed(false);
                    } catch {
                      setFailed(true);
                    }
                  }}
                />
              </label>
            )}
            {shown.map((p) => (
              <button
                key={p.icon}
                type="button"
                role="radio"
                aria-checked={icon === p.icon}
                aria-label={p.name}
                title={p.name}
                className={`${icon === p.icon ? 'on' : ''}${group === 'patterns' ? ' pat' : ''}`}
                onClick={() => setIcon(icon === p.icon ? undefined : p.icon)}
              >
                <TabIcon icon={p.icon} size={32} />
              </button>
            ))}
          </div>
          {group === 'own' && <p className="sheet-note">{failed ? t('iconOwnFailed') : t('iconOwnNote')}</p>}
          <div className="sheet-actions-row">
            <div className="sheet-actions">
              <button type="button" className="ghost" onClick={onClose}>
                {t('cancel')}
              </button>
              <button type="submit" className="primary">
                {plan ? t('saveTab') : t('createTab')}
              </button>
            </div>
          </div>
        </form>
        <div className="sheet-rod" />
      </section>
    </>
  );
}
