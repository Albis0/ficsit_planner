import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { parsePage } from '../lib/codex';
import { useT } from '../lib/i18n';
import { copyTab } from '../lib/share';
import { useStore } from '../store';
import { goCodex } from './codex/route';
import { Glyph, type GlyphName } from './Glyph';
import { motionReduced } from './ModeSwitch';
import { NewTabSheet } from './NewTabSheet';
import { madeIcon, TabIcon } from './TabIcon';

type Kind = 'factory' | 'plant' | 'codex' | 'map' | 'all';
interface Tab {
  kind: Kind;
  id: string;
  name: string;
  icon: string;
  on: boolean;
}

const GLOBAL: Record<'codex' | 'map' | 'all', string> = {
  codex: 'Desc_HardDrive_C',
  map: 'BP_EquipmentDescriptorObjectScanner_C',
  all: 'Build_TradingPost_C',
};

/** "Factory 3" for the third one, or the next number that's free once some were closed or renamed. */
export function nextName(base: string, names: string[]) {
  let n = names.length + 1;
  while (names.includes(`${base} ${n}`)) n++;
  return `${base} ${n}`;
}

/** Everything that can be a tab, in the bar's order, and whether each one is on the bar now. */
function useAllTabs(): { tab: Tab; shown: boolean }[] {
  const { t } = useT();
  const plans = useStore((s) => s.plans);
  const plants = useStore((s) => s.power);
  const mode = useStore((s) => s.mode);
  const overview = useStore((s) => !!s.overview);
  const active = useStore((s) => s.active);
  const activePower = useStore((s) => s.activePower);
  const shut = useStore((s) => s.shut) ?? [];
  const book = mode === 'codex' || mode === 'map';
  const all = overview && !book;
  const out: { tab: Tab; shown: boolean }[] = [];
  for (const p of plans) {
    const on = !all && mode === 'factory' && p.id === active;
    out.push({ tab: { kind: 'factory', id: p.id, name: p.name, icon: p.icon ?? madeIcon(p), on }, shown: on || !shut.includes(p.id) });
  }
  for (const pp of plants) {
    const on = !all && mode === 'power' && pp.id === activePower;
    // A plant with nothing in it yet stays off the bar unless it is the one on screen, as on the All page.
    const shown = on || (!shut.includes(pp.id) && pp.plants.length > 0);
    out.push({ tab: { kind: 'plant', id: pp.id, name: pp.name, icon: pp.plants[0]?.generator ?? 'Build_GeneratorCoal_C', on }, shown });
  }
  for (const k of ['codex', 'map'] as const) {
    const on = mode === k;
    out.push({
      tab: { kind: k, id: k, name: k === 'codex' ? t('codex') : t('mapMode'), icon: GLOBAL[k], on },
      shown: on || !shut.includes(k),
    });
  }
  out.push({ tab: { kind: 'all', id: 'all', name: t('overviewTab'), icon: GLOBAL.all, on: all }, shown: all });
  return out;
}

/** Brings a tab to the front (and back onto the bar), with the planner's short cross-fade when the planner changes. */
function openTab(tab: Pick<Tab, 'kind' | 'id'>) {
  const s = useStore.getState();
  const shut = (s.shut ?? []).filter((x) => x !== tab.id);
  const patch =
    tab.kind === 'factory'
      ? { mode: 'factory' as const, active: tab.id }
      : tab.kind === 'plant'
        ? { mode: 'power' as const, activePower: tab.id }
        : tab.kind === 'all'
          ? { mode: 'factory' as const, overview: true }
          : { mode: tab.kind };
  const apply = () => flushSync(() => s.set({ ...patch, shut, inspect: undefined }));
  if (tab.kind === 'codex' || patch.mode === s.mode || motionReduced() || typeof document.startViewTransition !== 'function')
    return apply();
  document.startViewTransition(apply);
}

