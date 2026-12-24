// Contrôle du simulateur de suites (applySteps) par un calcul séparé : chaque suite est jouée au hasard des dizaines de milliers
// de fois, comme un joueur, puis comparée au calcul exact. Ce tirage n'emprunte au moteur que le tirage d'UN mod (addDraw) et le
// résultat d'une essence, déjà recoupés avec Craft of Exile (R2, R6, R13) ; l'effet de chaque orbe (rareté, retrait, omens,
// forces) et l'enchaînement des étapes sont réécrits ici d'après les textes du jeu (poe2db).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadLang, loadPatch } from './loadPatch.ts';
import { addDraw, allEssences, applySteps, bestPairs, chanceOf, modChances, palierChance, type Orb, type Step, type Strength } from './orbs.ts';
import { parseItem } from './parseItem.ts';
import type { Item } from './types.ts';

const data = loadPatch('0.5.0');
const fr = loadLang('fr');
const real = (f: string) => parseItem(readFileSync(new URL(`fixtures/${f}`, import.meta.url), 'utf8'), data, fr);

// Hasard à graine (mulberry32) : le test donne toujours le même résultat.
function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function pick<T>(xs: { p: number; v: T }[], r: number): T {
  let s = 0;
  for (const x of xs) if (r < (s += x.p)) return x.v;
  return xs.at(-1)!.v;
}

// « Minimum Modifier Level » des forces Greater / Perfect (poe2db).
const FLOOR: Partial<Record<Orb, Record<Strength, number>>> = {
  transmutation: { base: 0, greater: 44, perfect: 70 }, augmentation: { base: 0, greater: 44, perfect: 70 },
  regal: { base: 0, greater: 35, perfect: 50 }, exalted: { base: 0, greater: 35, perfect: 50 }, chaos: { base: 0, greater: 35, perfect: 50 },
};

/** Une orbe utilisée une fois, au hasard ; null si elle ne s'utilise pas sur cet objet (le joueur saute l'étape). */
function useOrb(item: Item, step: Extract<Step, { kind: 'orb' }>, rnd: () => number): Item | null {
  if (item.corrupted || item.locked) return null;
  const floor = FLOOR[step.orb]?.[step.strength] ?? 0;
  const side = step.omen === 'sinistral' ? 'prefix' : step.omen === 'dextral' ? 'suffix' : undefined;
  const draw = (it: Item, s?: 'prefix' | 'suffix'): Item | null => {
    const d = addDraw(data, it, floor, s);
    return d.length ? { ...it, modIds: [...it.modIds, pick(d.map((x) => ({ p: x.p, v: x.mod.id })), rnd())] } : null;
  };
  const drop = (it: Item, s?: 'prefix' | 'suffix'): Item | null => {
    const ok = it.modIds.filter((id) => !it.fractured?.includes(id) && (!s || data.mods.get(id)!.type === s));
    if (!ok.length) return null;
    const gone = ok[Math.floor(rnd() * ok.length)];
    return { ...it, modIds: it.modIds.filter((m) => m !== gone) };
  };
  const n = item.modIds.length;
  switch (step.orb) {
    case 'transmutation': return item.rarity === 'normal' ? draw({ ...item, rarity: 'magic' }) : null; // normal → magique, 1 mod
    case 'augmentation': return item.rarity === 'magic' ? draw(item) : null; // magique : 1 mod de plus
    case 'regal': return item.rarity === 'magic' ? draw({ ...item, rarity: 'rare' }) : null; // magique → rare, 1 mod
    case 'alchemy': { // normal → rare, 4 mods
      if (item.rarity !== 'normal') return null;
      let it = draw({ ...item, rarity: 'rare' });
      for (let k = 0; it && k < 3; k++) it = draw(it) ?? it;
      return it;
    }
    case 'exalted': { // rare : 1 mod (côté imposé par l'omen) ; Greater Exaltation : 2 mods
      if (item.rarity !== 'rare' || n >= 6) return null;
      const it = draw(item, side);
      return it && step.omen === 'greater' ? draw(it) ?? it : it;
    }
    case 'chaos': { // rare : retire un mod au hasard (côté de l'omen), puis en ajoute un
      if (item.rarity !== 'rare' || n === 0) return null;
      const it = drop(item, side);
      return it && draw(it);
    }
    case 'annulment': return item.rarity !== 'normal' && n > 0 ? drop(item, side) : null; // retire un mod au hasard
  }
}

