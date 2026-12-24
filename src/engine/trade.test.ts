import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadLang, loadPatch } from './loadPatch.ts';
import { parseItem, parseUnique } from './parseItem.ts';
import { tradeQuery } from './trade.ts';

const data = loadPatch('1.0.0');
const fr = loadLang('fr');
const fixture = (f: string) => readFileSync(new URL(`fixtures/${f}`, import.meta.url), 'utf8');
const query = (f: string) => (tradeQuery(parseUnique(fixture(f), fr) ?? parseItem(fixture(f), data, fr), data, fr) as any).query;

describe("recherche du site d'échange", () => {
  it('unique : nom et base en français', () => {
    expect(query('ceinture-unique.txt')).toMatchObject({ name: 'Chasseur de têtes', type: 'Ceinture lourde', filters: { misc_filters: { filters: { corrupted: { option: 'false' } } } } });
  });
  it('rare : la moitié des mods, au bas du palier, moyenne pour « 1 à 3 dégâts »', () => {
    const q = query('bouclier-rare.txt');
    expect(q.type).toBe('Pavois vaal');
    expect(q.stats[0]).toMatchObject({ type: 'count', value: { min: 2 } });
    expect(q.stats[0].filters).toHaveLength(4);
    expect(q.stats[0].filters[0].value.min).toBe(128);
    expect(q.stats[0].filters).toContainEqual({ id: 'explicit.stat_2881298780', value: { min: 2 } }); // (1 + 3) / 2
    expect(q.stats[0].filters).toContainEqual({ id: 'explicit.stat_3372524247', value: { min: 36 } });
  });
  it('mod profané : id « desecrated » ; objet normal : niveau, aucun mod', () => {
    expect(JSON.stringify(query('bottes-profanees.txt'))).toContain('desecrated.stat_');
    expect(query('ceinture-normale.txt')).toMatchObject({ stats: [{ type: 'and', filters: [] }], filters: { type_filters: { filters: { rarity: { option: 'normal' } } } } });
  });
  it("presque chaque stat des mods tirés au hasard a son id sur le site (sauf les maximums de « # à # »)", () => {
    const stats = new Set([...data.mods.values()].filter((m) => m.source === 'normal').flatMap((m) => m.tiers.flatMap((t) => t.stats)));
    // « Rareté des Monstres d'Expédition » (tablette) : le site range le mod sous son autre stat
    expect([...stats].filter((s) => !fr.trade![s] && !s.includes('maximum'))).toEqual(['expedition_elite_pack_size_+%']);
  });
});