/** Takes a tab off the bar; the one on screen hands over to its neighbour. Nothing is deleted. */
function closeTab(tab: Tab, list: Tab[]) {
  const i = list.findIndex((x) => x.kind === tab.kind && x.id === tab.id);
  if (tab.on) {
    const next = list[i - 1] ?? list[i + 1];
    if (next) openTab(next);
  }
  if (tab.kind === 'all') return useStore.getState().set({ overview: undefined });
  const s = useStore.getState();
  s.set({ shut: [...(s.shut ?? []).filter((x) => x !== tab.id), tab.id] });
}

function removeTab(tab: Tab) {
  const s = useStore.getState();
  const before = { plans: s.plans, power: s.power, active: s.active, activePower: s.activePower };
  if (tab.kind === 'plant') s.removePowerPlan(tab.id);
  else s.removePlan(tab.id);
  s.set({ closed: { name: tab.name, before } });
}

function renameTab(tab: Tab) {
  openTab(tab);
  useStore.getState().set({ renaming: tab.id });
}

/** A row of the tab's right-click menu: the glyph sits in a sunk slot. */
function Row({
  glyph,
  label,
  keys,
  danger,
  onPick,
}: {
  glyph: GlyphName;
  label: ReactNode;
  keys?: string;
  danger?: boolean;
  onPick: () => void;
}) {
  return (
    <button type="button" role="menuitem" className={`tab-context-row${danger ? ' danger' : ''}`} onClick={onPick}>
      <i aria-hidden>
        <Glyph name={glyph} size={18} />
      </i>
      {label}
      {keys && <kbd>{keys}</kbd>}
    </button>
  );
}

/** Right click on a tab: its name and picture on a plate, then what can be done with it. */
function TabContext({
  tab,
  at,
  list,
  onClose,
  onIcon,
}: {
  tab: Tab;
  at: { x: number; y: number };
  list: Tab[];
  onClose: () => void;
  onIcon: () => void;
}) {
  const { t } = useT();
  const root = useRef<HTMLDivElement>(null);
  const [copied, setCopied] = useState<'copied' | 'failed'>();
  const planner = tab.kind === 'factory' || tab.kind === 'plant';
  useEffect(() => {
    root.current?.querySelector('button')?.focus();
    const away = (e: Event) => !root.current?.contains(e.target as Node) && onClose();
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('pointerdown', away, true);
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('pointerdown', away, true);
      window.removeEventListener('keydown', key);
    };
  }, [onClose]);
  const pick = (fn: () => void) => () => {
    onClose();
    fn();
  };
  return (
    <div ref={root} className="tab-context" role="menu" aria-label={tab.name} style={{ left: at.x, top: at.y }}>
      <div className="tab-context-head">
        <TabIcon icon={tab.icon} />
        {tab.name}
      </div>
      {planner && <Row glyph="rename" label={t('rename')} keys="F2" onPick={pick(() => renameTab(tab))} />}
      {tab.kind === 'factory' && <Row glyph="picture" label={t('changeIcon')} onPick={pick(onIcon)} />}
      {planner && (
        <Row
          glyph="copy"
          label={t('duplicate')}
          onPick={pick(() =>
            tab.kind === 'plant' ? useStore.getState().duplicatePowerPlan(tab.id) : useStore.getState().duplicatePlan(tab.id),
          )}
        />
      )}
      {planner && (
        <Row
          glyph={copied === 'copied' ? 'check' : 'share'}
          label={copied === 'copied' ? t('linkCopied') : copied === 'failed' ? t('shareFailed') : t('copyFactory')}
          onPick={async () => {
            openTab(tab);
            setCopied(await copyTab());
            // The row says what happened for a moment, then the menu goes.
            setTimeout(onClose, 900);
          }}
        />
      )}
      <span className="tab-context-sep" />
      {list.length > 1 && <Row glyph="close" label={t('closeTab')} onPick={pick(() => closeTab(tab, list))} />}
      {planner && <Row glyph="trash" label={t('deletePlan')} danger onPick={pick(() => removeTab(tab))} />}
    </div>
  );
}