/** Chance d'avoir chaque mod à la fin, sur `trials` objets joués au hasard. */
function playMany(item: Item, steps: Step[], trials: number, seed: number): Map<string, number> {
  const rnd = rng(seed);
  const count = new Map<string, number>();
  for (let k = 0; k < trials; k++) {
    let it = item;
    for (const s of steps) {
      const next = s.kind === 'orb'
        ? useOrb(it, s, rnd)
        : s.kind === 'flux' ? null // pas de Flux dans ces suites tirées au hasard
        : (() => {
          const use = allEssences(data, it).find((u) => u.name === s.name && u.omen === s.omen);
          return use ? pick(use.results.map((r) => ({ p: r.p, v: r.item })), rnd()) : null;
        })();
      if (next) it = next;
    }
    for (const id of it.modIds) count.set(id, (count.get(id) ?? 0) + 1);
  }
  return new Map([...count].map(([id, c]) => [id, c / trials]));
}

/** Écart maximal entre le calcul exact et le tirage, rapporté à l'erreur de hasard attendue (≤ 4,5 : accord). */
function worst(item: Item, steps: Step[], trials: number, seed: number) {
  const exact = modChances(applySteps(data, item, steps));
  const played = playMany(item, steps, trials, seed);
  let max = { id: '', z: 0, exact: 0, played: 0 };
  for (const id of new Set([...exact.keys(), ...played.keys()])) {
    const e = exact.get(id) ?? 0, p = played.get(id) ?? 0;
    const z = Math.abs(e - p) / Math.max(Math.sqrt((e * (1 - e)) / trials), 1 / trials);
    if (z > max.z) max = { id, z, exact: e, played: p };
  }
  if (process.env.SUITES_LOG) console.log(JSON.stringify(max)); // SUITES_LOG=1 npx vitest run src/engine/suites.test.ts
  return max;
}

const orb = (o: Orb, strength: Strength = 'base', omen?: Extract<Step, { kind: 'orb' }>['omen']): Step => ({ kind: 'orb', orb: o, strength, omen });
const TRIALS = 40000;

describe('simulateur de suites : calcul exact = tirage au hasard répété (40 000 objets par suite)', () => {
  it('ceinture normale : Transmutation, Augmentation, Régal, Exaltée + Greater Exaltation, Chaos', () => {
    const steps = [orb('transmutation'), orb('augmentation'), orb('regal'), orb('exalted', 'base', 'greater'), orb('chaos')];
    expect(worst(real('ceinture-normale.txt'), steps, TRIALS, 1).z).toBeLessThan(4.5);
  }, 120000);

  it('ceinture normale : Alchimie puis Chaos majeur', () => {
    expect(worst(real('ceinture-normale.txt'), [orb('alchemy'), orb('chaos', 'greater')], TRIALS, 2).z).toBeLessThan(4.5);
  }, 120000);

  it('bouclier rare : Chaos + Dextral, Exaltée parfaite, Annulation + Sinistral, Exaltée', () => {
    const steps = [orb('chaos', 'base', 'dextral'), orb('exalted', 'perfect'), orb('annulment', 'base', 'sinistral'), orb('exalted')];
    expect(worst(real('bouclier-rare.txt'), steps, TRIALS, 3).z).toBeLessThan(4.5);
  }, 120000);

  it('arc magique : essence majeure, Exaltée, Chaos (étapes impossibles sautées : Augmentation sur un rare)', () => {
    const bow = real('arc-magique.txt');
    const essence = allEssences(data, bow).find((u) => u.name.startsWith('Greater '))!.name;
    const steps: Step[] = [{ kind: 'essence', name: essence }, orb('augmentation'), orb('exalted'), orb('chaos')];
    expect(worst(bow, steps, TRIALS, 4).z).toBeLessThan(4.5);
  }, 120000);

  it('bottes réelles (rune sertie, mod fissuré) : Annulation, Exaltée, Chaos + Sinistral, essence parfaite', () => {
    const boots = { ...real('bottes-profanees.txt') };
    boots.fractured = ['Boots_dex_int/IncreasedLife'];
    // essence parfaite (ou corrompue : Hysteria…) : elle retire un mod au hasard, donc plusieurs résultats
    const perfect = allEssences(data, boots).find((u) => !u.omen && u.results.length > 1)!.name;
    const steps: Step[] = [orb('annulment'), orb('exalted'), orb('chaos', 'base', 'sinistral'), { kind: 'essence', name: perfect }];
    expect(worst(boots, steps, TRIALS, 5).z).toBeLessThan(4.5);
  }, 120000);

  it('le contrôle voit une erreur : une étape en moins dans le calcul exact est détectée', () => {
    const shield = real('bouclier-rare.txt');
    const steps = [orb('chaos'), orb('exalted')];
    const exact = modChances(applySteps(data, shield, steps.slice(0, 1)));
    const played = playMany(shield, steps, TRIALS, 6);
    const gap = Math.max(...[...played.keys()].map((id) => Math.abs((exact.get(id) ?? 0) - played.get(id)!)));
    expect(gap).toBeGreaterThan(0.05);
  }, 120000);
});

