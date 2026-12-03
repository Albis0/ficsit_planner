import { skipKey } from '../lib/unlocks';
import { type CSSProperties, type ReactNode, useLayoutEffect, useMemo, useRef } from 'react';
import { data, recipeById, sinkPerMin } from '../lib/data';
import { fold, glide } from '../lib/fold';
import type { ExtractionUse } from '../lib/extraction';
import { useT } from '../lib/i18n';
import { showInPanel } from '../lib/panel';
import { splitOf } from '../lib/split';
import { factoryPower } from '../lib/solution';
import type { SolveResult } from '../lib/solver';
import { recipeLabel } from '../lib/text';
import { keepScaled, usePlan, useStore, useTier } from '../store';
import { Glyph } from './Glyph';
import { Icon } from './Icon';
import { MissingList } from './MissingList';
import { RateInput } from './RateInput';

/** Items and their amounts as icon-and-number pairs: a count badge on a small slot runs into the next one. */
export function RateChips({ list, muted, named }: { list: { item: string; rate: number }[]; muted?: boolean; named?: boolean }) {
  const { t, name, num } = useT();
  return (
    <span className={`rate-chips ${muted ? 'muted' : ''}`}>
      {list.map((r) => (
        <span key={r.item} className="rate-chip" title={name(data.items[r.item])}>
          <Icon id={r.item} size={30} />
          {named && <span className="rate-name">{name(data.items[r.item])}</span>}
          <b>{num(r.rate)}</b>
          <small>{t('perMin')}</small>
        </span>
      ))}
    </span>
  );
}

/** What sinking the leftovers would score, under the list of them. Nothing when none of them can be sunk. */
export function SinkPoints({ list }: { list: { item: string; rate: number }[] }) {
  const { t, num } = useT();
  const points = Math.round(sinkPerMin(list));
  return points > 0 ? <span className="readout-sub sink-points">{t('sinkPerMin', { n: num(points) })}</span> : null;
}

/** The factory's headline numbers, shared by the totals strip and (on a Manual floor) the panel's free column. */
function useTotals(result: SolveResult, extraction: ExtractionUse[]) {
  const tier = useTier();
  // With a card per destination on the floor, the totals count those cards' machines.
  const each = useStore((s) => s.settings.splitLines) === 'each';
  // biome-ignore lint/correctness/useExhaustiveDependencies: skipKey() changes when the milestones bought do
  const split = useMemo(() => splitOf(result, tier, each), [each, result, tier, skipKey()]);
  const extractors = extraction.reduce((s, u) => s + u.built, 0);
  const { machines: machinePower, extractors: extractionPower, count: machines } = factoryPower(result, extraction, split);
  // Shards in machines and in overclocked miners and pumps.
  const shards = result.shards + (split?.shards ?? 0) + extraction.reduce((s, u) => s + u.shards, 0);
  return { machinePower, extractionPower, machines, extractors, shards, sloops: result.sloops };
}

/** Power, then the counts as short lines in one tile (Machines, Extractors, and shards or somersloops when used). */
export function TotalTiles({ result, extraction }: { result: SolveResult; extraction: ExtractionUse[] }) {
  const { t, num } = useT();
  const inventory = useStore((s) => s.inventory);
  const x = useTotals(result, extraction);
  return (
    <>
      <div className="readout power">
        <span className="readout-label">{t('power')}</span>
        <span className="readout-value">
          {num(x.machinePower + x.extractionPower)} <small>MW</small>
        </span>
        <span className="readout-sub">{t('powerSplit', { machines: num(x.machinePower), extractors: num(x.extractionPower) })}</span>
      </div>
      <div className="readout counts">
        <span className="count-line">
          <span className="count-label">{t('machines')}</span>
          <b>{x.machines}</b>
        </span>
        <button type="button" className="count-line link" onClick={() => showInPanel('resources', '.panel-body.resources .extraction')}>
          <span className="count-label">{t('extractors')}</span>
          <b>{x.extractors}</b>
        </button>
        {x.shards > 0 && (
          <span className="count-line">
            <span className="count-label">{t('shards')}</span>
            <b className={`shard ${x.shards > inventory.shards ? 'over' : ''}`}>
              {x.shards}
              <small> / {inventory.shards}</small>
            </b>
          </span>
        )}
        {x.sloops > 0 && (
          <span className="count-line">
            <span className="count-label">{t('sloops')}</span>
            <b className={`sloop ${x.sloops > inventory.sloops ? 'over' : ''}`}>
              {x.sloops}
              <small> / {inventory.sloops}</small>
            </b>
          </span>
        )}
      </div>
    </>
  );
}

