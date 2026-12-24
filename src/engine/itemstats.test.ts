import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { decodePob, parsePobItem } from './build.ts';
import { compareStats, isArmour, itemStats, showDiff, withQuality } from './itemstats.ts';
import { loadGame } from './loadPatch.ts';

describe('chiffres comparables d’un objet', () => {
  it('additionne les lignes simples, doubles, « tous », négatives et les plages', () => {
    expect(itemStats(['+(30-40) to maximum Life', '+60 to maximum Life', '+(10-15)% to all Elemental Resistances', '+20% to Fire and Cold Resistances', '-(5-10)% to Lightning Resistance', '+5 to all Attributes', '+12 to Strength and Dexterity']))
      .toEqual({ life: [90, 100], fire: [30, 35], cold: [30, 35], lightning: [0, 10], strength: [17, 17], dexterity: [17, 17], intelligence: [5, 5] });
    expect(itemStats(['(10-20)% reduced Movement Speed', '5% increased maximum Life'])).toEqual({ move: [-20, -10], lifePct: [5, 5] });
    expect(itemStats(['+(-20-30)% to Chaos Resistance'])).toEqual({ chaos: [-20, 30] });
  });
  it('ignore les conditions, les maximums, les créatures et la vitesse propre à une arme', () => {
    expect(itemStats(['+10% to Fire Resistance while on Low Life', '+5% to Maximum Cold Resistance', 'Minions have 10% increased maximum Life', '+100 Strength Requirement', '10% increased Movement Speed while Sprinting', '+3% to Chaos Resistance per Socket filled'])).toEqual({});
    expect([itemStats(['10% increased Attack Speed']), itemStats(['10% increased Attack Speed'], { weapon: true })]).toEqual([{ attack: [10, 10] }, {}]);
  });
  it('écart du pire au meilleur tirage, sans les égalités', () => {
    const d = compareStats({ life: [13, 13], mana: [34, 34], fire: [10, 10] }, { life: [90, 120], fire: [10, 10], chaos: [-5, 5] });
    expect(d.map((x) => showDiff(x.key, x.diff))).toEqual(['+77 à +107 Vie', '−34 Mana', '−5 à +5 % Résistance au chaos']);
  });
  it('défenses : les mêmes que celles écrites dans deux vrais builds, au point près', () => {
    const bases = loadGame('1.0.0').entries.filter((e) => e.kind === 'base');
    let checked = 0;
    for (const f of ['titan-midnight', 'titan-seisme-leveling']) {
      const xml = decodePob(readFileSync(new URL(`fixtures/pob-${f}.txt`, import.meta.url), 'utf8').trim());
      for (const [, text] of xml.matchAll(/<Item\b[^>]*>([^<]*)/g)) {
        const shown = [...text!.matchAll(/^\s*(Armour|Evasion|Energy Shield): (\d+)/gm)];
        if (!shown.length) continue;
        const item = parsePobItem(text!, 'x');
        const base = bases.filter((b) => (item.base ? b.en === item.base : item.name.includes(b.en))).sort((a, b) => b.en.length - a.en.length)[0]!;
        const s = withQuality(itemStats([...item.implicits, ...item.mods, ...item.runes], { base: base.def }), item.quality ?? 0);
        for (const [, k, v] of shown) { const n = Number(v); expect(s[{ Armour: 'armour', Evasion: 'evasion' }[k!] ?? 'es'], `${item.name} ${k}`).toEqual([n, n]); checked++; }
      }
    }
    expect(checked).toBe(24);
  });
  it('défenses : ligne propre à la pièce ou ligne globale', () => {
    const lines = ['50% increased Armour', '+10 to Armour', '20% increased maximum Energy Shield'];
    expect(withQuality(itemStats(lines, { base: [90, 0, 0, 0] }), 20)).toEqual({ armour: [180, 180], esPct: [20, 20] });
    expect(itemStats(lines)).toEqual({ armour: [10, 10], armourPct: [50, 50], esPct: [20, 20] });
    expect(itemStats(['(10-20)% reduced Armour, Evasion and Energy Shield'], { base: [100, 0, 50, 0] })).toEqual({ armour: [80, 90], es: [40, 45] });
  });
  it('fiches des uniques : chiffres lus, lignes propres à une variante laissées de côté', () => {
    const u = loadGame('1.0.0').entries.filter((e) => e.kind === 'unique');
    expect(u.find((e) => e.en === 'Dreadroar')!.stats!.life).toEqual([90, 120]);
    expect(u.filter((e) => e.stats).length).toBeGreaterThan(300);
    expect(u.find((e) => e.en === 'Mageblood')!.varies).toBe(true);
    expect(u.filter((e) => e.varies).length).toBeLessThan(40);
    for (const e of u) if (isArmour(e.cls)) expect(!!e.def !== !!e.noDef, e.en).toBe(true);
    expect(u.filter((e) => e.noDef).length).toBeLessThanOrEqual(1);
    for (const e of u) for (const [k, [lo, hi]] of Object.entries(e.stats ?? {})) expect(lo <= hi && Number.isFinite(lo + hi), `${e.en} ${k}`).toBe(true);
  });
});
