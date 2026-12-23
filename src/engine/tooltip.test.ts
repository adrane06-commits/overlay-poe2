import { describe, expect, it } from 'vitest';
import { loadLang, loadPatch } from './loadPatch.ts';
import type { ScreenLine } from './pricetags.ts';
import { tooltipReader } from './tooltip.ts';

const { read, spot } = tooltipReader(loadPatch('1.0.0'), loadLang('fr'));
const YELLOW = 0xfbf564, BLUE = 0x8faffb, ORANGE = 0xfa7c1c, GREY = 0xc0c0c0, MOD = 0xbabaf8, RUNE = 0xd3f0f8;
const tip = (rows: [string, number, number][]): ScreenLine[] => rows.map(([t, y, c]) => ({ t, x: 1300, y, w: 200, h: 20, c }));
// lignes réellement lues sur les bottes du joueur (capture du 23/12/2026)
const boots: [string, number, number][] = [['PISTE TRISTE', 551, YELLOW], ['GRÈVES DÉFENSIVES', 580, YELLOW], ['BOTTES', 632, GREY], ['ARMURE: 407', 660, MOD], ['+12 DE FORCE', 700, RUNE],
  ["39% D'AUGMENTATION DE L'ARMURE", 744, MOD], ['+17% À LA RÉSISTANCE AU FEU', 773, MOD], ['+77 DE VIE MAXIMALE', 803, MOD], ['ÉQUIPÉ', 840, 0xefde91]];

describe('info-bulle lue à l\'écran', () => {
  it('rare : type d\'objet, armure, total des résistances, vie ; rune et mods d\'armure à part', () => {
    const r = read(tip(boots), 1440)!;
    expect([r.rarity, r.base, r.known, r.mods]).toEqual(['rare', 'Bulwark Greaves', 3, 3]);
    const { query } = r.query as { query: { type?: string; stats: { filters: { id: string; value: { min: number } }[] }[]; filters: Record<string, { filters: object }> } };
    expect(query.stats[0]!.filters.map((f) => [f.id, f.value.min])).toEqual([['explicit.stat_3299347043', 69.3], ['pseudo.pseudo_total_elemental_resistance', 15]]);
    expect([query.type, query.filters.equipment_filters!.filters, query.filters.type_filters!.filters]).toEqual([undefined, { ar: { min: 358 } }, { rarity: { option: 'rare' }, category: { option: 'armour.boots' } }]);
  });
  it('mod de base (implicite) : la même base est cherchée : l\'amulette du joueur, 23/12/2026', () => {
    const r = read(tip([['ROSAIRE GÉNITEUR', 465, YELLOW], ['AMULETTE SOLAIRE', 496, YELLOW], ['AMULETTE', 544, GREY], ['PRÉREQUIS : NIVEAU 52', 574, GREY], ["+13 D'ESPRIT", 616, MOD],
      ["44% D'AUGMENTATION DU BOUCLIER D'ÉNERGIE MAXIMAL", 657, MOD], ['+26% À LA RÉSISTANCE AU FEU', 687, MOD], ['+22% À LA RÉSISTANCE AU FROID', 717, MOD], ['+35% À LA RÉSISTANCE À LA FOUDRE', 747, MOD]]), 1440)!;
    const { query } = r.query as { query: { type?: string; stats: { filters: { id: string; value: { min: number } }[] }[] } };
    expect(query.type).toBe('Amulette solaire');
    expect(query.stats[0]!.filters.map((f) => [f.id, f.value.min])).toEqual([['explicit.stat_2482852589', 39.6], ['pseudo.pseudo_total_elemental_resistance', 74]]);
    expect([r.known, r.mods]).toEqual([4, 4]);
  });
  it('arme : dégâts par seconde ; ligne lue en deux morceaux recollée ; endroit à relire en grand', () => {
    const bow: [string, number, number][] = [['FLÉAU NOIR', 551, YELLOW], ['ARC COMPOSITE', 580, YELLOW], ['ARC', 632, GREY], ['DÉGÂTS PHYSIQUES: 20-40', 660, GREY], ['ATTAQUES PAR SECONDE: 1.5', 690, GREY], ["50% D'AUGMENTATION DES DÉGÂTS PHYSIQUES", 734, MOD]];
    const r = read(tip(bow), 1440)!;
    expect((r.query as { query: { filters: Record<string, { filters: object }> } }).query.filters.equipment_filters!.filters).toEqual({ pdps: { min: 39 }, dps: { min: 39 } });
    const split = [...tip(boots.filter(([t]) => !t.startsWith('+77'))), { t: '+77', x: 1290, y: 803, w: 40, h: 20, c: MOD }, { t: 'DE VIE MAXIMALE', x: 1340, y: 803, w: 170, h: 20, c: MOD }];
    expect(read(split, 1440)!.known).toBe(3);
    expect(spot(tip(boots), 1440)).toMatchObject({ zone: [940, 541, 920, 900], id: 'PISTETRISTE|Bulwark Greaves' });
    expect(spot(tip([['INVENTAIRE', 117, GREY]]), 1440)).toBeNull();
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
