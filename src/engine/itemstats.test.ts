import { describe, expect, it } from 'vitest';
import { compareStats, itemStats, showDiff } from './itemstats.ts';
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
    expect([itemStats(['10% increased Attack Speed']), itemStats(['10% increased Attack Speed'], true)]).toEqual([{ attack: [10, 10] }, {}]);
  });
  it('écart du pire au meilleur tirage, sans les égalités', () => {
    const d = compareStats({ life: [13, 13], mana: [34, 34], fire: [10, 10] }, { life: [90, 120], fire: [10, 10], chaos: [-5, 5] });
    expect(d.map((x) => showDiff(x.key, x.diff))).toEqual(['+77 à +107 Vie', '−34 Mana', '−5 à +5 % Résistance au chaos']);
  });
  it('fiches des uniques : chiffres lus, lignes propres à une variante laissées de côté', () => {
    const u = loadGame('1.0.0').entries.filter((e) => e.kind === 'unique');
    expect(u.find((e) => e.en === 'Dreadroar')!.stats!.life).toEqual([90, 120]);
    expect(u.filter((e) => e.stats).length).toBeGreaterThan(300);
    expect(u.find((e) => e.en === 'Mageblood')!.varies).toBe(true);
    expect(u.filter((e) => e.varies).length).toBeLessThan(40);
    for (const e of u) for (const [k, [lo, hi]] of Object.entries(e.stats ?? {})) expect(lo <= hi && Number.isFinite(lo + hi), `${e.en} ${k}`).toBe(true);
  });
});
