import { DEFAULT_GAME, GAME_RANGE, type GameRules } from '../lib/game';
import { PHONE, useMediaQuery } from '../lib/useMediaQuery';
import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { useT } from '../lib/i18n';
import { type Lang, LANGS, loadLang } from '../lib/lang';
import {
  ACCENTS,
  clampSetting,
  DEFAULT_COLORS,
  DEFAULT_SETTINGS,
  FONTS,
  type LIMITS,
  type PanelSide,
  type Settings,
  sameSettings,
} from '../lib/settings';
import { type Backup, listBackups } from '../lib/autobackup';
import { applyProgress, exportAll, importData, importFile, type ImportResult, type Progress, wipeLocal } from '../lib/backup';
import { offAt } from '../lib/unlocks';
import meta from '../data/meta.json';
import { UpdateAsk } from './PollCard';
import { setPollsOn, usePollsOn } from '../lib/polls';
import { LATEST_UPDATE, UPDATES, type UpdateKind, type UpdateNote } from '../locales/updates.en';
import { useStore } from '../store';
import { RateInput } from './RateInput';
import { Dialog } from './Dialog';
import { Glyph, type GlyphName } from './Glyph';
import { Preview, SpotContext, type Spot } from './SettingsPreview';
import { CloudSection } from './CloudSection';
import { SaveSection } from './SaveSection';
import { WorldsSection } from './WorldsSection';

type Section = 'layout' | 'floor' | 'colors' | 'interface' | 'worlds' | 'game' | 'save' | 'data' | 'cloud' | 'help' | 'updates';

/** The sections in three groups: how the app looks, the game being planned for, the app itself. */
const GROUPS: { title: 'setGroupLook' | 'setGroupGame' | 'setGroupApp'; items: { id: Section; glyph: GlyphName }[] }[] = [
  {
    title: 'setGroupLook',
    items: [
      { id: 'layout', glyph: 'layout' },
      { id: 'floor', glyph: 'floor' },
      { id: 'colors', glyph: 'palette' },
      { id: 'interface', glyph: 'sliders' },
    ],
  },
  {
    title: 'setGroupGame',
    items: [
      { id: 'worlds', glyph: 'worlds' },
      { id: 'game', glyph: 'factory' },
      { id: 'save', glyph: 'import' },
    ],
  },
  {
    title: 'setGroupApp',
    items: [
      { id: 'data', glyph: 'database' },
      { id: 'cloud', glyph: 'cloud' },
      { id: 'help', glyph: 'help' },
      { id: 'updates', glyph: 'news' },
    ],
  },
];

type Dir = 'LR' | 'TB' | undefined;

/**
 * What the dialog edits: a draft of the settings (and the graph direction), shown in the preview
 * but only applied to the app on Save. Changing the interface size live would resize the dialog
 * under the pointer mid-drag.
 */
const Draft = createContext<{ settings: Settings; set: (patch: Partial<Settings>) => void; dir: Dir; setDir: (d: Dir) => void } | null>(
  null,
);