/** Up to five items show picture, name and amount; more show picture and amount, six to a line, the name on hover.
    Six, not seven: at seven a typed amount like 779.35 no longer fits its cell. */
function FlowRow({
  label,
  list,
  edit,
  extra,
}: {
  label: string;
  list: { item: string; rate: number }[];
  edit?: (item: string, full: boolean) => ReactNode;
  extra?: ReactNode;
}) {
  const { t, name, num } = useT();
  const full = list.length <= 5;
  const cols = full ? list.length : Math.min(list.length, 6);
  return (
    <div className="flow-row">
      <span className="flow-label">
        {label}
        {!full && <small>{t('perMinute')}</small>}
        {extra}
      </span>
      <div className="raw-inputs" data-mode={full ? 'full' : 'compact'} style={{ '--cols': cols } as CSSProperties}>
        {list.map((r, i) => (
          <span key={r.item} className={`raw-cell${i % cols === 0 ? ' row-start' : ''}`} title={name(data.items[r.item])}>
            <Icon id={r.item} size={34} />
            <span className="raw-text">
              {full && <span className="raw-name">{name(data.items[r.item])}</span>}
              {edit ? (
                edit(r.item, full)
              ) : (
                <span className="raw-amount">
                  <b>{num(r.rate)}</b>
                  {full && ` ${t('perMin')}`}
                </span>
              )}
            </span>
          </span>
        ))}
      </div>
    </div>
  );
}

