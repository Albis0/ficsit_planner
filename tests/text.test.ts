import { expect, test } from 'bun:test';
import { minerLabel, recipeLabel, searchKey } from '../src/lib/text';

test('the alternate marker is dropped however a language writes it', () => {
  for (const [label, short] of [
    ['Alternate: Cast Screw', 'Cast Screw'],
    ['替代：粘合铁板', '粘合铁板'],
    ['代替: 接着鉄板', '接着鉄板'],
    ['Plaque de fer adhérente (alternative)', 'Plaque de fer adhérente'],
    ['Литий (дод. кресленик)', 'Литий'],
  ])
    expect(recipeLabel(label, 'alternate')).toBe(short);
  expect(recipeLabel('Water (packaged)', 'standard')).toBe('Water (packaged)');
});

test('a miner is shortened to its level in any language', () => {
  // Chinese writes it in front.
  expect(minerLabel({ id: 'Build_MinerMk2_C', name: '2级采矿机' })).toBe('2级');
  // Ukrainian ends in a bare number, which says nothing on its own.
  expect(minerLabel({ id: 'Build_MinerMk2_C', name: 'Бурильник 2' })).toBe('Mk.2');
  // Where the game writes the level its own way at the end, that is kept.
  expect(minerLabel({ id: 'Build_MinerMk2_C', name: 'Madenci V.2' })).toBe('V.2');
  expect(minerLabel({ id: 'Build_MinerMk2_C', name: 'Буровая установка ур. 2' })).toBe('ур. 2');
  expect(minerLabel({ id: 'Build_WaterPump_C', name: 'Wasserpumpe' })).toBe('Wasserpumpe');
});

test('search ignores accents and the Turkish dotless i', () => {
  expect(searchKey('Isı Alıcı')).toBe(searchKey('isi alici'));
  expect(searchKey('İngot')).toBe('ingot');
});
