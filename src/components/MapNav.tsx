import { data } from '../lib/data';
import { useT } from '../lib/i18n';
import { PURITIES } from '../lib/extraction';
import { type Layer, LAYER_GROUPS, LAYER_ITEM, LAYER_RING, CREATURE_RING, layerCount, layerOfItem, useWorld } from '../lib/finds';
import { DEFAULT_MAP_FILTER, MAP_GROUPS, nodesUnknown, purityCounts, worldNodes } from '../lib/world';
import { PICKED_LAYERS } from '../lib/save/map';
import type { SaveInfo } from '../lib/save/apply';
import { useStore } from '../store';
import { useState } from 'react';
import { Glyph } from './Glyph';
import { Icon } from './Icon';

/** Whether a resource has nodes on the map. */
export const onMap = (item: string) => worldNodes(useStore.getState().save?.map).some((n) => n.item === item);

/** The nodes the Map page shows for the open world: its save's when the game has random nodes, and until that save is imported only the geysers. */
export function useMapNodes() {
  const map = useStore((s) => s.save?.map);
  const random = useStore((s) => s.randomNodes);
  return { nodes: worldNodes(map, random), unknown: nodesUnknown(map, random) };
}

/** Whether an item has points of its own on the map: a resource's nodes, or a find like somersloops. */
export const onMapAny = (item: string) => onMap(item) || !!layerOfItem(item);

/**
 * Opens the map on one resource, find or creature: everything else hidden, every purity shown, the view framed
 * on its points.
 */
export function openMapOn(id: string) {
  const all = MAP_GROUPS.flatMap((g) => g.items);
  const layer = onMap(id) ? undefined : (layerOfItem(id) ?? id);
  useStore.getState().set({
    mode: 'map',
    pane: 'floor',
    inspect: undefined,
    mapFilter: {
      hidden: layer ? all : all.filter((i) => i !== id),
      purities: [0, 1, 2],
      layers: layer ? [layer] : [],
      picked: useStore.getState().mapFilter.picked,
    },
    mapFocus: layer ?? id,
  });
}

