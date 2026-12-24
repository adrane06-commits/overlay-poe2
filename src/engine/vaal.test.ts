import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadLang, loadPatch } from './loadPatch.ts';
import { parseItem, parseUnique } from './parseItem.ts';
import { enchantsFor, higherChance, vaalOutcomes, vaalRange } from './vaal.ts';

const data = loadPatch('0.5.0');
const fr = loadLang('fr');
const fixture = (f: string) => readFileSync(new URL(`fixtures/${f}`, import.meta.url), 'utf8');
const shape = (t: string) => t.replace(/\(-?\d+(?:\.\d+)?--?\d+(?:\.\d+)?\)|\d+/g, '#'); // « (20-25)% » → « #% »

describe('uniques', () => {
  // Chasseur de têtes copié en jeu par le joueur le 11/11/2026
  const hh = parseUnique(fixture('ceinture-unique.txt'), fr)!;

  it('lit le nom, la base, le niveau et les mods avec leurs plages', () => {
    expect(hh).toMatchObject({ name: 'Chasseur de têtes', baseName: 'Heavy Belt', ilvl: 80, corrupted: false });
    expect(hh.mods.map((m) => m.implicit)).toEqual([true, true, false, false, false, false]);
    expect(hh.mods[2]).toEqual({ implicit: false, line: '+21(20-40) de Force', values: [{ v: 21, min: 20, max: 40, step: 1 }] });
    expect(hh.mods[5]!.values).toEqual([]); // « …pendant 60 secondes » : valeur fixe, rien à relancer
  });

  it("n'est pas un unique : null", () => {
    expect(parseUnique(fixture('bouclier-rare.txt'), fr)).toBeNull();
  });

  it('parseItem refuse toujours un unique (il passe par parseUnique)', () => {
    expect(() => parseItem(fixture('ceinture-unique.txt'), data, fr)).toThrow(/unique/);
  });

  it('Orbe divine : chance de faire plus haut, valeurs entières ou décimales', () => {
    expect(higherChance({ v: 21, min: 20, max: 40, step: 1 })).toBeCloseTo(19 / 21);
    expect(higherChance({ v: 40, min: 20, max: 40, step: 1 })).toBe(0);
    expect(higherChance({ v: 48, min: 20, max: 40, step: 1 })).toBe(0); // qualité : au-dessus de la plage
    expect(higherChance({ v: 8.5, min: 6.1, max: 9, step: 0.1 })).toBeCloseTo(5 / 30);
  });

  it('Étreinte du Paria copiée en jeu (11/11/2026) : valeur fixe sans relance, armure de corps avec 4 résultats Vaal', () => {
    const u = parseUnique(fixture('armure-unique.txt'), fr)!;
    expect(u).toMatchObject({ name: 'Étreinte du Paria', baseName: 'Cloaked Mail', ilvl: 76, corrupted: false });
    expect(u.mods.map((m) => m.values.length)).toEqual([1, 1, 0, 1, 1]); // « +50 d'Esprit » : fixe
    expect(higherChance(u.mods[1]!.values[0]!)).toBe(0.5); // 12 sur 10-15 : 13, 14 ou 15
    expect(vaalOutcomes(data.corruption, u.baseName, true).map((o) => o.kind)).toEqual(['nothing', 'values', 'enchant', 'socket']);
  });

  it('Orbe Vaal sur un unique : 78 % à 122 % de la valeur actuelle', () => {
    expect(vaalRange({ v: 42, min: 40, max: 60, step: 1 })).toEqual([33, 51]);
  });
});

describe('Orbe Vaal', () => {
  it('bottes : les 10 enchantements listés par Craft of Exile (Charmed Shoes, 11/11/2026)', () => {
    const coe = [
      '#% increased Evasion and Energy Shield', '#% increased Freeze Threshold', '#% increased Stun Threshold', '#% increased Movement Speed',
      '#% reduced Attribute Requirements', '#% reduced Slowing Potency of Debuffs on You', '+#% to Maximum Lightning Resistance',
      '+#% to Cold Resistance', '+#% to Fire Resistance', '+#% to Lightning Resistance',
    ];
    expect(enchantsFor(data.corruption, 'Charmed Shoes').map((e) => shape(e.text)).sort()).toEqual(coe.sort());
  });

  it('ceinture : les 12 enchantements listés par Craft of Exile (Heavy Belt, 11/11/2026)', () => {
    const coe = [
      '#% increased Armour', '#% increased Evasion Rating', '#% increased maximum Energy Shield', '+# to Dexterity', '+# to Intelligence',
      '+# to Strength', '+# to Maximum Endurance Charges', '+# to maximum Life', '+#% to Maximum Fire Resistance', '+#% to Cold Resistance',
      '+#% to Fire Resistance', '+#% to Lightning Resistance',
    ];
    expect(enchantsFor(data.corruption, 'Heavy Belt').map((e) => shape(e.text)).sort()).toEqual(coe.sort());
  });

  it('4 résultats sur des bottes, 3 sur une ceinture (pas de châsse)', () => {
    const c = data.corruption;
    expect(vaalOutcomes(c, 'Charmed Shoes', false)).toEqual(['nothing', 'reroll', 'enchant', 'socket'].map((kind) => ({ kind, p: 0.25 })));
    expect(vaalOutcomes(c, 'Heavy Belt', true).map((o) => [o.kind, o.p])).toEqual([['nothing', 1 / 3], ['values', 1 / 3], ['enchant', 1 / 3]]);
  });

  it('boucliers de la 1.0 (Pavois, Écus, Targes) : la châsse de plus reste possible', () => {
    const d10 = loadPatch('1.0.0');
    for (const id of ['Tower_Shields', 'Crest_Shields', 'Targes']) {
      const base = d10.classes.find((c) => c.id === id)!.bases.find((b) => d10.corruption.bases[b])!;
      expect(vaalOutcomes(d10.corruption, base, false).map((o) => o.kind), id).toContain('socket');
    }
  });

  it('base absente des fichiers du jeu : aucun résultat, plutôt que des parts fausses', () => {
    expect(vaalOutcomes(data.corruption, 'Base inconnue', false)).toEqual([]);
  });
});
