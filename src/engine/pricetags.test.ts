import { describe, expect, it } from 'vitest';
import { loadLang } from './loadPatch.ts';
import { gemLevel, iconTags, menuOpen, onlyBest, priceTags, pricedNames, steady, type PriceTag, type ScreenLine, titleKey, uncovered } from './pricetags.ts';
import type { Prices } from './prices.ts';

const lang = loadLang('fr');
const prices: Prices = {
  league: 'X', at: 0, exPerDiv: 300, ids: {}, images: {},
  items: { 'Exalted Orb': { div: 1 / 300, volume: 50 }, 'Divine Orb': { div: 1, volume: 50 }, "Armourer's Scrap": { div: 0.01, volume: 0 } },
};
const names = pricedNames(prices, lang);
let row = 0; // chaque ligne loin de la précédente
const line = (t: string): ScreenLine => ({ t, x: 0, y: (row += 100), w: 10, h: 10 });
const fr = (en: string) => Object.entries(lang.bases).find(([, e]) => e === en)![0];
const read = (...t: string[]) => priceTags(t.map(line), names, prices);

describe('prix au survol', () => {
  it('nom entier, en capitales ou avec un accent mal lu', () => {
    expect(read('ORBE EXALTÉ')[0]).toMatchObject({ name: 'Exalted Orb', count: 1, best: false });
    expect(read('ORBE EXALTE')).toHaveLength(1);
  });
  it('quantité devant le nom, « 1x » lu « lx » ; la plus chère est marquée ; peu d\'échanges : incertain', () => {
    const tags = read(`6x ${fr("Armourer's Scrap")}`, 'lx Orbe divin', '1x Orbe exalté');
    expect(tags.map((t) => [t.count, t.best, t.unsure])).toEqual([[6, false, true], [1, true, false], [1, false, false]]);
    expect(tags[0]!.div).toBeCloseTo(0.06);
  });
  it('ce que paie le marchand (« Prix de vente : 3x Orbe exalté ») n\'est pas un prix ; positions lues en jeu', () => {
    const sale = [at('DE VENTE :', 1312, 468, 120, 20), at('3X ORBE EXALTÉ', 1234, 505, 190, 20)];
    expect(priceTags(sale, names, prices)).toEqual([]);
    expect(priceTags([...sale, at('ORBE DIVIN', 1300, 100, 134, 16)], names, prices).map((t) => t.name)).toEqual(['Divine Orb']);
  });
  // positions et textes lus sur l'écran d'échange du joueur, 22/12/2026
  const at = (t: string, x: number, y: number, w: number, h = 22): ScreenLine => ({ t, x, y, w, h });
  const runes: Prices = { ...prices, items: { 'Resolve Rune': { div: 0.01, volume: 9 }, 'Greater Resolve Rune': { div: 0.03, volume: 9 }, 'Perfect Iron Rune': { div: 0.5, volume: 9 } } };
  const runeNames = pricedNames(runes, lang);
  it('nom sur deux lignes : prix du nom entier, posé sur l\'image à gauche', () => {
    const tags = priceTags([at('Rune de la Résolution', 1191, 230, 215), at('majeure', 1190, 258, 80), at('Rune de la Résolution', 894, 243, 215)], runeNames, runes);
    expect(tags.map((t) => [t.name, t.onItem, t.line.x])).toEqual([['Resolve Rune', true, 838], ['Greater Resolve Rune', true, 1134]]);
    expect(Math.abs(tags[1]!.line.y + tags[1]!.line.h / 2 - 254)).toBeLessThan(5);
  });
  it('texte plus gros que prévu pour l\'écran : jamais le prix de la version normale', () => {
    expect(priceTags([at('Rune de la Résolution', 1191, 230, 215), at('majeure', 1190, 258, 80)], runeNames, runes, 53).map((t) => t.name)).toEqual(['Greater Resolve Rune']);
  });
  it('« majeure » pas lue du tout : rien, sauf si la hauteur montre que le nom tient sur une ligne', () => {
    const other = [at('Rune du Fer', 894, 230, 120), at('parfaite', 893, 258, 80)];
    expect(priceTags([at('Rune de la Résolution', 1191, 230, 215), ...other], runeNames, runes).map((t) => t.name)).toEqual(['Perfect Iron Rune']);
    expect(priceTags([at('Rune de la Résolution', 1191, 243, 215), ...other], runeNames, runes).map((t) => t.name).sort()).toEqual(['Perfect Iron Rune', 'Resolve Rune']);
  });
  it('unique : nom et base lus, sinon rien (la base change le prix) ; corrompu : incertain', () => {
    const u: Prices = { ...prices, items: { 'Tidebreaker|Pointed Maul': { div: 0.02, volume: Infinity }, 'Tidebreaker|Runeforged Pointed Maul': { div: 1.4, volume: Infinity } } };
    const n = pricedNames(u, lang), base = fr('Pointed Maul').toUpperCase(), name = lang.uniques!['Tidebreaker']!.toUpperCase();
    const tip = [at(name, 1297, 9, 200, 24), at(base, 1259, 41, 276, 24)];
    expect(priceTags(tip, n, u).map((t) => [t.div, t.unsure, t.onItem ?? false])).toEqual([[0.02, false, false]]);
    expect(priceTags([...tip, at('CORROMPU', 1340, 500, 110)], n, u)[0]!.unsure).toBe(true);
    expect(priceTags([tip[0]!], n, u)).toEqual([]);
  });
  it('version sans prix connu : rien, surtout pas le prix de la version normale', () => {
    expect(priceTags([at('Rune de la Résolution', 597, 716, 215), at('parfaite', 596, 742, 80)], runeNames, runes)).toEqual([]);
  });
  it('ligne lue en deux morceaux', () => {
    expect(priceTags([at('Run', 597, 605, 35), at('e du Fer parfaite', 635, 603, 165)], runeNames, runes).map((t) => t.name)).toEqual(['Perfect Iron Rune']);
  });
  it('une lettre perdue à la lecture : le seul nom possible ; un chiffre perdu : rien', () => {
    expect(priceTags([at('une de la Résolution', 609, 1140, 205), at('majeure', 596, 1165, 80)], runeNames, runes).map((t) => t.name)).toEqual(['Greater Resolve Rune']);
    const gems = new Map([['GEMMEBRUTEDAPTITUDENIVEAU19', 'Resolve Rune']]);
    expect(priceTags([line("Gemme brute d'aptitude (niveau 1)")], gems, runes)).toEqual([]);
  });
  it('objet reconnu à son image : prix à l\'unité sur sa case, la plus chère marquée, rien sans prix', () => {
    const icons = [{ name: 'Exalted Orb', x: 5, y: 6 }, { name: 'Divine Orb', x: 75, y: 6 }, { name: 'Inconnu', x: 145, y: 6 }];
    expect(iconTags(icons, 70, prices).map((t) => [t.name, t.best, t.onItem, t.line.x, t.line.w])).toEqual([['Exalted Orb', false, true, 5, 70], ['Divine Orb', true, true, 75, 70]]);
  });
  it('rien pour une phrase qui contient le nom, un autre objet ou une ligne vide', () => {
    expect(read('Utilisez un Orbe exalté pour améliorer un objet', 'Masque mortuaire', '', '12x')).toEqual([]);
  });
});

