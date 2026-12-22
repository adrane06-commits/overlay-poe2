import { describe, expect, it } from 'vitest';
import { loadLang } from './loadPatch.ts';
import { iconTags, priceTags, pricedNames, type ScreenLine } from './pricetags.ts';
import type { Prices } from './prices.ts';

const lang = loadLang('fr');
const prices: Prices = {
  league: 'X', at: 0, exPerDiv: 300, ids: {}, images: {},
  items: { 'Exalted Orb': { div: 1 / 300, volume: 50 }, 'Divine Orb': { div: 1, volume: 50 }, "Armourer's Scrap": { div: 0.01, volume: 0 } },
};
const names = pricedNames(prices, lang);
const line = (t: string): ScreenLine => ({ t, x: 0, y: 0, w: 10, h: 10 });
const fr = (en: string) => Object.entries(lang.bases).find(([, e]) => e === en)![0];
const read = (...t: string[]) => priceTags(t.map(line), names, prices);

describe('prix au survol', () => {
  it('nom entier, en capitales ou avec un accent mal lu', () => {
    expect(read('ORBE EXALTÉ')[0]).toMatchObject({ name: 'Exalted Orb', count: 1, best: false });
    expect(read('Orbe exalte')).toHaveLength(1);
  });
  it('quantité devant le nom, « 1x » lu « lx » ; la plus chère est marquée ; peu d\'échanges : incertain', () => {
    const tags = read(`6x ${fr("Armourer's Scrap")}`, 'lx Orbe divin', '1x Orbe exalté');
    expect(tags.map((t) => [t.count, t.best, t.unsure])).toEqual([[6, false, true], [1, true, false], [1, false, false]]);
    expect(tags[0]!.div).toBeCloseTo(0.06);
  });
  it('ce que paie le marchand (« Prix de vente : 3x Orbe exalté ») n\'est pas un prix ; positions lues en jeu', () => {
    const at = (t: string, x: number, y: number, w: number, h: number): ScreenLine => ({ t, x, y, w, h });
    const sale = [at('DE VENTE :', 1312, 468, 120, 20), at('3X ORBE EXALTÉ', 1234, 505, 190, 20)];
    expect(priceTags(sale, names, prices)).toEqual([]);
    expect(priceTags([...sale, at('ORBE DIVIN', 1300, 100, 134, 16)], names, prices).map((t) => t.name)).toEqual(['Divine Orb']);
  });
  it('objet reconnu à son image : prix à l\'unité sur sa case, la plus chère marquée, rien sans prix', () => {
    const icons = [{ name: 'Exalted Orb', x: 5, y: 6 }, { name: 'Divine Orb', x: 75, y: 6 }, { name: 'Inconnu', x: 145, y: 6 }];
    expect(iconTags(icons, 70, prices).map((t) => [t.name, t.best, t.onItem, t.line.x, t.line.w])).toEqual([['Exalted Orb', false, true, 5, 70], ['Divine Orb', true, true, 75, 70]]);
  });
  it('rien pour une phrase qui contient le nom, un autre objet ou une ligne vide', () => {
    expect(read('Utilisez un Orbe exalté pour améliorer un objet', 'Masque mortuaire', '', '12x')).toEqual([]);
  });
});
