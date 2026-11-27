import { useEffect, useState } from 'react';
import { type Category, type CodexIndex, type Page, parsePage, useCodex } from '../lib/codex';
import { useT } from '../lib/i18n';
import { useStore } from '../store';
import { GuidePage } from './CodexGuides';
import { Glyph } from './Glyph';
import { Icon } from './Icon';
import { CATALOGS, CATEGORY_ICON, categoryOf, CodexHits, countOf, Home, CategoryPage, remember } from './codex/browse';
import { ItemPage } from './codex/ItemPage';
import { BuildingPage } from './codex/BuildingPage';
import { CreaturePage, VehiclePage } from './codex/OtherPages';
import { SchematicPage } from './codex/SchematicPage';
import { CodexLink } from './codex/route';
export { CodexLink, goCodex, useCodexRoute } from './codex/route';

/** The Codex's side panel: a search over every page, and the categories. */
export function CodexNav() {
  const { t } = useT();
  const index = useCodex();
  const page = parsePage(useStore((s) => s.codexPage));
  const [query, setQuery] = useState('');
  const current = categoryOf(page, index);

  return (
    <div className="panel-body codex-nav">
      <div className="codex-nav-head">
        <CodexLink page={{ kind: 'home' }} className="codex-home-link">
          <Glyph name="book" size={22} />
          {t('codex')}
        </CodexLink>
        <input
          className="search"
          type="search"
          placeholder={t('codexSearch')}
          aria-label={t('codexSearch')}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      {query.trim() ? (
        <CodexHits index={index} query={query} />
      ) : (
        <div className="codex-catalogs">
          {CATALOGS.map(([group, cats]) => (
            <section key={group} className="codex-catalog">
              <div className="codex-catalog-head">{t(`codexGroup_${group}` as 'codexGroup_items')}</div>
              <div className="codex-cats">
                {cats.map((c) => (
                  <CategoryRow key={c} cat={c} current={current === c} index={index} />
                ))}
              </div>
            </section>
          ))}
          <div className="codex-cats">
            <CategoryRow cat="guides" current={current === 'guides'} index={index} />
          </div>
        </div>
      )}
    </div>
  );
}

function CategoryRow({ cat, current, index }: { cat: Category; current: boolean; index: CodexIndex | undefined }) {
  const { t } = useT();
  return (
    <CodexLink page={{ kind: 'cat', id: cat }} className={`codex-cat${current ? ' current' : ''}`}>
      <Icon id={CATEGORY_ICON[cat]} size={34} />
      <span className="codex-cat-name">{t(`cat_${cat}`)}</span>
      {index && <span className="codex-cat-count">{countOf(cat, index)}</span>}
    </CodexLink>
  );
}

/** The page on the floor. */

export function CodexPage() {
  const { t } = useT();
  const index = useCodex();
  const key = useStore((s) => s.codexPage);
  const page = parsePage(key);
  useEffect(() => {
    if (key && page.kind !== 'cat') remember(key);
  }, [key, page.kind]);
  if (!index) return <div className="floor-message">{t('codexLoading')}</div>;
  return (
    <div className="codex-scroll" key={key}>
      <article className={`codex-page${page.kind === 'cat' && (page.id === 'research' || page.id === 'milestones') ? ' wide' : ''}`}>
        <Crumbs page={page} index={index} />
        {page.kind === 'home' && <Home index={index} />}
        {page.kind === 'cat' && <CategoryPage cat={page.id} index={index} />}
        {page.kind === 'item' && <ItemPage id={page.id} index={index} />}
        {page.kind === 'building' && <BuildingPage id={page.id} index={index} />}
        {page.kind === 'vehicle' && <VehiclePage id={page.id} index={index} />}
        {page.kind === 'schematic' && <SchematicPage id={page.id} index={index} />}
        {page.kind === 'guide' && <GuidePage id={page.id} />}
        {page.kind === 'creature' && <CreaturePage id={page.id} index={index} />}
      </article>
    </div>
  );
}

function Crumbs({ page, index }: { page: Page; index: CodexIndex }) {
  const { t } = useT();
  if (page.kind === 'home') return null;
  const cat = categoryOf(page, index);
  return (
    <nav className="codex-crumbs" aria-label={t('codex')}>
      <CodexLink page={{ kind: 'home' }}>{t('codex')}</CodexLink>
      {cat && page.kind !== 'cat' && (
        <>
          <span aria-hidden>›</span>
          <CodexLink page={{ kind: 'cat', id: cat }}>{t(`cat_${cat}`)}</CodexLink>
        </>
      )}
    </nav>
  );
}