describe('prix stables d\'une lecture à l\'autre', () => {
  const tag = (name: string, x: number, onItem = true): PriceTag => ({ name, count: 1, div: 1, unsure: false, best: false, onItem, line: { t: name, x, y: 100, w: 70, h: 70 } });
  it('une lecture ratée garde le prix une fois, deux le retirent', () => {
    const a = tag('Divine Orb', 100), b = tag('Vaal Orb', 200);
    expect(steady([a, b], [a])).toEqual({ tags: [a, b], again: true });
    expect(steady([a], [a])).toEqual({ tags: [a], again: false });
  });
  it('objet remplacé au même endroit, ou info-bulle déplacée : l\'ancien prix part tout de suite', () => {
    expect(steady([tag('Divine Orb', 100)], [tag('Vaal Orb', 103)]).tags.map((t) => t.name)).toEqual(['Vaal Orb']);
    expect(steady([tag('Divine Orb', 100, false)], [tag('Divine Orb', 400, false)]).tags).toHaveLength(1);
  });
});

describe('équipement déjà cherché', () => {
  it('son prix revient quand son info-bulle (nom, puis base) s\'affiche, pas pour un autre objet de même base', () => {
    const id = 'rare:x', p = { league: 'X', at: 0, exPerDiv: 300, ids: {}, images: {}, items: { [id]: { div: 2, volume: 1 } } };
    const names = new Map([[titleKey('Parade charognarde', 'Pavois vaal'), id]]);
    const tip = (name: string) => [{ t: name, x: 900, y: 200, w: 300, h: 26 }, { t: 'PAVOIS VAAL', x: 960, y: 232, w: 180, h: 26 }];
    expect(priceTags(tip('PARADE CHAROGNARDE'), names, p).map((t) => t.name)).toEqual([id]);
    expect(priceTags(tip('ÉGIDE CHAROGNARDE'), names, p)).toEqual([]);
  });
  it('nom connu mais sans prix : signalé, rien d\'affiché', () => {
    const missing: string[] = [], p = { league: 'X', at: 0, exPerDiv: 300, ids: {}, images: { 'Crimson Iron': 'u' }, items: {} };
    expect(priceTags([{ t: 'FER CRAMOISI', x: 0, y: 0, w: 200, h: 26 }], pricedNames(p, { bases: { 'Fer cramoisi': 'Crimson Iron' }, stats: {} }), p, 70, (n) => missing.push(n))).toEqual([]);
    expect(missing).toEqual(['Crimson Iron']);
  });
});