/** The save's pickups on the map: how many of all, and for each find (what the Picked up setting does to them is the buttons). */
function SaveCard({ info }: { info: SaveInfo }) {
  const { t, num } = useT();
  const world = useWorld();
  const filter = useStore((s) => s.mapFilter);
  const set = useStore((s) => s.set);
  const [open, setOpen] = useState(false);
  const rows = PICKED_LAYERS.map((l) => ({
    l,
    got: info.map?.picked[l]?.length ?? 0,
    of: world ? layerCount(world, l) : 0,
  }));
  const got = rows.reduce((n, r) => n + r.got, 0);
  const of = rows.reduce((n, r) => n + r.of, 0);
  const bar = (n: number, total: number, ring?: string) => (
    <span className="map-save-bar" style={{ ['--ring' as string]: ring }}>
      <span style={{ width: `${total ? (100 * n) / total : 0}%` }} />
    </span>
  );
  return (
    <section className="map-save">
      <div className="map-save-head">
        <h3 className="map-save-title">{t('mapYourSave')}</h3>
        <span className="map-save-game">{t('mapSaveGame', { game: info.game, hours: num(Math.round(info.playSeconds / 3600)) })}</span>
      </div>
      <div className="map-save-total">
        <span>{t('mapPicked')}</span>
        <span>
          <strong>{num(got)}</strong> <small>{t('mapPickedOf', { total: num(of) })}</small>
        </span>
      </div>
      {bar(got, of)}
      <div className="segmented map-picked" role="radiogroup" aria-label={t('mapPicked')}>
        {(['grey', 'hide', 'show'] as const).map((p) => (
          <button
            key={p}
            type="button"
            role="radio"
            aria-checked={filter.picked === p}
            onClick={() => set({ mapFilter: { ...filter, picked: p } })}
          >
            {t(p === 'grey' ? 'mapPickedGrey' : p === 'hide' ? 'mapPickedHide' : 'mapPickedShow')}
          </button>
        ))}
      </div>
      <button type="button" className="map-save-more" aria-expanded={open} onClick={() => setOpen(!open)}>
        {t('mapPickedDetails')}
        <span className="map-save-chevron" aria-hidden />
      </button>
      {open && (
        <ul className="map-save-rows">
          {rows.map(({ l, got, of }) => (
            <li key={l}>
              <Icon id={LAYER_ITEM[l]} size={26} />
              <span className="map-save-name">{l === 'pod' ? t('whereHardDrive') : t(`layer_${l}`)}</span>
              <span className="map-save-n">
                {num(got)} / {num(of)}
              </span>
              {bar(got, of, LAYER_RING[l])}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** The map's panel: which purities show, and which resources, each with how many nodes of each purity it has. */
export function MapNav() {
  const { t, name, num } = useT();
  const world = useWorld();
  const filter = useStore((s) => s.mapFilter);
  const save = useStore((s) => s.save);
  const { nodes, unknown } = useMapNodes();
  const layers = new Set(filter.layers);
  const flip = (id: string) =>
    set({ mapFilter: { ...filter, layers: layers.has(id) ? filter.layers.filter((l) => l !== id) : [...filter.layers, id] } });
  const layerRow = (id: string, icon: string, label: string, ring: string) => (
    <li key={id}>
      <button type="button" className="map-item" aria-pressed={layers.has(id)} onClick={() => flip(id)}>
        <Icon id={icon} size={30} />
        <span className="map-item-name" title={label}>
          {label}
        </span>
        <span className="map-layer-count" style={{ ['--ring' as string]: ring }}>
          {world ? num(layerCount(world, id)) : ''}
        </span>
      </button>
    </li>
  );
  const set = useStore((s) => s.set);
  const hidden = new Set(filter.hidden);
  const all = MAP_GROUPS.flatMap((g) => g.items);

  const toggle = (item: string) =>
    set({ mapFilter: { ...filter, hidden: hidden.has(item) ? filter.hidden.filter((i) => i !== item) : [...filter.hidden, item] } });
  const purity = (p: number) =>
    set({
      mapFilter: {
        ...filter,
        purities: filter.purities.includes(p) ? filter.purities.filter((x) => x !== p) : [...filter.purities, p].sort(),
      },
    });

  return (
    <div className="panel-body map-nav">
      <h2 className="map-nav-title">
        <Glyph name="map" size={22} />
        {t('worldMap')}
      </h2>
      {save?.map && <SaveCard info={save} />}
      <section className="stack">
        <h3 className="section-title">{t('purity')}</h3>
        <div className="map-purities" role="group" aria-label={t('purity')}>
          {PURITIES.map((p, i) => (
            <button
              key={p}
              type="button"
              className={`map-purity purity-${i}`}
              aria-pressed={filter.purities.includes(i)}
              onClick={() => purity(i)}
            >
              <span className="map-dot" aria-hidden />
              {t(p)}
            </button>
          ))}
        </div>
      </section>
      {MAP_GROUPS.map((g) => (
        <section key={g.id} className="stack">
          <div className="section-head">
            <h3 className="section-title">{t(`mapGroup_${g.id}`)}</h3>
            {g.id === 'ores' && (
              <span className="map-bulk">
                <button
                  type="button"
                  className="text-button"
                  disabled={filter.hidden.length === 0}
                  onClick={() => set({ mapFilter: { ...filter, hidden: [] } })}
                >
                  {t('showAll')}
                </button>
                <button
                  type="button"
                  className="text-button"
                  disabled={filter.hidden.length === all.length}
                  onClick={() => set({ mapFilter: { ...filter, hidden: all } })}
                >
                  {t('hideAll')}
                </button>
              </span>
            )}
          </div>
          <ul className="map-items">
            {g.items.map((item) => {
              const [impure, normal, pure] = purityCounts(item, nodes);
              return (
                <li key={item}>
                  <button type="button" className="map-item" aria-pressed={!hidden.has(item)} onClick={() => toggle(item)}>
                    <Icon id={item === 'Desc_Geyser_C' ? 'Build_GeneratorGeoThermal_C' : item} size={30} />
                    <span className="map-item-name" title={item === 'Desc_Geyser_C' ? t('geyser') : name(data.items[item])}>
                      {item === 'Desc_Geyser_C' ? t('geyser') : name(data.items[item])}
                    </span>
                    {item === 'Desc_Geyser_C' || !unknown ? (
                      <span className="map-counts" title={`${t('impure')} ${impure} · ${t('normal')} ${normal} · ${t('pure')} ${pure}`}>
                        <span className="purity-0">{impure}</span>
                        <span className="purity-1">{normal}</span>
                        <span className="purity-2">{pure}</span>
                      </span>
                    ) : (
                      // A random-nodes world with no save: the planner's map is not its map.
                      <span className="map-counts">—</span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      {LAYER_GROUPS.map((g) => (
        <section key={g.id} className="stack">
          <h3 className="section-title">{t(`mapGroup_${g.id}`)}</h3>
          <ul className="map-items">
            {(g.layers as readonly Layer[]).map((l) => layerRow(l, LAYER_ITEM[l], t(`layer_${l}`), LAYER_RING[l]))}
          </ul>
        </section>
      ))}
      <section className="stack">
        <h3 className="section-title">{t('mapGroup_creatures')}</h3>
        {world ? (
          <ul className="map-items">{world.creatures.map((c) => layerRow(c.id, c.id, c.name, CREATURE_RING[c.family]))}</ul>
        ) : (
          <p className="hint">{t('mapLoading')}</p>
        )}
      </section>
      {(filter.hidden.length > 0 ||
        filter.purities.length < 3 ||
        filter.picked !== 'grey' ||
        filter.layers.join() !== DEFAULT_MAP_FILTER.layers.join()) && (
        <button type="button" className="text-button map-reset" onClick={() => set({ mapFilter: DEFAULT_MAP_FILTER })}>
          {t('resetFilter')}
        </button>
      )}
    </div>
  );
}