/** The + menu: Codex, Map and All, every factory and power plant, and the two ways to start a new one. */
function AddMenu({
  all,
  left,
  onClose,
  onNew,
}: {
  all: { tab: Tab; shown: boolean }[];
  left: number;
  onClose: () => void;
  onNew: () => void;
}) {
  const { t } = useT();
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const away = (e: Event) => !root.current?.contains(e.target as Node) && !(e.target as Element).closest?.('.tab-add') && onClose();
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('pointerdown', away, true);
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('pointerdown', away, true);
      window.removeEventListener('keydown', key);
    };
  }, [onClose]);
  const plants = useStore((s) => s.power);
  const row = ({ tab, shown }: { tab: Tab; shown: boolean }) => (
    <button
      key={`${tab.kind}:${tab.id}`}
      type="button"
      role="menuitem"
      className="tab-add-row"
      aria-current={tab.on || undefined}
      onClick={() => {
        onClose();
        openTab(tab);
      }}
    >
      <TabIcon icon={tab.icon} />
      <span>{tab.kind === 'all' ? t('allFactories') : tab.name}</span>
      {shown && <span className="tab-add-open">{t('tabOpen')}</span>}
    </button>
  );
  const factories = all.filter((x) => x.tab.kind === 'factory');
  const power = all.filter((x) => x.tab.kind === 'plant' && (x.shown || (plants.find((p) => p.id === x.tab.id)?.plants.length ?? 0) > 0));
  return (
    <div ref={root} className="tab-add-menu" role="menu" aria-label={t('tabList')} style={{ left }}>
      {all.filter((x) => x.tab.kind === 'codex' || x.tab.kind === 'map' || x.tab.kind === 'all').map(row)}
      <span className="tab-add-sep" />
      <span className="tab-add-head">{t('ovFactories')}</span>
      {factories.map(row)}
      {power.length > 0 && <span className="tab-add-head">{t('ovPlants')}</span>}
      {power.map(row)}
      <span className="tab-add-sep" />
      <button
        type="button"
        role="menuitem"
        className="tab-add-row new"
        onClick={() => {
          onClose();
          onNew();
        }}
      >
        <b aria-hidden>+</b>
        <span>{t('newPlan')}</span>
      </button>
      <button
        type="button"
        role="menuitem"
        className="tab-add-row new"
        onClick={() => {
          onClose();
          const s = useStore.getState();
          s.set({ overview: undefined, mode: 'power' });
          s.addPowerPlan(
            nextName(
              t('plantName'),
              s.power.map((p) => p.name),
            ),
          );
        }}
      >
        <b aria-hidden>+</b>
        <span>{t('newPlant')}</span>
      </button>
    </div>
  );
}

/**
 * The top bar's tabs: every open factory, power plant, the Codex, the map and All, each a plate with its picture;
 * the one on screen is lit and says its name. × takes a tab off the bar, + brings any back or starts a new one.
 */