export function Summary({ result, extraction }: { result: SolveResult; extraction: ExtractionUse[] }) {
  const { t, num, name } = useT();
  const closed = useStore((s) => s.summaryClosed);
  const set = useStore((s) => s.set);
  const plan = usePlan();
  const fixed = plan.fixed;
  const planId = plan.id;
  const setFixed = useStore((s) => s.setFixed);
  const updatePlan = useStore((s) => s.updatePlan);
  // A hand-built floor works out what it takes from its own cards: there are no pins to set on it.
  const hand = 'manual' in result;
  const pinned = !hand && Object.keys(fixed).length > 0;
  const x = useTotals(result, extraction);
  const rows = result.raw.length > 0 || result.surplus.length > 0;

  // The totals grow and shrink with what the factory takes in and leaves over, and the floor under them follows:
  // the height glides instead of jumping. Another factory or a fold is not a glide.
  const box = useRef<HTMLDivElement>(null);
  const was = useRef({ key: '', height: 0 });
  useLayoutEffect(() => {
    const key = `${planId}:${closed}`;
    const el = box.current;
    if (was.current.key !== key) was.current = { key, height: el?.offsetHeight ?? 0 };
    else was.current.height = glide(el, was.current.height);
  });

  // A raw input is a number in a small screen: typing a new one pins it, and the factory is built around that amount.
  const rawField = (item: string, full: boolean) => {
    const it = data.items[item];
    const r = result.raw.find((x) => x.item === item);
    const isPinned = fixed[item] !== undefined;
    return (
      <span className={`raw-amount edit${isPinned ? ' pinned' : ''}`} title={`${name(it)}: ${t('pinHint')}`}>
        <RateInput
          value={Math.round((fixed[item] ?? r?.rate ?? 0) * 100) / 100}
          label={`${t('rawInput')}: ${name(it)}`}
          onChange={(v) => v > 0 && setFixed(item, v)}
        />
        {full && t('perMin')}
        {isPinned && (
          <button
            type="button"
            className="icon-button unpin"
            aria-label={`${t('unpin')}: ${name(it)}`}
            onClick={() => setFixed(item, undefined)}
          >
            ×
          </button>
        )}
      </span>
    );
  };

  return (
    <div ref={box} className={`summary ${closed ? 'closed' : ''}`}>
      {closed ? (
        // Folded: the three headline numbers on one line, the whole line opens it again.
        <button
          type="button"
          className="summary-line"
          aria-expanded={false}
          onClick={(e) => fold(e.currentTarget.closest<HTMLElement>('.summary'), ['height'], () => set({ summaryClosed: false }))}
        >
          <span>
            {t('power')} <b className="power">{num(x.machinePower + x.extractionPower)}</b> MW
          </span>
          <span>
            {t('machines')} <b>{x.machines}</b>
          </span>
          <span>
            {t('extractors')} <b>{x.extractors}</b>
          </span>
          <span className="summary-line-more">
            {t('showTotals')}
            <Glyph name="chevronDown" size={16} />
          </span>
        </button>
      ) : null}
      {!closed && (
        // biome-ignore lint/a11y/noNoninteractiveTabindex: a scrolling area has to be reachable by keyboard
        <div className="readouts" tabIndex={0}>
          <TotalTiles result={result} extraction={extraction} />
          {/* Raw input and Surplus are rows of one tile, each with its label on the left. */}
          {rows && (
            <div className="readout wide">
              {/* On a Manual floor the raw resources are what its own miners and pumps bring in: read, not typed. */}
              {result.raw.length > 0 && (
                <FlowRow label={hand ? t('mined') : t('rawInput')} list={result.raw} edit={hand ? undefined : rawField} />
              )}
              {result.surplus.length > 0 && (
                <FlowRow label={t('surplus')} list={result.surplus} extra={<SinkPoints list={result.surplus} />} />
              )}
              {pinned && (
                <span className="raw-pin-actions">
                  <button
                    type="button"
                    className="text-button"
                    title={t('makeDefaultHint')}
                    onClick={() => updatePlan(keepScaled(result.targets))}
                  >
                    {t('makeDefault')}
                  </button>
                  <button type="button" className="text-button" onClick={() => updatePlan({ fixed: {}, have: undefined })}>
                    {t('unpinAll')}
                  </button>
                </span>
              )}
            </div>
          )}
        </div>
      )}
      {pinned && (
        <div className="scaled" role="status">
          <span className="scaled-title">
            {t('scaledBanner')} <b>×{num(result.scale)}</b>
          </span>
          <span className="scaled-chips">
            {result.targets.map((x) => (
              <span key={x.item} className="chip" title={name(data.items[x.item])}>
                <Icon id={x.item} size={20} />
                {num(x.rate)}
                {t('perMin')}
              </span>
            ))}
          </span>
          {!!result.heldByPins?.length && (
            <span className="pin-held">
              {t('pinHeld')}
              {result.heldByPins.map((id) => {
                const r = recipeById.get(id);
                return r ? (
                  <span key={id} className="chip">
                    <Icon id={r.outputs[0].item} size={24} />
                    {recipeLabel(name(r), r.kind)}
                  </span>
                ) : null;
              })}
            </span>
          )}
        </div>
      )}
      {result.missing.length > 0 && result.recipes.length > 0 && (
        <div className="missing-banner" role="alert">
          <span className="missing-title">{t('missing')}</span>
          <MissingList missing={result.missing} />
        </div>
      )}
    </div>
  );
}

/**
 * The totals' fold handle: a small tab hanging from the middle of the strip's lower edge, over the floor, so it takes
 * no room from the readouts.
 */
export function SummaryHandle() {
  const { t } = useT();
  const closed = useStore((s) => s.summaryClosed);
  const set = useStore((s) => s.set);
  return (
    <button
      type="button"
      className="summary-handle"
      aria-expanded={!closed}
      aria-label={closed ? t('showTotals') : t('hideTotals')}
      title={closed ? t('showTotals') : t('hideTotals')}
      onClick={() => fold(document.querySelector<HTMLElement>('.summary'), ['height'], () => set({ summaryClosed: !closed }))}
    >
      <Glyph name={closed ? 'chevronDown' : 'chevronUp'} size={22} />
    </button>
  );
}
