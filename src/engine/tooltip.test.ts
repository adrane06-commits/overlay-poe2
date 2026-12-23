import { describe, expect, it } from 'vitest';
import { loadLang, loadPatch } from './loadPatch.ts';
import type { ScreenLine } from './pricetags.ts';
import { tooltipReader } from './tooltip.ts';

const read = tooltipReader(loadPatch('1.0.0'), loadLang('fr'));
const YELLOW = 0xfbf564, BLUE = 0x8faffb, ORANGE = 0xfa7c1c, GREY = 0xc0c0c0, MOD = 0xbabaf8, RUNE = 0xd3f0f8;
const tip = (rows: [string, number, number][]): ScreenLine[] => rows.map(([t, y, c]) => ({ t, x: 1300, y, w: 200, h: 20, c }));
// lignes réellement lues sur les bottes du joueur (capture du 23/12/2026)
const boots: [string, number, number][] = [['PISTE TRISTE', 551, YELLOW], ['GRÈVES DÉFENSIVES', 580, YELLOW], ['BOTTES', 632, GREY], ['ARMURE: 407', 660, MOD], ['+12 DE FORCE', 700, RUNE],
  ["39% D'AUGMENTATION DE L'ARMURE", 744, MOD], ['+17% À LA RÉSISTANCE AU FEU', 773, MOD], ['+77 DE VIE MAXIMALE', 803, MOD], ['ÉQUIPÉ', 840, 0xefde91]];

describe('info-bulle lue à l\'écran', () => {
  it('rare : base, mods au bas de leur palier, rune ignorée', () => {
    const r = read(tip(boots), 1440)!;
    expect([r.rarity, r.base, r.known, r.mods]).toEqual(['rare', 'Bulwark Greaves', 3, 3]);
    const [stats] = (r.query as { query: { stats: { filters: { value: { min: number } }[] }[] } }).query.stats;
    expect(stats!.filters.map((f) => f.value.min)).toEqual([27, 16, 60]);
  });
  it('valeur hors de tout palier (mal lue) : mod non reconnu', () => {
    const r = read(tip(boots.map(([t, y, c]) => [t.replace('+17%', '+2%'), y, c])), 1440)!;
    expect([r.known, r.mods]).toEqual([2, 3]);
  });
  it('magique : base dans le nom ; unique (orange) et texte seul : rien', () => {
    const jewel: [string, number, number][] = [["SAPHIR EXPLOSIF DE L'ENVOÛTEMENT", 297, BLUE], ['JOYAU', 355, GREY], ["3% D'AUGMENTATION DE LA VITESSE D'INCANTATION", 391, MOD]];
    expect(read(tip(jewel), 1440)).toMatchObject({ rarity: 'magic', base: 'Sapphire', known: 1, mods: 1 });
    expect(read(tip(boots.map(([t, y, c]) => [t, y, c === YELLOW ? ORANGE : c])), 1440)).toBeNull();
    expect(read(tip(boots.slice(0, 2)), 1440)).toBeNull();
  });
  it('commun : la base seule', () => {
    expect(read(tip([['GRÈVES DÉFENSIVES', 580, 0xd0d0d0], ['BOTTES', 632, GREY], ['ARMURE: 204', 660, GREY]]), 1440)).toMatchObject({ rarity: 'normal', base: 'Bulwark Greaves', mods: 0 });
  });
});
