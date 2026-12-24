import { expect, it } from 'vitest';
import { cleanBuilds, cleanSettings } from './saved.ts';
import { DEFAULT_HOTKEY } from './hotkey.ts';

const base = { hotkey: DEFAULT_HOTKEY };
it('réglages : une bonne valeur est gardée telle quelle, une mauvaise ignorée', () => {
  const good = { hotkey: 'mouse:4', position: { x: -10, y: 5 }, buildFiles: { 'a.build': 'x' }, hover: false, market: true, collect: false, account: 'moi#1' };
  expect(cleanSettings(base, good)).toEqual(good);
  expect(cleanSettings(base, { hotkey: DEFAULT_HOTKEY })).toEqual(base); // la touche par défaut a bien la forme attendue
  expect(cleanSettings(base, { hotkey: 5, position: { x: 'a' }, buildFiles: [], hover: 'oui', market: 'oui', account: 7 })).toEqual(base);
  for (const raw of [null, [], 3, 'x']) expect(cleanSettings(base, raw)).toEqual(base);
});
it('builds : ceux qui sont abîmés sont ignorés, les autres gardés', () => {
  const b = { key: 'k', name: 'n', site: 's', code: 'c', at: 'd', stage: 2 };
  expect(cleanBuilds({ builds: [b, null, 5, { key: 1 }], current: 'k', fileStages: { a: 1, b: 'x' } })).toEqual({ builds: [b], current: 'k', fileStages: { a: 1 } });
  for (const raw of [null, [], { builds: { a: 1 } }]) expect(cleanBuilds(raw)).toEqual({ builds: [] });
});
