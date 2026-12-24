import { useState } from 'react';
import { useT } from '../../lib/i18n';
import { canRedo, canUndo } from '../../lib/model/history';
import { PHONE, useMediaQuery } from '../../lib/useMediaQuery';
import { Glyph, type GlyphName } from '../Glyph';
import type { ModelHost } from './ModelEditor';

/** A square button with a line icon; its name shows on hover and is read out. */
function Tool({
  icon,
  label,
  title,
  onClick,
  disabled,
  pressed,
}: {
  icon: GlyphName;
  label: string;
  title?: string;
  onClick: () => void;
  disabled?: boolean;
  pressed?: boolean;
}) {
  return (
    <button
      type="button"
      className="tool-button"
      aria-label={label}
      title={title ?? label}
      disabled={disabled}
      aria-pressed={pressed}
      onClick={onClick}
    >
      <Glyph name={icon} size={22} />
    </button>
  );
}

/** Undo and redo side by side, tidying up, and the numbers on or off. In the floor's bottom bar on a wide screen;
    on a phone they would push that bar onto two rows, so there they stay over the floor's top edge. */
export function ModelTools({ host, onTidy }: { host: ModelHost; onTidy: () => void }) {
  const { t } = useT();
  const { model } = host;
  const numbers = model.calc !== 'off';
  return (
    <>
      <div className="floor-group">
        <div className="tool-group">
          <Tool icon="undo" label={t('undo')} title={t('undoKey')} disabled={!canUndo(host.key)} onClick={host.undo} />
          <Tool icon="redo" label={t('redo')} title={t('redoKey')} disabled={!canRedo(host.key)} onClick={host.redo} />
        </div>
      </div>
      <div className="floor-group">
        <div className="tool-group">
          <Tool icon="tidy" label={t('tidy')} disabled={model.nodes.length === 0} onClick={onTidy} />
          <Tool
            icon={numbers ? 'eye' : 'eyeOff'}
            label={t('numbers')}
            title={numbers ? t('hideNumbers') : t('showNumbers')}
            pressed={numbers}
            onClick={() => host.edit((x) => ({ ...x, calc: numbers ? 'off' : 'basic' }))}
          />
        </div>
      </div>
    </>
  );
}

/** Over the hand-built floor: what an output with no belt does, and on a phone the tools too. */
export function ModelToolbar({ host, onTidy, unbounded }: { host: ModelHost; onTidy: () => void; unbounded?: boolean }) {
  const { t } = useT();
  const narrow = useMediaQuery(PHONE);
  const { model } = host;
  const [drawer, setDrawer] = useState(false);
  const setStall = (on: boolean) =>
    host.edit((x) => {
      const { stall: _, ...rest } = x;
      return on ? { ...rest, stall: true } : rest;
    });
  return (
    <div className="model-toolbar">
      {narrow && <ModelTools host={host} onTidy={onTidy} />}
      <div className="open-outputs" data-open={drawer ? '' : undefined}>
        {/* A drawer: the tab names the setting and the choice it holds; opened, the two choices slide out beside it. */}
        <button
          type="button"
          className="drawer-tab"
          id="open-outputs-label"
          aria-expanded={drawer}
          aria-controls="open-outputs-drawer"
          onClick={() => setDrawer(!drawer)}
        >
          <span className="tool-label">{t('openOutputs')}</span>
          <span className="drawer-now">{model.stall ? t('openFill') : t('openLeftOver')}</span>
          <span className="drawer-arrow" aria-hidden>
            ›
          </span>
        </button>
        <div className="drawer-slide" id="open-outputs-drawer" inert={!drawer}>
          <div className="drawer-inner">
            <div className="segmented" role="radiogroup" aria-labelledby="open-outputs-label">
              <button type="button" role="radio" aria-checked={!model.stall} title={t('openLeftOverHint')} onClick={() => setStall(false)}>
                {t('openLeftOver')}
              </button>
              <button type="button" role="radio" aria-checked={!!model.stall} title={t('openFillHint')} onClick={() => setStall(true)}>
                {t('openFill')}
              </button>
            </div>
          </div>
        </div>
      </div>
      {unbounded && <span className="run-state bad">{t('unboundedHint')}</span>}
    </div>
  );
}