// Palier voulu dans une suite : le palier de chaque mod est tiré ici au moment où il arrive, d'après les textes des orbes (« Minimum
// Modifier Level »), sans tierShares ni palierChance du moteur.
describe('palier voulu dans une suite : calcul exact = tirage au hasard', () => {
  const MAX = 2;
  function playTier(item: Item, steps: Extract<Step, { kind: 'orb' }>[], want: string, trials: number, seed: number): number {
    const rnd = rng(seed);
    let hits = 0;
    for (let k = 0; k < trials; k++) {
      let it = item;
      const palier = new Map(item.modIds.map((id) => { const t = data.mods.get(id)!.tiers; return [id, t.length - t.findIndex((x) => x.ilvl === item.levels![id])]; }));
      for (const s of steps) {
        const next = useOrb(it, s, rnd);
        if (!next) continue;
        // un mod arrivé : en dernier dans la liste (useOrb retire puis ajoute), même s'il vient de partir
        const added = next.modIds.slice(it.modIds.length - (s.orb === 'chaos' || s.orb === 'annulment' ? 1 : 0));
        for (const id of added) {
          const tiers = data.mods.get(id)!.tiers, reach = tiers.filter((t) => t.ilvl <= item.ilvl), high = reach.filter((t) => t.ilvl >= (FLOOR[s.orb]?.[s.strength] ?? 0));
          const from = high.length ? high : [reach.at(-1)!], total = from.reduce((a, t) => a + t.weight, 0);
          palier.set(id, tiers.length - tiers.indexOf(pick(from.map((t) => ({ p: t.weight / total, v: t })), rnd())));
        }
        it = next;
      }
      if (it.modIds.includes(want) && palier.get(want)! <= MAX) hits++;
    }
    return hits / trials;
  }
  const good = (id: string, it: Item) => palierChance(data.mods.get(id)!.tiers, it, id, MAX);
  const o = (...a: Parameters<typeof orb>) => orb(...a) as Extract<Step, { kind: 'orb' }>;
  const cases: [string, string, Extract<Step, { kind: 'orb' }>[], string][] = [
    ['ceinture normale, forces mélangées', 'ceinture-normale.txt', [o('transmutation', 'perfect'), o('augmentation'), o('regal', 'greater'), o('exalted', 'perfect'), o('chaos', 'greater')], 'IncreasedLife'],
    ['bouclier rare, mod retiré puis revenu', 'bouclier-rare.txt', [o('chaos', 'perfect'), o('annulment'), o('exalted'), o('chaos')], 'IncreasedLife'],
  ];
  it.each(cases)('%s', (_n, file, steps, name) => {
    const item = real(file), cls = data.classes.find((c) => c.id === item.classId)!, id = cls.pools.normal.prefixes.find((x) => x.endsWith(`/${name}`))!;
    const exact = chanceOf(applySteps(data, item, steps), [id], false, good), played = playTier(item, steps, id, TRIALS, 11);
    expect(exact).toBeGreaterThan(0.005);
    expect(Math.abs(exact - played) / Math.sqrt((exact * (1 - exact)) / TRIALS)).toBeLessThan(4.5);
    expect(exact).toBeLessThan(chanceOf(applySteps(data, item, steps), [id])); // le palier compte vraiment
  }, 60_000);

  it('enchaînements avec un palier voulu = suite calculée étape par étape ; une essence compte à son palier fixe', () => {
    const shield = real('bouclier-rare.txt'), id = `${shield.classId}/IncreasedLife`;
    for (const x of bestPairs(data, shield, [id], { top: 8, max: MAX })) expect(x.p).toBeCloseTo(chanceOf(applySteps(data, shield, x.steps), [id], false, good), 12);
    const bow = real('arc-magique.txt'), use = allEssences(data, bow).find((u) => u.palier !== undefined)!, m = use.mod;
    const after = applySteps(data, bow, [{ kind: 'essence', name: use.name }, orb('exalted')]);
    const at = (max: number) => chanceOf(after, [m], false, (x, it) => palierChance(data.mods.get(x)!.source === 'normal' ? data.mods.get(x)!.tiers : undefined, it, x, max));
    expect(at(use.palier!)).toBeCloseTo(1, 9);
    expect(at(use.palier! - 1)).toBe(0);
  });
});
