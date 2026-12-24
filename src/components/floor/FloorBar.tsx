import type { ReactNode } from 'react';
import { useT } from '../../lib/i18n';
import { useStore } from '../../store';
import { Glyph } from '../Glyph';
import { ViewMenu } from '../ViewMenu';

/** The bar along the floor's bottom: the view switch with its fold button, then the floor's own controls, put away while folded. */
export function FloorBar({ children }: { children: ReactNode }) {
  const { t } = useT();
  const folded = useStore((s) => !!s.floorFolded);
  const set = useStore((s) => s.set);
  const label = folded ? t('showTools') : t('hideTools');
  return (
    <div className="floor-controls">
      <div className="floor-group">
        <ViewMenu />
        <button
          type="button"
          className="tool-button floor-fold"
          aria-expanded={!folded}
          aria-label={label}
          title={label}
          onClick={() => set({ floorFolded: !folded })}
        >
          <Glyph name={folded ? 'chevronRight' : 'chevronLeft'} size={20} />
        </button>
      </div>
      {!folded && children}
    </div>
  );
}