/** Settings: where the panel goes, how the factory floor looks, colours, text size and your data. */
export function SettingsDialog({ onClose }: { onClose: () => void }) {
  const { t } = useT();
  const unseen = useStore((s) => s.seenUpdates !== LATEST_UPDATE);
  // Opened from the dot on the gear: straight to what's new.
  const [picked, setPicked] = useState<Section | undefined>(() => useStore.getState().settingsAt ?? (unseen ? 'updates' : undefined));
  // A computer opens on Layout. A phone shows the list of sections first and one section at a time, with a way back.
  const phone = useMediaQuery(PHONE);
  const section = picked ?? (phone ? undefined : 'layout');
  const nav = useRef<HTMLElement>(null);
  const main = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (main.current) main.current.scrollTop = 0;
    // A section opened on a phone starts at its name, so a screen reader says where it is.
    if (phone && section) heading.current?.focus({ preventScroll: true });
  }, [section, phone]);
  const back = (from: Section) => {
    setPicked(undefined);
    setSpot(undefined);
    requestAnimationFrame(() => nav.current?.querySelector<HTMLElement>(`[data-section="${from}"]`)?.focus());
  };
  const saved = useStore((s) => s.settings);
  const savedDir = useStore((s) => s.graphDir);
  const setSettings = useStore((s) => s.setSettings);
  const setStore = useStore((s) => s.set);
  const [draft, setDraft] = useState(saved);
  const [dir, setDir] = useState<Dir>(savedDir);
  const [asking, setAsking] = useState(false);
  const [spot, setSpot] = useState<Spot>();
  const dirty = !sameSettings(draft, saved) || dir !== savedDir;
  const save = () => {
    setSettings(draft);
    setStore({ graphDir: dir });
    setAsking(false);
  };
  const discard = () => {
    setDraft(saved);
    setDir(savedDir);
    setAsking(false);
  };
  // Ctrl+S (Cmd+S) saves, like everywhere else.
  const saveRef = useRef(save);
  saveRef.current = save;
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        saveRef.current();
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);
  const titles: Record<Section, string> = {
    layout: t('setLayout'),
    floor: t('setFloor'),
    colors: t('setColors'),
    interface: t('setInterface'),
    worlds: t('worlds'),
    game: t('setGame'),
    data: t('setData'),
    cloud: t('setCloud'),
    save: t('saveMenu'),
    help: t('setHelp'),
    updates: t('setUpdates'),
  };

  return (
    <Dialog
      title={t('settings')}
      icon="gear"
      className="settings-dialog"
      onClose={onClose}
      canClose={() => {
        if (!dirty) return true;
        setAsking(true);
        return false;
      }}
    >
      <Draft.Provider value={{ settings: draft, set: (patch) => setDraft((d) => ({ ...d, ...patch })), dir, setDir }}>
        <SpotContext.Provider value={{ spot, set: setSpot }}>
          <div className="settings-body" data-view={phone && section ? 'section' : 'list'}>
            <nav className="settings-nav" aria-label={t('settings')} ref={nav}>
              {GROUPS.map((g) => (
                <div key={g.title} className="nav-group" role="group" aria-label={t(g.title)}>
                  <span className="nav-title" aria-hidden>
                    {t(g.title)}
                  </span>
                  {g.items.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      data-section={s.id}
                      aria-current={section === s.id ? 'page' : undefined}
                      onClick={() => {
                        setPicked(s.id);
                        setSpot(undefined);
                      }}
                    >
                      <Glyph name={s.glyph} size={20} />
                      <span>{titles[s.id]}</span>
                      {s.id === 'updates' && unseen && <span className="new-dot" role="img" aria-label={t('newUpdates')} />}
                      <Glyph name="chevronRight" size={18} className="nav-go" />
                    </button>
                  ))}
                </div>
              ))}
            </nav>
            <div className="settings-main" ref={main}>
              {section && (
                <div className="settings-controls" key={section}>
                  <header className="settings-head">
                    {phone && (
                      <button type="button" className="settings-back" onClick={() => back(section)}>
                        <Glyph name="chevronLeft" size={20} />
                        {t('setAll')}
                      </button>
                    )}
                    <h3 className="settings-heading" tabIndex={-1} ref={heading}>
                      {titles[section]}
                    </h3>
                  </header>
                  {(section === 'floor' || section === 'colors') && <Preview settings={draft} spot={spot} />}
                  {section === 'layout' && <LayoutSection />}
                  {section === 'floor' && <FloorSection />}
                  {section === 'colors' && <ColorsSection />}
                  {section === 'interface' && <InterfaceSection />}
                  {section === 'worlds' && (
                    <WorldsSection onSwitched={() => setDraft((d) => ({ ...d, game: useStore.getState().settings.game }))} />
                  )}
                  {section === 'game' && <GameSection />}
                  {section === 'data' && <DataSection />}
                  {section === 'cloud' && <CloudSection />}
                  {section === 'save' && <SaveSection />}
                  {section === 'help' && <HelpSection />}
                  {section === 'updates' && <UpdatesSection />}
                </div>
              )}
            </div>
          </div>
        </SpotContext.Provider>
      </Draft.Provider>
      <footer className="settings-foot" data-state={asking ? 'asking' : dirty ? 'dirty' : 'clean'} aria-live="polite">
        <span className="settings-status">
          <span className="status-dot" aria-hidden />
          {asking ? t('unsavedAsk') : dirty ? t('unsaved') : t('allSaved')}
        </span>
        <span className="settings-actions">
          {asking && (
            <button type="button" className="ghost-button" onClick={() => setAsking(false)}>
              {t('keepEditing')}
            </button>
          )}
          <button
            type="button"
            className="ghost-button"
            disabled={!dirty}
            onClick={() => {
              discard();
              if (asking) onClose();
            }}
          >
            {asking ? t('discardClose') : t('discard')}
          </button>
          <button
            type="button"
            className="primary-button"
            disabled={!dirty}
            onClick={() => {
              save();
              if (asking) onClose();
            }}
          >
            <Glyph name="check" size={18} />
            {asking ? t('saveClose') : t('save')}
          </button>
        </span>
      </footer>
    </Dialog>
  );
}

