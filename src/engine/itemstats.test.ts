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
  it('armes : les mêmes chiffres que ceux affichés par le jeu', () => {
    const bases = loadGame('1.0.0').entries.filter((e) => e.kind === 'base');
    // [base, qualité, mods, physiques min-max, élémentaires (moyenne), critique, attaques par seconde] : objet copié en jeu,
    // pris dans les tests de Path of Building 2 (spec/System/TestItemParse_spec.lua, MIT)
    const real: [string, number, string[], [number, number], number, number, number][] = [
      ['Jagged Spear', 0, ['Adds 39 to 62 Fire Damage', 'Adds 9 to 14 Cold Damage', '+2.7% to Critical Hit Chance', '16% increased Attack Speed'], [33, 61], 62, 8.7, 1.74],
    ];
    for (const [name, q, lines, phys, ele, crit, aps] of real) {
      const s = withQuality(itemStats(lines, { weapon: true, arm: bases.find((b) => b.en === name)!.arm }), q);
      expect([s.aps![0], s.crit![0]], name).toEqual([aps, crit]);
      expect(s.pdps![0], name).toBeCloseTo((phys[0] + phys[1]) / 2 * aps, 6);
      expect(s.edps?.[0] ?? 0, name).toBeCloseTo(ele * aps, 6);
      expect(s.dps![0], name).toBeCloseTo(s.pdps![0] + (s.edps?.[0] ?? 0), 6);
    }
    // une part de la base est de feu : le % de dégâts physiques ne la touche pas ; durée coupée à la milliseconde
    const hammer = withQuality(itemStats(['100% increased Physical Damage'], { weapon: true, arm: { ms: 714, crit: 5, dmg: { Physical: [37, 61], Fire: [37, 61] } } }), 0);
    expect([hammer.pdps![0] / hammer.aps![0], hammer.edps![0] / hammer.aps![0]].map(Math.round)).toEqual([98, 49]);
    // qualité : (10 + 5) × 1,5 × 1,2 = 27 et (20 + 7) × 1,5 × 1,2 = 48,6 → 49 ; elle ne touche pas le froid
    const club = withQuality(itemStats(['50% increased Physical Damage', 'Adds 5 to 7 Physical Damage', 'Adds 10 to 20 Cold Damage'], { weapon: true, arm: { ms: 1000, crit: 5, dmg: { Physical: [10, 20] } } }), 20);
    expect([club.pdps, club.edps, club.dps]).toEqual([[38, 38], [15, 15], [53, 53]]);
    expect(itemStats(['6% increased Attack Speed'], { weapon: true, arm: { ms: 800, crit: 5, dmg: {} } }).aps).toEqual([1.33, 1.33]);
    // l'arc du joueur, copié en jeu (fixtures/arc-magique.txt) : 75-112, 1,20, 5 %
    const bow = withQuality(itemStats(['63% increased Physical Damage'], { weapon: true, arm: bases.find((b) => b.name === 'Arc de milicien')!.arm }), 0);
    expect([bow.pdps![0], bow.aps![0], bow.crit![0]].map((v) => Math.round(v * 100) / 100)).toEqual([112.2, 1.2, 5]);
  });
  it('armes : physique supprimé, critique fixé, base peu sûre', () => {
    const all = loadGame('1.0.0').entries, u = (en: string) => all.find((e) => e.kind === 'unique' && e.en === en)!;
    expect(u("Winter's Bite").stats!.pMin).toBeUndefined();
    expect(u('Quecholli').stats!.crit).toEqual([100, 100]);
    expect(all.find((e) => e.en === 'Flared Mace')!.arm).toBeUndefined();
    expect(showDiff('dps', [-12.4, 30.6]) + showDiff('aps', [0.05, 0.05])).toBe('−12 à +31 Dégâts par seconde+0,05 Attaques par seconde');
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
  it('bonus en alternance (The Knight-errant) : pas permanents, donc pas comptés', () => {
    expect(itemStats(['Alternating every 5 seconds:\n100% increased Armour\n100% increased Evasion Rating'], { base: [22, 17, 0, 0] })).toEqual({ armour: [22, 22], evasion: [17, 17] });
    expect(itemStats(['Alternating every 5 seconds:', '100% increased Armour', '100% increased Evasion Rating', '+5 to Strength'], { base: [22, 0, 0, 0] })).toEqual({ armour: [22, 22], strength: [5, 5] });
  });
});

describe('blocage, poids et autres lignes sans condition', () => {
  const piece = { block: 26, slow: -3 };
  it('bouclier : (base + ajouts) × (1 + %), coupé à l’entier ; le malus de vitesse reste à part', () => {
    expect(itemStats(['19% increased Block chance'], { piece })).toEqual({ block: [30, 30], slow: [-3, -3] }); // 26 × 1,19 = 30,94
    expect(itemStats(['+2% to Block chance', '10% increased Block chance', '10% increased Movement Speed'], { piece })).toEqual({ block: [30, 30], slow: [-3, -3], move: [10, 10] });
    expect(itemStats(['10% increased Block chance'])).toEqual({ blockPct: [10, 10] }); // amulette : pas de bouclier à elle
  });
  it('régénération, seuil d’étourdissement, précision, niveaux d’Aptitudes', () => {
    expect(itemStats(['8.5 Life Regeneration per second', '+100 to Stun Threshold', '+50 to Accuracy Rating', '+2 to Level of all Melee Skills', '+1 to Level of all Fire Spell Skills']))
      .toEqual({ regen: [8.5, 8.5], stun: [100, 100], accuracy: [50, 50], 'all Melee Skills': [2, 2], 'all Fire Spell Skills': [1, 1] });
    expect(itemStats(['8 Life Regeneration per second per Socket filled', '10% increased Block chance while Sprinting', '+1 to Level of all Corrupted Skill Gems'])).toEqual({});
  });
  it('sur une arme, le critique et l’élémentaire restent ceux de l’arme', () => {
    expect(itemStats(['10% increased Critical Hit Chance', '20% increased Elemental Damage with Attacks'], { weapon: true })).toEqual({});
  });
  it('toutes les bases de bouclier de même nom et mêmes valeurs ont leur blocage', () => {
    const b = loadGame('1.0.0').entries.find((e) => e.kind === 'base' && e.en === 'Vaal Tower Shield')!;
    expect(b.piece).toEqual({ block: 26, slow: -3 });
  });
});