export function TabBar() {
  const { t } = useT();
  const all = useAllTabs();
  const list = all.filter((x) => x.shown).map((x) => x.tab);
  const renaming = useStore((s) => s.renaming);
  const zoom = useStore((s) => s.settings.uiScale);
  const [menu, setMenu] = useState(false);
  const [context, setContext] = useState<{ tab: Tab; x: number; y: number }>();
  const [sheet, setSheet] = useState<{ icon?: string }>();
  const closeMenu = useCallback(() => setMenu(false), []);
  const closeContext = useCallback(() => setContext(undefined), []);
  const input = useRef<HTMLInputElement>(null);
  // The press that closes the menu from outside must not open it again on the +.
  const wasOpen = useRef(false);
  const addButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (renaming) input.current?.select();
  }, [renaming]);

  // Alt+1…9 brings that tab to the front; F2 renames the one on screen.
  const current = list.find((x) => x.on);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.closest?.('input, textarea, select, [contenteditable]') || document.querySelector('dialog[open]')) return;
      if (e.altKey && !e.ctrlKey && !e.metaKey && /^[1-9]$/.test(e.key)) {
        const tab = list[Number(e.key) - 1];
        if (tab) {
          e.preventDefault();
          openTab(tab);
        }
      } else if (e.key === 'F2' && current && (current.kind === 'factory' || current.kind === 'plant')) {
        e.preventDefault();
        renameTab(current);
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [list, current]);

  const stopEditing = () => useStore.getState().set({ renaming: undefined });
  const rename = (tab: Tab, name: string) => {
    const s = useStore.getState();
    const clean = name.trim() || tab.name;
    if (tab.kind === 'plant') s.renamePowerPlan(tab.id, clean);
    else s.renamePlan(tab.id, clean);
    stopEditing();
  };

  return (
    <nav className="tab-bar" aria-label={t('openTabs')}>
      {list.map((tab) => (
        // biome-ignore lint/a11y/noStaticElementInteractions: a right click is a shortcut; the same is in the + menu and on F2
        <div
          key={`${tab.kind}:${tab.id}`}
          className={`tab-plate${tab.on ? ' on' : ''}${tab.kind === 'plant' ? ' power' : ''}`}
          onContextMenu={(e) => {
            e.preventDefault();
            setContext({ tab, x: e.clientX / zoom, y: e.clientY / zoom });
          }}
        >
          {renaming === tab.id ? (
            <>
              <TabIcon icon={tab.icon} />
              <input
                ref={input}
                className="tab-rename"
                defaultValue={tab.name}
                aria-label={t('rename')}
                onBlur={(e) => rename(tab, e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') e.currentTarget.blur();
                  if (e.key === 'Escape') stopEditing();
                }}
              />
            </>
          ) : (
            <button
              type="button"
              className="tab-pick"
              title={tab.kind === 'factory' || tab.kind === 'plant' ? `${tab.name}\n${t('renameHint')}` : tab.name}
              aria-current={tab.on ? 'page' : undefined}
              onClick={() => {
                if (!tab.on) return openTab(tab);
                // The Codex tab on screen goes back to the Codex's first page.
                if (tab.kind === 'codex') goCodex(parsePage(''));
              }}
              onDoubleClick={() => (tab.kind === 'factory' || tab.kind === 'plant') && renameTab(tab)}
            >
              <TabIcon icon={tab.icon} />
              <span className="tab-label">{tab.name}</span>
            </button>
          )}
          {tab.on && list.length > 1 && (
            <button
              type="button"
              className="tab-close"
              aria-label={`${t('closeTab')}: ${tab.name}`}
              title={t('closeTab')}
              onClick={() => closeTab(tab, list)}
            >
              <Glyph name="close" size={14} />
            </button>
          )}
        </div>
      ))}
      <button
        ref={addButton}
        type="button"
        className={`tab-add${menu ? ' open' : ''}`}
        aria-label={t('tabList')}
        title={t('tabList')}
        aria-haspopup="menu"
        aria-expanded={menu}
        onPointerDown={() => {
          wasOpen.current = menu;
        }}
        onClick={() => {
          setMenu(!wasOpen.current);
          wasOpen.current = false;
        }}
      >
        +
      </button>
      {menu && <AddMenu all={all} left={addButton.current?.offsetLeft ?? 0} onClose={closeMenu} onNew={() => setSheet({})} />}
      {context &&
        createPortal(
          <TabContext
            tab={context.tab}
            at={context}
            list={list}
            onClose={closeContext}
            onIcon={() => setSheet({ icon: context.tab.id })}
          />,
          document.querySelector('.app') ?? document.body,
        )}
      {sheet &&
        createPortal(
          <NewTabSheet iconOf={sheet.icon} onClose={() => setSheet(undefined)} />,
          document.querySelector('.app') ?? document.body,
        )}
    </nav>
  );
}