function useSettings(): [Settings, (patch: Partial<Settings>) => void] {
  const d = useContext(Draft)!;
  return [d.settings, d.set];
}

/**
 * One setting: a label, what it does, and the control. `onReset` null keeps the reset button's place
 * while there's nothing to reset, so the slider beside it doesn't move when it appears.
 */
export function Row({
  label,
  hint,
  children,
  onReset,
  spot,
}: {
  label: string;
  hint?: string;
  children?: React.ReactNode;
  onReset?: (() => void) | null;
  spot?: Spot;
}) {
  const { t } = useT();
  const point = useContext(SpotContext);
  // Pointing at a row (or tapping it on a phone) rings what it changes in the preview; a mouse leaving puts it out.
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: the handlers only light up the preview; the controls inside stay the real targets.
    <div
      className="setting"
      data-hot={spot && point.spot === spot ? '' : undefined}
      onPointerEnter={spot ? () => point.set(spot) : undefined}
      onPointerLeave={spot ? (e) => e.pointerType === 'mouse' && point.set(undefined) : undefined}
      onFocus={spot ? () => point.set(spot) : undefined}
      onBlur={spot ? (e) => !e.currentTarget.contains(e.relatedTarget) && point.set(undefined) : undefined}
    >
      <div className="setting-text">
        <span className="setting-label">{label}</span>
        {hint && <span className="setting-hint">{hint}</span>}
      </div>
      <div className="setting-control">
        {onReset !== undefined && (
          <button
            type="button"
            className="setting-reset"
            data-idle={onReset ? undefined : ''}
            tabIndex={onReset ? undefined : -1}
            aria-hidden={onReset ? undefined : true}
            title={t('resetDefault')}
            aria-label={`${t('resetDefault')}: ${label}`}
            onClick={onReset ?? undefined}
          >
            <Glyph name="reset" size={16} />
          </button>
        )}
        {children}
      </div>
    </div>
  );
}