describe('menu ouvert', () => {
  const at = (t: string, y: number) => [{ t, x: 500, y, w: 200, h: 20 }];
  it('barre de boutons ou titre du menu : oui ; carte, coffre au sol, même mot ailleurs : non', () => {
    expect([at('L Editer la recherche', 1397), at('B Fermer', 1397), at('INVENTAIRE', 117), at("MARCHÉ D'ÉCHANGE", 151)].map((l) => menuOpen(l, 0, 1440))).toEqual([true, true, true, true]);
    expect([at('RÉSERVE', 277), at("Marché d'échange", 905), at('Ramasser', 700), at('Orbe royal', 700), []].map((l) => menuOpen(l, 0, 1440))).toEqual([false, false, false, false, false]);
    expect(menuOpen([], 3, 1440)).toBe(true);
    // écran du jeu placé plus bas ou plus haut qu'un autre : les hauteurs lues partent du haut de l'écran principal
    expect([1440, -1440].map((top) => menuOpen(at('INVENTAIRE', top + 117), 0, 1440, top))).toEqual([true, true]);
    expect([1440, -1440].map((top) => menuOpen(at('Ramasser', top + 700), 0, 1440, top))).toEqual([false, false]);
    expect(menuOpen(at('INVENTAIRE', -1440 + 900), 0, 1440, -1440)).toBe(false);
  });
});
describe('onglets Gemmes et Essence', () => {
  const at = (t: string, x: number, y: number) => ({ t, x, y, w: 80, h: 15 });
  it('niveau d\'une gemme brute : le dernier titre au-dessus ; onglet trié autrement : rien', () => {
    const lines = [at('NIVEAU : 16', 350, 320), at('NIVEAU : 15', 350, 427)];
    expect([gemLevel(468, 347, lines, 70), gemLevel(1043, 454, lines, 70), gemLevel(340, 300, lines, 70)]).toEqual([16, 15, null]);
    expect(gemLevel(468, 500, [...lines, at('RANG : 3', 350, 480)], 70)).toBeNull();
  });
  it('objets à égalité : la voisine sûre de la rangée départage, sinon une fourchette incertaine', () => {
    const item = (div: number) => ({ div, volume: 100 });
    const items = { 'Lesser Essence of Ice': item(1), 'Lesser Essence of Ruin': item(3), 'Essence of Ruin': item(5) };
    const p = { league: '', at: 0, exPerDiv: 1, ids: Object.fromEntries(Object.keys(items).map((k) => [k, k])), items } as never;
    const tie = { name: 'Lesser Essence of Ice', alt: ['Lesser Essence of Ruin'], x: 0, y: 0, w: 60, h: 60 };
    const seen = (icons: Parameters<typeof iconTags>[0]) => iconTags(icons, 70, p).map((t) => [t.name, t.div, t.high]);
    expect(seen([tie, { name: 'Essence of Ruin', x: 72, y: 0, w: 60, h: 60 }])).toEqual([['Lesser Essence of Ruin', 3, undefined], ['Essence of Ruin', 5, undefined]]);
    expect(seen([tie])).toEqual([['Lesser Essence of Ice', 1, 3]]);
  });
});

describe('info-bulle par-dessus des objets', () => {
  it('le prix des objets recouverts part, celui des voisins et de l\'info-bulle reste', () => {
    const line = (t: string, x: number, y: number, w: number) => ({ t, x, y, w, h: 20 });
    const tag = (name: string, x: number, y: number, onItem = true) => ({ name, count: 1, div: 1, unsure: false, best: false, onItem, line: { t: name, x, y, w: 70, h: 70 } });
    const title = line('SERRES', 950, 100, 100), lines = [title, line('GANTS', 960, 150, 80), line('+30 DE VIE MAXIMALE', 700, 220, 600), line('ANGE', 960, 600, 80)];
    const tags = [tag('sous le texte', 720, 215), tag('sous le bord', 1290, 120), tag('à côté', 1330, 120), tag('plus bas', 960, 400), tag('SERRES', 950, 100, false)];
    expect(uncovered(tags, [title], lines, 1440).map((t) => t.name)).toEqual(['à côté', 'plus bas', 'SERRES']);
    expect(uncovered(tags, [], lines, 1440)).toHaveLength(5);
  });
});

describe('le plus cher', () => {
  const tag = (name: string, div: number, best = false): PriceTag => ({ name, count: 1, div, unsure: false, best, line: line(name) });
  it('un seul en évidence, même entre objets reconnus à l\'image et noms lus', () => {
    expect(onlyBest([tag('a', 1), tag('b', 2, true), tag('c', 5, true)]).map((t) => t.best)).toEqual([false, false, true]);
    expect(onlyBest([tag('a', 1, true)]).map((t) => t.best)).toEqual([false]);
    expect(onlyBest([tag('lu:x', 0), tag('a', 1, true)]).map((t) => t.best)).toEqual([false, false]); // prix écrit en toutes lettres : pas comparable
  });
});