function Choice<T extends string | number>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { id: T; label: string }[];
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button key={String(o.id)} type="button" role="radio" aria-checked={value === o.id} onClick={() => onChange(o.id)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** A percentage slider with the number beside it, e.g. card size 70% to 160%. */
function Percent({ k, label, hint, spot }: { k: keyof typeof LIMITS & keyof Settings; label: string; hint?: string; spot?: Spot }) {
  const [s, set] = useSettings();
  const value = s[k] as number;
  const [lo, hi] = [clampSetting(k, 0), clampSetting(k, 99)];
  const pct = Math.round(value * 100);
  const put = (v: number) => set({ [k]: clampSetting(k, Math.round(v * 100) / 100) } as Partial<Settings>);
  return (
    <Row
      label={label}
      hint={hint}
      spot={spot}
      onReset={value !== DEFAULT_SETTINGS[k] ? () => set({ [k]: DEFAULT_SETTINGS[k] } as Partial<Settings>) : null}
    >
      <input
        type="range"
        className="setting-range"
        min={Math.round(lo * 100)}
        max={Math.round(hi * 100)}
        step={5}
        value={pct}
        aria-label={label}
        onChange={(e) => put(Number(e.target.value) / 100)}
        style={{ ['--fill' as string]: `${((pct - lo * 100) / ((hi - lo) * 100)) * 100}%` }}
      />
      <output className="setting-value">{pct}%</output>
    </Row>
  );
}

export function Toggle({ on, label, onChange }: { on: boolean; label: string; onChange: (v: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} className="toggle" onClick={() => onChange(!on)}>
      <span className="toggle-knob" />
    </button>
  );
}

/** A miniature of the whole window: which way the panel sits. */
function PanelDiagram({ side }: { side: PanelSide }) {
  return (
    <span className={`panel-diagram ${side}`} aria-hidden>
      <span className="pd-top" />
      <span className="pd-panel" />
      <span className="pd-floor">
        <span />
        <span />
        <span />
      </span>
    </span>
  );
}

function LayoutSection() {
  const { t } = useT();
  const [s, set] = useSettings();
  const { dir: graphDir, setDir } = useContext(Draft)!;
  // A phone gives the panel its own screen, so where it sits is not a choice there.
  const phone = useMediaQuery(PHONE);
  const sides: { id: PanelSide; label: string }[] = [
    { id: 'top', label: t('panelTop') },
    { id: 'left', label: t('panelLeft') },
    { id: 'right', label: t('panelRight') },
  ];
  return (
    <>
      {!phone && (
        <div className="setting column">
          <div className="setting-text">
            <span className="setting-label">{t('panelSide')}</span>
            <span className="setting-hint">{t('panelSideHint')}</span>
          </div>
          <div className="panel-sides" role="radiogroup" aria-label={t('panelSide')}>
            {sides.map((o) => (
              <button
                key={o.id}
                type="button"
                role="radio"
                aria-checked={s.panel === o.id}
                className="panel-side"
                onClick={() => set({ panel: o.id })}
              >
                <PanelDiagram side={o.id} />
                <span>{o.label}</span>
              </button>
            ))}
          </div>
        </div>
      )}
      <Row label={t('direction')} hint={t('directionHint')}>
        <Choice
          label={t('direction')}
          value={graphDir ?? 'auto'}
          options={[
            { id: 'auto', label: t('auto') },
            { id: 'LR', label: `→ ${t('leftToRight')}` },
            { id: 'TB', label: `↓ ${t('topToBottom')}` },
          ]}
          onChange={(v) => setDir(v === 'auto' ? undefined : v)}
        />
      </Row>
      <Row label={t('summarySize')} hint={t('summarySizeHint')}>
        <Choice
          label={t('summarySize')}
          value={s.summary}
          options={[
            { id: 'compact', label: t('summaryCompact') },
            { id: 'full', label: t('summaryFull') },
          ]}
          onChange={(v) => set({ summary: v })}
        />
      </Row>
    </>
  );
}

/** The three multipliers a game is started with; the New world window has them too, without the hints. */
export function GameRows({ game, onChange, hints }: { game: GameRules; onChange: (game: GameRules) => void; hints?: boolean }) {
  const { t } = useT();
  const row = (k: keyof GameRules, label: string, hint: string) => (
    <Row
      label={label}
      hint={hints ? hint : undefined}
      onReset={game[k] !== DEFAULT_GAME[k] ? () => onChange({ ...game, [k]: DEFAULT_GAME[k] }) : null}
    >
      <span className="game-mult">
        <RateInput
          value={game[k]}
          label={label}
          onChange={(v) => v >= GAME_RANGE.min && v <= GAME_RANGE.max && onChange({ ...game, [k]: Math.round(v * 1000) / 1000 })}
        />
        <span className="unit">×</span>
      </span>
    </Row>
  );
  return (
    <>
      {row('parts', t('gameParts'), t('gamePartsHint'))}
      {row('power', t('gamePower'), t('gamePowerHint'))}
      {row('elevator', t('gameElevator'), t('gameElevatorHint'))}
    </>
  );
}

/** The multipliers the save was started with, so the numbers match the game. */
function GameSection() {
  const { t } = useT();
  const [s, set] = useSettings();
  return (
    <>
      <p className="setting-hint game-intro">{t('gameIntro')}</p>
      <GameRows game={s.game} onChange={(game) => set({ game })} hints />
    </>
  );
}

function FloorSection() {
  const { t } = useT();
  const [s, set] = useSettings();
  return (
    <>
      <Percent k="cardScale" label={t('cardSize')} hint={t('cardSizeHint')} spot="size" />
      <Percent k="textScale" label={t('textSize')} hint={t('textSizeHint')} spot="text" />
      <Percent k="spacing" label={t('spacing')} hint={t('spacingHint')} spot="spacing" />
      <Row label={t('splitLines')} hint={t('splitLinesHint')} spot="lines">
        <Choice
          label={t('splitLines')}
          value={s.splitLines}
          options={[
            { id: 'each', label: t('splitLinesEach') },
            { id: 'one', label: t('splitLinesOne') },
          ]}
          onChange={(v) => set({ splitLines: v })}
        />
      </Row>
      <Row label={t('clocksSetting')} hint={t('clocksSettingHint')}>
        <Choice
          label={t('clocksSetting')}
          value={s.clocks}
          options={[
            { id: 'full', label: t('clocksFull') },
            { id: 'even', label: t('clocksEven') },
          ]}
          onChange={(v) => set({ clocks: v })}
        />
      </Row>
      <Row label={t('autoBelts')} hint={t('autoBeltsHint')} spot="belts">
        <Choice
          label={t('autoBelts')}
          value={s.autoBelts}
          options={[
            { id: 'curve', label: t('beltCurve') },
            { id: 'square', label: t('beltSquare') },
          ]}
          onChange={(v) => set({ autoBelts: v })}
        />
      </Row>
      <Row label={t('beltLabels')} hint={t('beltLabelsHint')} spot="labels">
        <Choice
          label={t('beltLabels')}
          value={s.beltLabels}
          options={[
            { id: 'auto', label: t('auto') },
            { id: 'always', label: t('always') },
            { id: 'never', label: t('never') },
          ]}
          onChange={(v) => set({ beltLabels: v })}
        />
      </Row>
      <Row label={t('areaLabels')} hint={t('areaLabelsHint')}>
        <Choice
          label={t('areaLabels')}
          value={s.areaLabels}
          options={[
            { id: 'auto', label: t('auto') },
            { id: 'always', label: t('always') },
            { id: 'never', label: t('never') },
          ]}
          onChange={(v) => set({ areaLabels: v })}
        />
      </Row>
      <Row label={t('beltMotion')} hint={t('beltMotionHint')} spot="motion">
        <Toggle label={t('beltMotion')} on={s.beltMotion} onChange={(v) => set({ beltMotion: v })} />
      </Row>
      <Row label={t('gridLines')} hint={t('gridLinesHint')} spot="grid">
        <Toggle label={t('gridLines')} on={s.gridLines} onChange={(v) => set({ gridLines: v })} />
      </Row>
      <Row label={t('addWith')} hint={t('addWithHint')}>
        <Choice
          label={t('addWith')}
          value={s.addWith}
          options={[
            { id: 'right', label: t('addWithRight') },
            { id: 'double', label: t('addWithDouble') },
          ]}
          onChange={(v) => set({ addWith: v })}
        />
      </Row>
    </>
  );
}

function ColorPick({ k, label }: { k: keyof Settings['colors']; label: string }) {
  const [s, set] = useSettings();
  const value = s.colors[k];
  return (
    <Row
      label={label}
      spot={k === 'standard' || k === 'alternate' ? k : undefined}
      onReset={value !== DEFAULT_COLORS[k] ? () => set({ colors: { ...s.colors, [k]: DEFAULT_COLORS[k] } }) : null}
    >
      <label className="color-pick" style={{ ['--swatch' as string]: value }}>
        <input type="color" value={value} aria-label={label} onChange={(e) => set({ colors: { ...s.colors, [k]: e.target.value } })} />
        <code>{value.toUpperCase()}</code>
      </label>
    </Row>
  );
}

function ColorsSection() {
  const { t } = useT();
  const [s, set] = useSettings();
  return (
    <>
      <Row label={t('accent')} hint={t('accentHint')} spot="accent">
        <div className="swatches" role="radiogroup" aria-label={t('accent')}>
          {ACCENTS.map((a) => (
            <button
              key={a.value}
              type="button"
              role="radio"
              aria-checked={s.colors.accent === a.value}
              className="swatch"
              title={a.name}
              aria-label={a.name}
              style={{ ['--swatch' as string]: a.value }}
              onClick={() =>
                set({
                  colors: { ...s.colors, accent: a.value, standard: s.colors.standard === s.colors.accent ? a.value : s.colors.standard },
                })
              }
            />
          ))}
          <label
            className="swatch custom"
            title={t('custom')}
            data-checked={!ACCENTS.some((a) => a.value === s.colors.accent) || undefined}
            style={{ ['--swatch' as string]: s.colors.accent }}
          >
            <input
              type="color"
              value={s.colors.accent}
              aria-label={t('custom')}
              onChange={(e) => set({ colors: { ...s.colors, accent: e.target.value } })}
            />
            <Glyph name="plus" size={16} />
          </label>
        </div>
      </Row>
      <ColorPick k="standard" label={t('standardStrip')} />
      <ColorPick k="alternate" label={t('alternateStrip')} />
      <ColorPick k="converter" label={t('converterStrip')} />
      <ColorPick k="power" label={t('powerColor')} />
      <Row label={t('beltColors')} hint={t('beltColorsHint')} spot="beltColors">
        <Choice
          label={t('beltColors')}
          value={s.beltColors}
          options={[
            { id: 'tier', label: t('byTier') },
            { id: 'one', label: t('oneColor') },
          ]}
          onChange={(v) => set({ beltColors: v })}
        />
      </Row>
      <div className="setting-foot">
        <button
          type="button"
          className="text-button"
          // Nothing to reset while every colour is the default.
          disabled={
            s.beltColors === 'tier' &&
            (Object.keys(DEFAULT_COLORS) as (keyof Settings['colors'])[]).every((k) => s.colors[k] === DEFAULT_COLORS[k])
          }
          onClick={() => set({ colors: DEFAULT_COLORS, beltColors: 'tier' })}
        >
          {t('resetColors')}
        </button>
      </div>
    </>
  );
}

type HelpKey = Parameters<ReturnType<typeof useT>['t']>[0];

/** What each word on screen means: term (as the app labels it) and a plain explanation. */
const HELP: { title: HelpKey; terms: [HelpKey, HelpKey][] }[] = [
  {
    title: 'helpBasics',
    terms: [
      ['helpModes', 'helpText_modes'],
      ['tier', 'helpText_tier'],
      ['helpSaved', 'helpText_saved'],
      ['codex', 'helpText_codex'],
      ['worldMap', 'helpText_map'],
    ],
  },
  {
    title: 'helpFactory',
    terms: [
      ['targets', 'helpText_targets'],
      ['suppliesTitle', 'helpText_supplies'],
      ['takeFromFactory', 'helpText_take'],
      ['helpPool', 'helpText_pool'],
      ['ownLine', 'helpText_ownLine'],
      ['helpManual', 'helpText_manual'],
      ['helpSplit', 'helpText_split'],
      ['helpUndo', 'helpText_undo'],
      ['rawInput', 'helpText_rawInput'],
      ['inventory', 'helpText_inventory'],
      ['useAll', 'helpText_useAll'],
      ['share', 'helpText_share'],
      ['recipes', 'helpText_recipes'],
      ['resources', 'helpText_resources'],
      ['surplus', 'helpText_surplus'],
      ['helpBelts', 'helpText_belts'],
      ['clockSpeed', 'helpText_clock'],
    ],
  },
  {
    title: 'helpPower',
    terms: [
      ['byHave', 'helpText_byHave'],
      ['byWant', 'helpText_byWant'],
      ['byFactories', 'helpText_byFactories'],
      ['fixCount', 'helpText_fixCount'],
      ['headroom', 'helpText_headroom'],
      ['otherLoad', 'helpText_otherLoad'],
      ['helpOwnLoad', 'helpText_ownLoad'],
      ['covers', 'helpText_covers'],
      ['forTheGrid', 'helpText_forTheGrid'],
      ['helpMakesNeeds', 'helpText_makesNeeds'],
      ['moreOptions', 'helpText_backup'],
    ],
  },
];

/** A glossary of the app, searchable, for words like "spare capacity" that don't explain themselves. */
function HelpSection() {
  const { t } = useT();
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const groups = HELP.map((g) => ({
    ...g,
    terms: g.terms.filter(([term, text]) => !q || `${t(term)} ${t(text)}`.toLowerCase().includes(q)),
  })).filter((g) => g.terms.length);
  return (
    <div className="help">
      <input
        className="search"
        type="search"
        placeholder={t('helpFilter')}
        aria-label={t('helpFilter')}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      {groups.map((g) => (
        <section key={g.title} className="help-group">
          <h4 className="help-title">{t(g.title)}</h4>
          <dl className="help-list">
            {g.terms.map(([term, text]) => (
              <div key={term} className="help-term">
                <dt>{t(term)}</dt>
                <dd>{t(text)}</dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
      {groups.length === 0 && <p className="hint">{t('codexNoHits')}</p>}
    </div>
  );
}

const KINDS: UpdateKind[] = ['added', 'changed', 'fixed'];
/** "… Thanks to u/someone." at the end of a note: shown apart, quieter. */
const CREDIT = /\s*Thanks to (.+?)\.?$/;
const DAY = new Intl.DateTimeFormat('en', { day: 'numeric', month: 'short', year: 'numeric' });
const day = (iso: string) => DAY.format(new Date(`${iso}T12:00:00`));

/** One version's notes, under New, Improved and Fixed. */
function UpdateNotes({ notes }: { notes: UpdateNote[] }) {
  const { t } = useT();
  return (
    <>
      {KINDS.map((k) => {
        const list = notes.filter((n) => n[0] === k);
        if (!list.length) return null;
        return (
          <div key={k} className={`update-group ${k}`}>
            <h5 className="update-kind">{t(`update_${k}`)}</h5>
            <ul className="update-notes">
              {list.map(([, text]) => {
                const credit = CREDIT.exec(text);
                return (
                  <li key={text}>
                    {credit ? text.slice(0, credit.index) : text}
                    {credit && <span className="update-credit">{t('thanksTo', { who: credit[1] })}</span>}
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </>
  );
}

/** The latest version in full, earlier ones folded to a line each under their 0.x heading. Opening it clears the dot on the gear. */
function UpdatesSection() {
  const { t } = useT();
  const set = useStore((s) => s.set);
  useEffect(() => {
    set({ seenUpdates: LATEST_UPDATE });
  }, [set]);
  const [latest, ...earlier] = UPDATES;
  // The rest under 0.13 and 0.12, newest first, a folded line each.
  const groups: [string, typeof earlier][] = [];
  for (const u of earlier) {
    const minor = u.version.split('.').slice(0, 2).join('.');
    const g = groups.find((x) => x[0] === minor);
    if (g) g[1].push(u);
    else groups.push([minor, [u]]);
  }
  return (
    <div className="updates">
      <section className="update latest">
        <header className="update-head">
          <span className="update-version">{latest.version}</span>
          <time dateTime={latest.date}>{day(latest.date)}</time>
        </header>
        {latest.title && <h4 className="update-name">{latest.title}</h4>}
        <UpdateNotes notes={latest.notes} />
        {latest.ask && <UpdateAsk version={latest.version} question={latest.ask} />}
      </section>
      {groups.map(([minor, list]) => (
        <div key={minor} className="update-earlier">
          <h4 className="update-earlier-title">{minor}</h4>
          {list.map((u) => (
            <details key={u.version} className="update">
              <summary className="update-head">
                <span className="update-version">{u.version}</span>
                <time dateTime={u.date}>{day(u.date)}</time>
                <span className="update-count">{u.notes.length === 1 ? t('oneChange') : t('changeCount', { n: u.notes.length })}</span>
              </summary>
              <UpdateNotes notes={u.notes} />
              {u.ask && <UpdateAsk version={u.version} question={u.ask} />}
            </details>
          ))}
        </div>
      ))}
      <p className="update-made">
        FICSIT Planner {LATEST_UPDATE} · {t('madeWith')}
      </p>
    </div>
  );
}

function InterfaceSection() {
  const { t, lang } = useT();
  const setLang = useStore((s) => s.set);
  const [s, set] = useSettings();
  const asking = usePollsOn();
  return (
    <>
      <div className="setting column">
        <div className="setting-text">
          <span className="setting-label">{t('font')}</span>
          <span className="setting-hint">{t('fontHint')}</span>
        </div>
        <div className="font-choices" role="radiogroup" aria-label={t('font')}>
          {FONTS.map((f) => (
            <button
              key={f.id}
              type="button"
              role="radio"
              aria-checked={s.font === f.id}
              className="font-choice"
              style={{ ['--font-display' as string]: f.display, ['--font-body' as string]: f.body }}
              onClick={() => set({ font: f.id })}
            >
              <span className="font-sample">FICSIT 1,234.5</span>
              <span className="font-name">{f.name}</span>
            </button>
          ))}
        </div>
      </div>
      <Percent k="uiScale" label={t('uiSize')} hint={t('uiSizeHint')} />
      <Row label={t('pollSetting')} hint={t('pollSettingHint')}>
        <Toggle label={t('pollSetting')} on={asking} onChange={setPollsOn} />
      </Row>
      <Row label={t('showLockedSetting')} hint={t('showLockedSettingHint')}>
        <Toggle label={t('showLockedSetting')} on={s.showLocked} onChange={(v) => set({ showLocked: v })} />
      </Row>
      <Row label={t('language')} hint={t('languageHint')}>
        <select
          aria-label={t('language')}
          value={lang}
          onChange={(e) => {
            const v = e.target.value as Lang;
            void loadLang(v).then(() => setLang({ lang: v }));
          }}
        >
          {(Object.keys(LANGS) as Lang[]).map((id) => (
            <option key={id} value={id} lang={id}>
              {LANGS[id].name}
            </option>
          ))}
        </select>
      </Row>
      <Row label={t('decimals')} hint={t('decimalsHint', { example: (100 / 3).toFixed(s.decimals) })}>
        <Choice
          label={t('decimals')}
          value={s.decimals}
          options={[0, 1, 2, 3].map((n) => ({ id: n, label: String(n) }))}
          onChange={(v) => set({ decimals: v })}
        />
      </Row>
      <Row label={t('motion')} hint={t('motionHint')}>
        <Choice
          label={t('motion')}
          value={s.motion}
          options={[
            { id: 'system', label: t('motionSystem') },
            { id: 'reduce', label: t('motionReduce') },
            { id: 'full', label: t('motionFull') },
          ]}
          onChange={(v) => set({ motion: v })}
        />
      </Row>
    </>
  );
}

/** "Tier 5 · 2 off · 3 alternates unlocked": what a file's progress would set. */
const progressWords = (p: Progress, t: ReturnType<typeof useT>['t']) =>
  [
    `${t('tier')} ${p.tier}`,
    offAt(p.tier, p.skipped) > 0 ? t('tierOff', { n: offAt(p.tier, p.skipped) }) : '',
    p.unlocked.length > 0 ? t('progressAlts', { n: p.unlocked.length }) : '',
    p.standardOff?.length ? t('progressStdOff', { n: p.standardOff.length }) : '',
  ]
    .filter(Boolean)
    .join(' · ');

function DataSection() {
  const { t } = useT();
  const { settings, set, dir, setDir } = useContext(Draft)!;
  const file = useRef<HTMLInputElement>(null);
  const [note, setNote] = useState<{ ok: boolean; text: string }>();
  const [wipe, setWipe] = useState(false);
  const [over, setOver] = useState(false);
  const [copies, setCopies] = useState<Backup[]>([]);
  useEffect(() => {
    void listBackups().then(setCopies);
  }, []);
  const [progress, setProgress] = useState<Progress>();
  const report = (r: ImportResult) => {
    setProgress(r.ok ? r.progress : undefined);
    if (!r.ok) return setNote({ ok: false, text: t('importFailed') });
    // The settings came in already saved: the draft takes them, or Save would put the old ones back.
    if (r.settings === 'loaded') set(useStore.getState().settings);
    const added = r.count === 0 ? t('importedNone') : r.count === 1 ? t('importedOne') : t('imported', { count: r.count });
    const plants = r.power === 0 ? '' : r.power === 1 ? t('importedPlant') : t('importedPlants', { count: r.power });
    const settings = r.settings === 'loaded' ? t('importedSettings') : r.settings === 'kept' ? t('importSettingsKept') : '';
    setNote({ ok: true, text: [added, plants, settings].filter(Boolean).join(' ') });
  };

  return (
    <>
      <Row label={t('exportPlans')} hint={t('exportHint')}>
        <button type="button" className="ghost-button" onClick={exportAll}>
          <Glyph name="download" size={18} />
          {t('exportFile')}
        </button>
      </Row>
      <Row label={t('importPlans')} hint={t('importHint')}>
        {/* biome-ignore lint/a11y/noStaticElementInteractions: dropping a file is only a shortcut; the button beside it does the same. */}
        <span
          className="drop-zone"
          data-over={over ? '' : undefined}
          onDragOver={(e) => {
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={async (e) => {
            e.preventDefault();
            setOver(false);
            const f = e.dataTransfer.files[0];
            if (f) report(await importFile(f));
          }}
        >
          {t('dropFile')}
        </span>
        <input
          ref={file}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (!f) return;
            report(await importFile(f));
          }}
        />
        <button type="button" className="ghost-button" onClick={() => file.current?.click()}>
          <Glyph name="upload" size={18} />
          {t('importFile')}
        </button>
      </Row>
      {note && (
        <p className={`setting-note ${note.ok ? 'ok' : 'bad'}`} role="status">
          {note.text}
        </p>
      )}
      {progress && (
        <p className="setting-note ok progress-offer" role="status">
          {t('progressIn', { what: progressWords(progress, t) })}{' '}
          <button
            type="button"
            className="text-button"
            onClick={() => {
              applyProgress(progress);
              setProgress(undefined);
              setNote({ ok: true, text: t('progressUsed') });
            }}
          >
            {t('progressUse')}
          </button>
        </p>
      )}
      {copies.length > 0 && (
        <>
          <Row label={t('autoBackups')} hint={t('autoBackupsHint')} />
          {copies.map((c) => (
            <Row
              key={c.at}
              label={`${new Date(c.at).toLocaleString('en', { dateStyle: 'medium', timeStyle: 'short' })} · ${c.factories === 1 ? t('oneFactory') : t('nFactories', { count: c.factories })}`}
            >
              <button type="button" className="ghost-button" onClick={() => report(importData(c.file))}>
                <Glyph name="upload" size={18} />
                {t('restore')}
              </button>
            </Row>
          ))}
        </>
      )}
      <Row label={t('resetSettings')} hint={t('resetSettingsHint')}>
        <button
          type="button"
          className="ghost-button"
          disabled={sameSettings(settings, DEFAULT_SETTINGS) && dir === undefined}
          onClick={() => {
            set(DEFAULT_SETTINGS);
            setDir(undefined);
          }}
        >
          <Glyph name="reset" size={18} />
          {t('reset')}
        </button>
      </Row>
      <Row label={t('wipeAll')} hint={t('wipeHint')}>
        <button
          type="button"
          className={`ghost-button ${wipe ? 'danger' : ''}`}
          onBlur={() => setWipe(false)}
          onClick={() => {
            if (!wipe) return setWipe(true);
            void wipeLocal().then(() => location.reload());
          }}
        >
          <Glyph name="trash" size={18} />
          {wipe ? t('wipeConfirm') : t('wipe')}
        </button>
      </Row>
      <p className="hint data-version">
        {t('dataFrom')} Satisfactory {meta.gameVersion} (build {meta.changelist}), {meta.extractedAt}
      </p>
    </>
  );
}
