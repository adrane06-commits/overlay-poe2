import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadLang, loadPatch } from './loadPatch.ts';
import { addDraw, allDesecrations, allEssences, allFluxes, allOrbs, applyFlux, applyOrb, applySteps, bestPairs, chanceOf, desecrationOmen, essencePalier, essenceSteps, estimatedWeight, unknownWeight, fractureChances, modChances, modWeight, orbSteps, tierChance, tierShares, type Result, checkedStep, drain, playSuite, type Step, type Orb } from './orbs.ts';
import { parseItem } from './parseItem.ts';
import type { Item } from './types.ts';

const data = loadPatch('0.5.0');
const fr = loadLang('fr');
const real = (f: string) => parseItem(readFileSync(new URL(`fixtures/${f}`, import.meta.url), 'utf8'), data, fr);
const shield = real('bouclier-rare.txt'); // rare, 2 préfixes + 2 suffixes, ilvl 78
const bow = real('arc-magique.txt'); // magique, 1 préfixe + 1 suffixe
const belt = real('ceinture-normale.txt'); // normale, aucun mod
const total = (rs: Result[]) => rs.reduce((s, r) => s + r.p, 0);
const ring = (ilvl: number, modIds: string[]): Item => ({ classId: 'Rings', ilvl, rarity: 'rare', corrupted: false, modIds });
const pAdd = (item: Item, id: string, minIlvl = 0) => addDraw(data, item, minIlvl).find((d) => d.mod.id === id)?.p ?? 0;

describe('tirage d’un mod (addDraw)', () => {
  it('recoupe le calcul indépendant en Python (8000 / 140605)', () => {
    expect(pAdd(ring(82, ['Rings/IncreasedLife', 'Rings/FireResistance']), 'Rings/ColdResistance')).toBeCloseTo(8000 / 140605, 12);
  });

  it('une famille déjà présente ne peut pas sortir, un côté plein ne reçoit plus rien', () => {
    const draws = addDraw(data, ring(82, ['Rings/IncreasedLife', 'Rings/FireResistance']));
    expect(draws.some((d) => d.mod.id === 'Rings/IncreasedLife' || d.mod.id === 'Rings/FireResistance')).toBe(false);
    const prefixes = data.classes.find((c) => c.id === 'Rings')!.pools.normal.prefixes;
    expect(addDraw(data, ring(82, prefixes.slice(0, 3))).every((d) => d.mod.type === 'suffix')).toBe(true);
  });

  it("un palier au-dessus de l'ilvl de l'objet est exclu", () => {
    // à ilvl 20 : ColdResistance garde 2 paliers (ilvl 1, 14) × 1000, ChaosResistance 1 palier (ilvl 16) × 250
    expect(pAdd(ring(20, []), 'Rings/ColdResistance') / pAdd(ring(20, []), 'Rings/ChaosResistance')).toBeCloseTo(2000 / 250, 12);
  });
});

describe('Orbe Exaltée', () => {
  it('bouclier réel : recoupe le tableau de Craft of Exile (Vie = 11 000 / 69 125, relevé le 10/11/2026)', () => {
    const rs = applyOrb(data, shield, 'exalted');
    expect(total(rs)).toBeCloseTo(1, 12);
    expect(chanceOf(rs, ['Shields_str/IncreasedLife'])).toBeCloseTo(11000 / 69125, 12);
  });

  it('Greater : seuls les paliers de niveau ≥ 35 comptent (Python : 240/1649)', () => {
    expect(chanceOf(applyOrb(data, shield, 'exalted', { strength: 'greater' }), ['Shields_str/IncreasedLife'])).toBeCloseTo(240 / 1649, 12);
  });

  it('omen sinistral : seulement des préfixes ; omen greater : deux mods ajoutés', () => {
    const sin = applyOrb(data, shield, 'exalted', { omen: 'sinistral' });
    expect(sin.every((r) => data.mods.get(r.item.modIds.at(-1)!)!.type === 'prefix')).toBe(true);
    const two = applyOrb(data, shield, 'exalted', { omen: 'greater' });
    expect(two.every((r) => r.item.modIds.length === 6)).toBe(true);
    expect(total(two)).toBeCloseTo(1, 12);
  });

  it("ne s'applique pas à un objet magique, corrompu ou déjà à 6 mods", () => {
    expect(applyOrb(data, bow, 'exalted')).toEqual([]);
    expect(applyOrb(data, { ...shield, corrupted: true }, 'exalted')).toEqual([]);
    expect(applyOrb(data, applyOrb(data, shield, 'exalted', { omen: 'greater' })[0]!.item, 'exalted')).toEqual([]);
  });
});

describe('Transmutation, Augmentation, Régal', () => {
  it('transmutation : normal → magique avec 1 mod', () => {
    const rs = applyOrb(data, belt, 'transmutation');
    expect(total(rs)).toBeCloseTo(1, 12);
    expect(rs.every((r) => r.item.rarity === 'magic' && r.item.modIds.length === 1)).toBe(true);
    expect(applyOrb(data, shield, 'transmutation')).toEqual([]);
  });

  it('augmentation : rien sur un magique déjà à 1 préfixe + 1 suffixe', () => {
    expect(applyOrb(data, bow, 'augmentation')).toEqual([]);
    const oneMod = { ...bow, modIds: bow.modIds.slice(0, 1) }; // il reste un suffixe libre
    expect(applyOrb(data, oneMod, 'augmentation').every((r) => data.mods.get(r.item.modIds[1]!)!.type === 'suffix')).toBe(true);
  });

  it('régal : magique → rare avec 3 mods ; Greater/Perfect existent, pas pour l’alchimie', () => {
    const rs = applyOrb(data, bow, 'regal', { strength: 'perfect' });
    expect(total(rs)).toBeCloseTo(1, 12);
    expect(rs.every((r) => r.item.rarity === 'rare' && r.item.modIds.length === 3)).toBe(true);
    expect(() => applyOrb(data, belt, 'alchemy', { strength: 'greater' })).toThrow();
  });
});

describe('Annulation et Chaos', () => {
  it('annulation : retire un mod à chances égales (4 mods → 25 % chacun) ; sinistral : un préfixe sur 2', () => {
    expect(applyOrb(data, shield, 'annulment').map((r) => r.p)).toEqual([0.25, 0.25, 0.25, 0.25]);
    expect(applyOrb(data, shield, 'annulment', { omen: 'sinistral' }).map((r) => r.p)).toEqual([0.5, 0.5]);
  });

  it('chaos : retire puis ajoute ; recoupe le calcul indépendant en Python', () => {
    const rs = applyOrb(data, shield, 'chaos');
    expect(total(rs)).toBeCloseTo(1, 12);
    expect(chanceOf(rs, ['Shields_str/IncreasedLife'])).toBeCloseTo(0.14410421786997718, 12);
    expect(chanceOf(rs, ['Shields_str/FireResistance'])).toBeCloseTo(0.7729885057471264, 12); // gardée, ou retirée puis revenue
  });

  it('un omen qui ne va pas avec l’orbe est refusé', () => {
    expect(() => applyOrb(data, shield, 'chaos', { omen: 'greater' })).toThrow();
    expect(() => applyOrb(data, belt, 'transmutation', { omen: 'sinistral' })).toThrow();
  });

  it('omens plus obtenables depuis le patch 0.3.0 (Coronation, Alchemy, Greater Annulment) : refusés', () => {
    expect(() => applyOrb(data, bow, 'regal', { omen: 'sinistral' })).toThrow();
    expect(() => applyOrb(data, belt, 'alchemy', { omen: 'dextral' })).toThrow();
    expect(() => applyOrb(data, shield, 'annulment', { omen: 'greater' })).toThrow();
  });
});

describe('Alchimie', () => {
  it('normal → rare avec 4 mods ; recoupe le calcul indépendant en Python (2585 objets possibles)', () => {
    const rs = applyOrb(data, belt, 'alchemy');
    expect(rs).toHaveLength(2585);
    expect(total(rs)).toBeCloseTo(1, 12);
    expect(rs.every((r) => r.item.rarity === 'rare' && r.item.modIds.length === 4)).toBe(true);
    expect(chanceOf(rs, ['Belts/IncreasedLife'])).toBeCloseTo(0.3554913845835258, 12);
  });
});

describe('allOrbs et modChances', () => {
  it('bouclier rare : exaltée, chaos et annulation seulement, dans toutes les forces et omens', () => {
    const uses = allOrbs(data, shield);
    expect(new Set(uses.map((u) => u.orb))).toEqual(new Set(['exalted', 'chaos', 'annulment']));
    expect(uses.filter((u) => u.orb === 'exalted')).toHaveLength(12); // 3 forces × (aucun omen, sinistral, dextral, greater)
    expect(uses.every((u) => Math.abs(total(u.results) - 1) < 1e-12)).toBe(true);
  });

  it('modChances : un mod gardé à coup sûr vaut 1, un mod ajouté vaut sa chance', () => {
    const chances = modChances(applyOrb(data, shield, 'exalted'));
    expect(chances.get('Shields_str/FireResistance')).toBeCloseTo(1, 12);
    expect(chances.get('Shields_str/IncreasedLife')).toBeCloseTo(11000 / 69125, 12);
  });
});

describe('Essences', () => {
  const realNames = new Set(Object.values(fr.bases)); // noms anglais des objets du jeu (EE2)

  it('Essence of the Infinite sur des bottes Dex/Int : Dextérité ou Intelligence à parts égales (comme Craft of Exile), pas Dextérité à 100 %', () => {
    const magic: Item = { classId: 'Boots_dex_int', ilvl: 80, rarity: 'magic', corrupted: false, modIds: [] };
    const inf = allEssences(data, magic).find((u) => u.name === 'Essence of the Infinite')!;
    expect(inf.results.map((r) => [r.item.modIds[0], r.p]).sort()).toEqual([['Boots_dex_int/Essence_Dexterity', 0.5], ['Boots_dex_int/Essence_Intelligence', 0.5]]);
    const steps = applySteps(data, magic, [{ kind: 'essence', name: 'Essence of the Infinite' }]);
    expect(chanceOf(steps, ['Boots_dex_int/Essence_Dexterity'])).toBe(0.5);
  });

  // Couples absents de POE2_HTC, relevés sur poe2db le 12/11/2026 (essences_extra.json, INCERTITUDES D3)
  it('Essence of Enhancement sur un bouclier : préfixe garanti, valeurs de poe2db par niveau (27-42, 56-67, 68-79)', () => {
    const magic: Item = { classId: 'Shields_str', ilvl: 80, rarity: 'magic', corrupted: false, modIds: [] };
    const uses = allEssences(data, magic).filter((u) => u.name.endsWith('Essence of Enhancement'));
    expect(uses.map((u) => u.name)).toEqual(['Lesser Essence of Enhancement', 'Essence of Enhancement', 'Greater Essence of Enhancement']);
    const mod = data.mods.get('Shields_str/Essence_DefencesPercent')!;
    expect(mod.type).toBe('prefix');
    expect(mod.tiers.map((t) => [t.name, t.ranges])).toEqual([
      ['Lesser Essence of Enhancement', [[27, 42]]], ['Essence of Enhancement', [[56, 67]]], ['Greater Essence of Enhancement', [[68, 79]]]]);
    expect(mod.tiers[0]!.stats).toEqual(['local_armour_and_evasion_and_energy_shield_+%']); // relié par le texte anglais (stats_by_text)
    for (const u of uses) expect(u.results).toEqual([{ p: 1, item: { ...magic, rarity: 'rare', modIds: [mod.id] } }]);
    for (const cls of ['Bucklers', 'Foci', 'Shields_str_dex', 'Shields_str_int']) expect(essenceSteps(data, cls).map((s) => s.name)).toContain('Essence of Enhancement');
  });

  it('Essence of the Infinite sur une ceinture : Force, Dextérité ou Intelligence à parts égales (poe2db liste les trois)', () => {
    const magic: Item = { classId: 'Belts', ilvl: 80, rarity: 'magic', corrupted: false, modIds: ['Belts/IncreasedLife'] };
    for (const name of ['Lesser Essence of the Infinite', 'Essence of the Infinite', 'Greater Essence of the Infinite']) {
      const inf = allEssences(data, magic).find((u) => u.name === name)!;
      expect(inf.results.map((r) => [r.item.modIds[1], r.p]).sort()).toEqual([
        ['Belts/Essence_Dexterity', 1 / 3], ['Belts/Essence_Intelligence', 1 / 3], ['Belts/Essence_Strength', 1 / 3]]);
    }
    expect(data.mods.get('Belts/Essence_Strength')!.tiers.find((t) => t.name === 'Essence of the Infinite')!.ranges).toEqual([[17, 20]]);
    // bouclier For/Int : l'attribut de la base, comme nos armures (Craft of Exile : 1500 / 1500)
    const shieldMagic: Item = { classId: 'Shields_str_int', ilvl: 80, rarity: 'magic', corrupted: false, modIds: [] };
    expect(allEssences(data, shieldMagic).find((u) => u.name === 'Essence of the Infinite')!.results.map((r) => [r.item.modIds[0], r.p]).sort())
      .toEqual([['Shields_str_int/Essence_Intelligence', 0.5], ['Shields_str_int/Essence_Strength', 0.5]]);
  });

  it('Essence of Hysteria sur un focus : suffixe « Energy Shield Recharge Rate » 20-23 (poe2db), stat du jeu', () => {
    const focus: Item = { classId: 'Foci', ilvl: 80, rarity: 'rare', corrupted: false, modIds: ['Foci/IncreasedMana', 'Foci/FireResistance'] };
    const hys = allEssences(data, focus).filter((u) => u.name === 'Essence of Hysteria');
    expect(hys.map((u) => u.omen)).toEqual([undefined, 'sinistral', 'dextral']);
    const mod = data.mods.get(hys[0]!.mod)!;
    expect([mod.type, mod.text, mod.tiers[0]!.ranges, mod.tiers[0]!.stats]).toEqual(['suffix', '#% increased Energy Shield Recharge Rate', [[20, 23]], ['energy_shield_recharge_rate_+%']]);
  });

  it('alliages : comme une essence parfaite (mod garanti de poe2db), sans omen de Crystallisation, pas sur un objet qui a un mod d’artisanat', () => {
    const boots = real('bottes-profanees.txt'); // rare, 6 mods, côté suffixe plein
    const cyclonic = allEssences(data, boots).filter((u) => u.name === 'Cyclonic Alloy');
    expect(cyclonic).toHaveLength(1); // une seule façon : pas d'omen
    expect(data.mods.get(cyclonic[0]!.mod)!.text).toBe('#% increased Skill Effect Duration'); // poe2db : « Boots: (15—19)% increased Skill Effect Duration »
    expect(cyclonic[0]!.results.map((r) => r.p)).toEqual([1 / 3, 1 / 3, 1 / 3]); // suffixes pleins : un des 3 suffixes retiré (R6)
    expect(cyclonic[0]!.results.every((r) => r.item.crafted?.includes(cyclonic[0]!.mod))).toBe(true);
    const names = [...new Set(allEssences(data, boots).filter((u) => u.name.includes('Alloy')).map((u) => u.name))];
    expect(names.every((n) => realNames.has(n)), names.join()).toBe(true);
    expect(essenceSteps(data, 'Bows').map((s) => s.name)).toContain("The Runebinder's Alloy"); // nom du jeu, avec l'apostrophe
    expect(essenceSteps(data, 'Bows').filter((s) => s.name.includes('Alloy') && s.omen)).toEqual([]);
    const crafted = { ...boots, crafted: [boots.modIds[0]!] };
    expect(allEssences(data, crafted).some((u) => u.name.includes('Alloy'))).toBe(false);
    expect(allEssences(data, crafted).some((u) => u.name === 'Essence of Horror')).toBe(true); // les essences, elles, restent
  });

  it('Lesser / normale / Greater sur un magique : rare avec le mod garanti, à 100 %', () => {
    const uses = allEssences(data, bow);
    expect(uses.length).toBeGreaterThan(0);
    for (const u of uses.filter((u) => !u.name.includes('the Infinite'))) { // Infinite : un des trois attributs (test plus bas)
      expect(u.results).toHaveLength(1);
      expect(u.results[0]).toMatchObject({ p: 1, item: { rarity: 'rare', modIds: [...bow.modIds, u.mod] } });
      expect(realNames.has(u.name), u.name).toBe(true);
    }
    expect(uses.some((u) => u.name.startsWith('Perfect'))).toBe(false);
  });

  it('Perfect sur un rare : un mod retiré à chances égales, puis le mod garanti ajouté', () => {
    const uses = allEssences(data, shield);
    expect(uses.filter((u) => !u.omen).length).toBeGreaterThan(0);
    for (const u of uses.filter((u) => !u.omen)) {
      expect(u.results.map((r) => r.p)).toEqual([0.25, 0.25, 0.25, 0.25]);
      expect(u.results.every((r) => r.item.modIds.length === 4 && r.item.modIds.includes(u.mod))).toBe(true);
      expect(realNames.has(u.name), u.name).toBe(true);
    }
  });

  it('côté du mod garanti plein : le mod retiré est pris de ce côté (hypothèse R6)', () => {
    // 3 préfixes (plein) + 1 suffixe ; Essence of Hysteria ajoute un préfixe sur un bouclier
    const item = { ...shield, modIds: ['Shields_str/IncreasedLife', 'Shields_str/LocalPhysicalDamageReductionRating', 'Shields_str/ThornsPhysicalDamage', 'Shields_str/FireResistance'] };
    const uses = allEssences(data, item).filter((u) => u.name === 'Essence of Hysteria');
    expect(uses.map((u) => u.omen)).toEqual([undefined, 'sinistral']); // dextre : retirer un suffixe ne libérerait pas de préfixe
    expect(uses[0]!.results.map((r) => r.p)).toEqual([1 / 3, 1 / 3, 1 / 3]);
    expect(uses.every((u) => u.results.every((r) => r.item.modIds.includes('Shields_str/FireResistance')))).toBe(true);
  });

  it('rien sur un objet normal ou corrompu', () => {
    expect(allEssences(data, belt)).toEqual([]);
    expect(allEssences(data, { ...bow, corrupted: true })).toEqual([]);
  });
});

describe('Désécration', () => {
  it('bouclier niveau 78 : côte préservée et antique (pas rongée), 17 mods profanés (12 de POE2_HTC + 5 du jeu), rien retiré à 4 mods', () => {
    const d = allDesecrations(data, shield);
    expect(d.map((x) => x.bone)).toEqual(['Preserved Rib', 'Ancient Rib']);
    expect(d.every((x) => x.mods.length === 17 && x.removal.length === 0)).toBe(true);
    // mod « Abyss » du jeu absent de POE2_HTC, repris de RePoE 0.5.5.8 (vu aussi dans Craft of Exile)
    expect(d[0]!.mods.some((id) => data.mods.get(id)!.text === 'Shield Skills fully Break Armour when they Heavy Stun targets')).toBe(true);
    expect(d.every((x) => new Set(Object.values(fr.bases)).has(x.bone))).toBe(true);
  });

  it('niveau 60 : la côte rongée est possible, mais aucun mod profané connu (tous de niveau 65)', () => {
    const d = allDesecrations(data, { ...shield, ilvl: 60 });
    expect(d.map((x) => x.bone)).toContain('Gnawed Rib');
    expect(d.every((x) => x.mods.length === 0)).toBe(true);
  });

  it('objet plein (6 mods) : un mod actuel retiré à chances égales', () => {
    const full = applyOrb(data, shield, 'exalted', { omen: 'greater' })[0]!.item;
    expect(allDesecrations(data, full)[0]!.removal.map((r) => r.p)).toEqual(Array(6).fill(1 / 6));
  });

  it('omens : Necromancy garde un seul côté ; les seigneurs, un seul seigneur, sur armes et bijoux seulement', () => {
    const mods = allDesecrations(data, shield)[0]!.mods; // boucliers : que des suffixes profanés dans nos données
    expect(desecrationOmen(data, shield.classId, mods, 'sinistral')).toEqual([]);
    expect(desecrationOmen(data, shield.classId, mods, 'liege')).toBeNull(); // bouclier : « Weapon or Jewellery » seulement
    const ring: Item = { classId: 'Rings', ilvl: 82, rarity: 'rare', corrupted: false, modIds: [] };
    const all = allDesecrations(data, ring)[0]!.mods;
    const side = (ids: string[]) => new Set(ids.map((id) => data.mods.get(id)!.type));
    const [pre, suf] = (['sinistral', 'dextral'] as const).map((o) => desecrationOmen(data, 'Rings', all, o)!);
    expect([side(pre!), side(suf!)]).toEqual([new Set(['prefix']), new Set(['suffix'])]);
    expect(pre!.length + suf!.length).toBe(all.length);
    const lords = (['liege', 'sovereign', 'blackblooded'] as const).map((o) => desecrationOmen(data, 'Rings', all, o)!);
    expect(lords.every((l) => l.length > 0)).toBe(true);
    expect(lords.flat().sort()).toEqual([...all].sort()); // chaque mod profané de bague a un seul seigneur
  });
});

describe('Omen of Light', () => {
  it('Annulation : retire seulement le mod profané (bottes réelles) ; inutilisable sans mod profané', () => {
    const boots = real('bottes-profanees.txt');
    const rs = applyOrb(data, boots, 'annulment', { omen: 'light' });
    expect(rs).toHaveLength(1);
    expect(rs[0]!.p).toBe(1);
    expect(rs[0]!.item.modIds).toEqual(boots.modIds.filter((id) => !boots.desecrated!.includes(id)));
    expect(allDesecrations(data, rs[0]!.item).length).toBeGreaterThan(0); // de nouveau profanable
    expect(applyOrb(data, shield, 'annulment', { omen: 'light' })).toEqual([]);
    expect(() => applyOrb(data, shield, 'chaos', { omen: 'light' })).toThrow(/Light/);
  });
});

describe('chanceOf', () => {
  it('« au moins un » et « tous » des mods voulus', () => {
    const rs = applyOrb(data, shield, 'exalted');
    const life = 'Shields_str/IncreasedLife', str = 'Shields_str/Strength';
    expect(chanceOf(rs, [life, str])).toBeCloseTo(chanceOf(rs, [life]) + chanceOf(rs, [str]), 12);
    expect(chanceOf(rs, [life, str], true)).toBe(0); // une seule orbe n'en ajoute qu'un
  });
});

describe('Paliers (tierShares)', () => {
  const life = data.mods.get('Shields_str/IncreasedLife')!; // 11 paliers de poids 1000, niveaux 1 à 70

  it('bouclier réel, Orbe exaltée : chaque palier vaut poids / 69 125, comme la colonne « % de poids » de Craft of Exile', () => {
    const shares = tierShares(life.tiers, 78);
    expect(shares.map((s) => s.palier)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]); // palier 1 = le meilleur
    expect(shares[0]!.tier.ilvl).toBe(70);
    const pLife = chanceOf(applyOrb(data, shield, 'exalted'), [life.id]);
    for (const s of shares) expect(pLife * s.share).toBeCloseTo(1000 / 69125, 12); // 1,447 %
  });

  it('bouclier réel, Orbe exaltée : poids affichés = ceux du tableau de Craft of Exile (Vie 11 000, total 69 125)', () => {
    expect(modWeight(life.tiers, 78)).toBe(11000);
    expect(addDraw(data, shield).reduce((s, d) => s + modWeight(d.mod.tiers, 78), 0)).toBe(69125);
  });

  it('force de l’orbe et niveau de l’objet : les paliers hors de portée valent 0', () => {
    const perfect = tierShares(life.tiers, 78, 50); // paliers de niveau 54, 60, 65, 70
    expect(perfect.map((s) => s.share)).toEqual([0.25, 0.25, 0.25, 0.25, 0, 0, 0, 0, 0, 0, 0]);
    const low = tierShares(life.tiers, 65); // palier 1 (niveau 70) pas encore possible
    expect(low[0]!.share).toBe(0);
    expect(low[1]!.share).toBeCloseTo(1 / 10, 12);
  });

  // Texte des orbes Greater/Perfect en jeu (fil officiel 3863566) ; même règle dans Craft of Exile (relevé le 11/11/2026).
  it('aucun palier au niveau minimum : le mod reste possible à son plus haut palier permis par l’objet', () => {
    const beltLife = data.mods.get('Belts/IncreasedLife')!; // palier 1 au niveau 65
    expect(tierShares(beltLife.tiers, 100, 70).map((s) => s.share)).toEqual([1, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(tierShares(life.tiers, 65, 70)[1]!.share).toBe(1); // bouclier niveau 65 : palier 2 (niveau 65), le 1 étant hors de portée
    const belt = { classId: 'Belts', ilvl: 100, rarity: 'magic' as const, corrupted: false, modIds: ['Belts/Strength'] };
    // Craft of Exile : Vie 12,9 % avec l'Augmentation parfaite (palier 1 seul, poids 1000)
    expect(chanceOf(applyOrb(data, belt, 'augmentation', { strength: 'perfect' }), [beltLife.id])).toBeGreaterThan(0.12);
  });

  it('chanceOf avec un palier voulu : chance du mod × part des bons paliers ; « tous » multiplie, « au moins un » combine', () => {
    const rs = applyOrb(data, shield, 'exalted');
    const top3 = (id: string) => (id === life.id ? tierShares(life.tiers, 78).filter((s) => s.palier <= 3).reduce((a, s) => a + s.share, 0) : 1);
    expect(chanceOf(rs, [life.id], false, top3)).toBeCloseTo(3000 / 69125, 12); // paliers 1 à 3, poids 1000 chacun
    expect(chanceOf(rs, [life.id])).toBeCloseTo(11000 / 69125, 12); // sans palier : inchangé
    const fire = 'Shields_str/FireResistance'; // déjà sur l'objet : gardé à coup sûr
    expect(chanceOf(rs, [life.id, fire], true, top3)).toBeCloseTo(3000 / 69125, 12);
    expect(chanceOf(rs, [life.id, fire], false, (id) => (id === fire ? 0 : top3(id)))).toBeCloseTo(3000 / 69125, 12);
  });

  it('palier du mod d’une essence : le palier normal aux mêmes valeurs', () => {
    expect(essencePalier(data, 'Belts', 'Greater Essence of the Body', 'Belts/Essence_IncreasedLife')).toBe(3); // 100-119, comme « Virile »
    expect(essencePalier(data, 'Belts', 'Lesser Essence of the Body', 'Belts/Essence_IncreasedLife')).toBe(8); // 30-39, « Sanguine »
    expect(essencePalier(data, 'Shields_str', 'Essence of Hysteria', 'Shields_str/PerfectEssence_IncreasedShieldBlockPercentage')).toBeUndefined();
  });

  it('allOrbs donne le niveau minimum de chaque force', () => {
    const floors = allOrbs(data, shield).filter((u) => u.orb === 'exalted' && !u.omen).map((u) => u.floor);
    expect(floors).toEqual([0, 35, 50]);
  });
});

describe('Enchaînements de deux étapes (bestPairs)', () => {
  it('bouclier réel, Vie voulue : chaque chance = celle d’applySteps sur ces deux étapes, et le meilleur fait mieux qu’une seule', () => {
    const life = 'Shields_str/IncreasedLife';
    const pairs = bestPairs(data, shield, [life], { top: 10 });
    for (const x of pairs) expect(x.p).toBeCloseTo(chanceOf(applySteps(data, shield, x.steps), [life]), 12);
    const single = Math.max(...allOrbs(data, shield).map((u) => chanceOf(u.results, [life])));
    expect(single).toBeCloseTo(0.3929, 4); // Orbe exaltée + Greater Exaltation
    expect(pairs[0]!.p).toBeGreaterThan(single + 0.15);
    expect(pairs.map((x) => x.p)).toEqual([...pairs.map((x) => x.p)].sort((a, b) => b - a));
  });

  it('objet corrompu : aucun enchaînement', () => {
    expect(bestPairs(data, { ...shield, corrupted: true }, ['Shields_str/IncreasedLife'])).toEqual([]);
  });
});

describe('Suite d’étapes (applySteps)', () => {
  const exalt = { kind: 'orb', orb: 'exalted', strength: 'base' } as const;
  const life = 'Shields_str/IncreasedLife';

  it('une étape = l’orbe seule', () => {
    expect(applySteps(data, shield, [exalt])).toEqual(applyOrb(data, shield, 'exalted'));
  });

  it('deux Exaltées = Exaltée + omen Greater Exaltation (deux tirages de suite)', () => {
    const two = applySteps(data, shield, [exalt, exalt]);
    expect(total(two)).toBeCloseTo(1, 12);
    expect(chanceOf(two, [life])).toBeCloseTo(chanceOf(applyOrb(data, shield, 'exalted', { omen: 'greater' }), [life]), 12);
  });

  it('une étape impossible laisse l’objet tel quel (Royal sur un rare)', () => {
    const rs = applySteps(data, shield, [{ kind: 'orb', orb: 'regal', strength: 'base' }]);
    expect(rs).toEqual([{ item: shield, p: 1 }]);
  });

  it('ceinture normale : Transmutation → Augmentation → Royal donne un rare à 3 mods', () => {
    const rs = applySteps(data, belt, (['transmutation', 'augmentation', 'regal'] as const).map((orb) => ({ kind: 'orb', orb, strength: 'base' }) as const));
    expect(total(rs)).toBeCloseTo(1, 12);
    expect(rs.every((r) => r.item.rarity === 'rare' && r.item.modIds.length === 3)).toBe(true);
  });

  it('essence dans une suite : arc magique, Essence de Abrasion = mod garanti', () => {
    const name = essenceSteps(data, bow.classId).find((e) => e.name.startsWith('Lesser Essence of Abrasion'))!.name;
    const rs = applySteps(data, bow, [{ kind: 'essence', name }]);
    expect(rs).toHaveLength(1);
    expect(rs[0]!.item.rarity).toBe('rare');
  });

  it('orbSteps liste chaque combinaison une fois (27 sur le bouclier = allOrbs)', () => {
    expect(orbSteps().length).toBeGreaterThan(allOrbs(data, shield).length);
    expect(allOrbs(data, shield)).toHaveLength(27);
  });
});

/** L'objet sans ce mod ni son niveau. */
const minus = (item: Item, id: string): Item => ({ ...item, modIds: item.modIds.filter((m) => m !== id), levels: Object.fromEntries(Object.entries(item.levels!).filter(([m]) => m !== id)) });

describe('Omen of Whittling et Orbe de fracture', () => {
  const thorns = 'Shields_str/ThornsPhysicalDamage'; // niveau 1 : le plus bas des 4 mods du bouclier

  it('le bouclier lu porte le niveau de chaque mod', () => {
    expect(shield.levels).toEqual({
      'Shields_str/LocalPhysicalDamageReductionRating': 46, [thorns]: 1,
      'Shields_str/ArmourAppliesToElementalDamage': 66, 'Shields_str/FireResistance': 71,
    });
  });

  it('Whittling : le Chaos retire le mod de plus bas niveau, puis ajoute comme une Exaltée', () => {
    const rs = applyOrb(data, shield, 'chaos', { omen: 'whittling' });
    expect(rs).toEqual(applyOrb(data, minus(shield, thorns), 'exalted'));
  });

  it('Whittling : inutilisable si le niveau d’un mod est inconnu, et seulement avec le Chaos', () => {
    expect(applyOrb(data, { ...shield, levels: undefined }, 'chaos', { omen: 'whittling' })).toEqual([]);
    expect(() => applyOrb(data, shield, 'exalted', { omen: 'whittling' })).toThrow();
  });

  it('fracture : rare d’au moins 4 mods, chaque mod 1 chance sur n', () => {
    expect(fractureChances(shield).map((f) => f.p)).toEqual([0.25, 0.25, 0.25, 0.25]);
    expect(fractureChances(bow)).toEqual([]);
    // 1.0.0 : un mod profané ne se fracture pas, et ne compte pas dans les 4
    const one = shield.modIds[0]!;
    expect(fractureChances({ ...shield, desecrated: [one] })).toEqual([]);
    const five = { ...shield, modIds: [...shield.modIds, 'X'], desecrated: [one] };
    expect(fractureChances(five).map((f) => f.mod)).toEqual(five.modIds.filter((id) => id !== one));
  });

  it('bottes réelles avec un mod profané : retirable comme les autres, plus de désécration (recoupé avec CoE)', () => {
    const boots = real('bottes-profanees.txt');
    const cold = (rs: Result[]) => modChances(rs).get('Boots_dex_int/ColdResistance');
    // Craft of Exile, 11/11/2026, Résistance au froid voulue. Rune Uhtred's Sidereus sertie (simulateur de CoE) : Chaos 85,1 %,
    // Chaos + Dextral Erasure 70,3 % ; sans la rune : 85,4 % et 70,8 %. Annulation 83,3 %.
    expect(boots.extra).toHaveLength(7); // « Peut générer des modificateurs de Chronomancie (rune) »
    expect(cold(applyOrb(data, boots, 'chaos'))).toBeCloseTo(0.851, 2);
    expect(cold(applyOrb(data, boots, 'chaos', { omen: 'dextral' }))).toBeCloseTo(0.703, 2);
    const noRune = { ...boots, extra: undefined };
    expect(cold(applyOrb(data, noRune, 'chaos'))).toBeCloseTo(0.854, 2);
    expect(cold(applyOrb(data, noRune, 'chaos', { omen: 'dextral' }))).toBeCloseTo(0.708, 2);
    expect(addDraw(data, { ...boots, modIds: [] }).some((d) => d.mod.id === 'Boots_dex_int/Rune_chronomancy_DodgeRoll')).toBe(true);
    expect(addDraw(data, { ...noRune, modIds: [] }).some((d) => d.mod.id.includes('/Rune_'))).toBe(false);
    expect(applyOrb(data, boots, 'annulment').map((r) => r.p)).toEqual(Array(6).fill(1 / 6));
    expect(allDesecrations(data, boots)).toEqual([]); // « cannot be Desecrated again »
    expect(allDesecrations(data, { ...boots, desecrated: [] }).length).toBeGreaterThan(0);
  });

  it('mod fissuré : jamais retiré (Chaos, Annulation, Perfect, os), pas de seconde fracture', () => {
    const fx = { ...shield, fractured: [thorns] };
    expect(applyOrb(data, fx, 'annulment').map((r) => r.p)).toEqual([1 / 3, 1 / 3, 1 / 3]);
    for (const r of [...applyOrb(data, fx, 'chaos'), ...allEssences(data, fx).flatMap((u) => u.results)]) expect(r.item.modIds).toContain(thorns);
    // Chaos = retrait parmi les 3 autres, puis ajout : même résultat que l'Exaltée sur chacun des 3 objets.
    const others = shield.modIds.filter((id) => id !== thorns);
    const life = 'Shields_str/IncreasedLife';
    const viaExalt = others.reduce((s, id) => s + (modChances(applyOrb(data, { ...fx, modIds: shield.modIds.filter((m) => m !== id) }, 'exalted')).get(life) ?? 0) / 3, 0);
    expect(viaExalt).toBeGreaterThan(0);
    expect(modChances(applyOrb(data, fx, 'chaos')).get(life)).toBeCloseTo(viaExalt, 12);
    // Craft of Exile, 11/11/2026 (marque « (fractured) ») : Chaos 69,8 %, Annulation 66,7 %, Whittling 100 % pour la Résistance au feu.
    expect(modChances(applyOrb(data, fx, 'chaos')).get('Shields_str/FireResistance')).toBeCloseTo(0.698, 2);
    // Whittling : le plus bas (Épines) est fissuré, donc le plus bas des autres part (Blindé, niveau 46).
    const armour = 'Shields_str/LocalPhysicalDamageReductionRating';
    expect(applyOrb(data, fx, 'chaos', { omen: 'whittling' })).toEqual(applyOrb(data, minus(fx, armour), 'exalted'));
    expect(fractureChances(fx)).toEqual([]);
    expect(applyOrb(data, { ...fx, fractured: shield.modIds }, 'annulment')).toEqual([]);
  });
});

// Données du jeu 1.0.0 lues par l'overlay (les tests plus haut gardent la 0.5.0, figée, pour leurs chiffres exacts).
describe('données 1.0.0', () => {
  const d10 = loadPatch('1.0.0');
  const cls = (id: string) => d10.classes.find((c) => c.id === id);
  it('nouvelles classes : épées, dagues, et les boucliers en trois classes', () => {
    for (const id of ['OneHand_Swords', 'TwoHand_Swords', 'Daggers', 'Tower_Shields', 'Targes', 'Crest_Shields']) expect(cls(id), id).toBeDefined();
    expect(cls('Shields_str')).toBeUndefined();
    expect(d10.game).toMatch(/^1\.0\./);
  });
  it('poids estimés par POE2_HTC repérés, poids publiés non', () => {
    const mods = [...d10.mods.values()].filter((m) => m.source === 'normal');
    const estimated = (cls: string) => mods.filter((m) => m.id.startsWith(`${cls}/`) && estimatedWeight(m)).map((m) => m.id.split('/')[1]!).sort();
    expect(estimated('OneHand_Swords').length).toBeGreaterThan(20);
    expect(estimated('Daggers')).toEqual([]); // publiés par poe2db depuis
    // 1.0.1 : poids de poe2db (500, 1000) corrigés d'après les notes de patch (« roughly 50% more often », « 20% less often »)
    expect(estimated('Rings')).toEqual(['ColdDamagePercentage', 'FireDamagePercentage', 'IncreasedChaosDamage', 'LifeRegeneration', 'LightningDamagePercentage']);
    expect(['FireDamagePercentage', 'LifeRegeneration'].map((m) => d10.mods.get(`Rings/${m}`)!.tiers[0]!.weight)).toEqual([750, 800]);
  });
  it('chiffres de Craft of Exile (repris par POE2_HTC) : jamais dans nos données, le poids reste inconnu', () => {
    const all = [...d10.mods.values()];
    expect(all.flatMap((m) => m.tiers).filter((t) => t.weightSource === 'craft-of-exile')).toEqual([]);
    for (const id of ['Rings/IncreasedCastSpeed', 'Amulets/IncreasedCastSpeed', 'Gloves_int/CriticalStrikeChance']) expect(unknownWeight(d10.mods.get(id)!), id).toBe(true);
  });
  it('mods profanés que le jeu interdit sur la classe retirés (parade sur un Pavois), gardés ailleurs', () => {
    const pool = (id: string) => [...cls(id)!.pools.desecrated!.prefixes, ...cls(id)!.pools.desecrated!.suffixes];
    expect(pool('Tower_Shields')).not.toContain('Tower_Shields/Desecrated_ParriedDebuff');
    expect(pool('Crest_Shields')).not.toContain('Crest_Shields/Desecrated_ParriedDebuff');
    expect(pool('Crest_Shields')).toContain('Crest_Shields/AbyssModShieldKurgalSuffixEnergyShieldRechargeRateBlockedRecently'); // base Force/Int ; id du jeu depuis la 1.0.1
  });
  it('Flux (1.0) : un seul mod de résistance d’un autre élément, au hasard, devient celui du Flux', () => {
    const ring: Item = { classId: 'Rings', ilvl: 80, rarity: 'rare', corrupted: false, modIds: ['Rings/FireResistance', 'Rings/LightningResistance', 'Rings/IncreasedLife'], levels: { 'Rings/FireResistance': 82 } };
    const cold = applyFlux(d10, ring, 'cold');
    expect(cold.map((r) => [r.item.modIds, r.p])).toEqual([
      [['Rings/ColdResistance', 'Rings/LightningResistance', 'Rings/IncreasedLife'], 0.5],
      [['Rings/FireResistance', 'Rings/ColdResistance', 'Rings/IncreasedLife'], 0.5],
    ]);
    expect(cold[0]!.item.levels).toEqual({}); // palier du mod transformé : non calculé
    expect(applySteps(d10, ring, [{ kind: 'flux', flux: 'cold' }])).toHaveLength(2);
    // le mod d'arrivée est déjà là (« can no longer create multiple modifiers of the same type ») : cas non écrit, pas proposé
    expect(applyFlux(d10, ring, 'fire')).toEqual([]);
    expect(applyFlux(d10, { ...ring, modIds: ['Rings/FireResistance', 'Rings/ChaosResistance'] }, 'chaos')).toEqual([]);
    // mod fissuré à transformer : non écrit ; aucune résistance : inutilisable ; objet corrompu : inutilisable
    expect(applyFlux(d10, { ...ring, fractured: ['Rings/LightningResistance'] }, 'cold')).toEqual([]);
    expect(applyFlux(d10, { ...ring, modIds: ['Rings/IncreasedLife'] }, 'cold')).toEqual([]);
    expect(applyFlux(d10, { ...ring, corrupted: true }, 'cold')).toEqual([]);
    expect(allFluxes(d10, ring).map((f) => f.flux)).toEqual(['cold', 'chaos']);
    expect(applyFlux(d10, ring, 'chaos').flatMap((r) => r.item.modIds)).toContain('Rings/ChaosResistance');
  });
  it('Essence of the Breach (1.0) : son mod garanti est fissuré et d’artisanat, puis jamais retiré', () => {
    const amulet: Item = { classId: 'Amulets', ilvl: 80, rarity: 'rare', corrupted: false, modIds: ['Amulets/IncreasedLife', 'Amulets/IncreasedMana', 'Amulets/Strength'] };
    const quality = 'Amulets/PerfectEssence_LocalMaximumQuality';
    const breach = allEssences(d10, amulet).find((u) => u.name === 'Essence of the Breach' && !u.omen)!;
    expect(breach.results.length).toBeGreaterThan(0);
    for (const r of breach.results) expect(r.item).toMatchObject({ fractured: [quality], crafted: [quality] });
    for (const r of applyOrb(d10, breach.results[0]!.item, 'chaos')) expect(r.item.modIds).toContain(quality);
    expect(allEssences(d10, { ...amulet, crafted: ['Amulets/Strength'] }).some((u) => u.name === 'Essence of the Breach')).toBe(false);
  });
  it('essences relevées à la main en 0.5 reprises sur les boucliers renommés', () => {
    expect(d10.essences.find((e) => e.name === 'Enhancement')!.tiers.GREATER).toContain('Tower_Shields/Essence_DefencesPercent');
  });
  it('les trois boucliers de la 1.0 prennent l’os des armures (Rib), et pas les omens des seigneurs', () => {
    for (const classId of ['Tower_Shields', 'Targes', 'Crest_Shields', 'Bucklers']) {
      const d = allDesecrations(d10, { classId, ilvl: 80, rarity: 'rare', corrupted: false, modIds: [] });
      expect(d.map((x) => x.bone), classId).toEqual(['Preserved Rib', 'Ancient Rib']);
      expect(desecrationOmen(d10, classId, d[0]!.mods, 'liege'), classId).toBeNull();
    }
  });
  it('tablette rare : 2 préfixes et 2 suffixes au plus', () => {
    const tablet: Item = { classId: 'Tablets_ritual', ilvl: 80, rarity: 'normal', corrupted: false, modIds: [] };
    const rares = applyOrb(d10, { ...tablet, rarity: 'rare', modIds: cls('Tablets_ritual')!.pools.normal.prefixes.slice(0, 1) }, 'exalted', { omen: 'greater' });
    const full = applySteps(d10, rares[0]!.item, [{ kind: 'orb', orb: 'exalted', strength: 'base' }])[0]!.item;
    expect(full.modIds).toHaveLength(4);
    expect(applyOrb(d10, full, 'exalted')).toEqual([]);
    expect(total(applyOrb(d10, full, 'chaos'))).toBeCloseTo(1, 12);
  });
  // toutes les classes : somme des chances 1, jamais deux fois le même mod, jamais plus de mods que la rareté ne permet
  it('invariants sur toutes les classes, objets tirés au hasard', () => {
    let seed = 1;
    const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    for (const c of d10.classes) for (let t = 0; t < 8; t++) {
      let it: Item = { classId: c.id, ilvl: [1, 45, 64, 82][t % 4]!, rarity: t % 4 === 1 ? 'magic' : 'rare', corrupted: false, modIds: [], levels: {} };
      for (let k = 0, n = it.rarity === 'magic' ? 1 : 1 + Math.floor(rnd() * 6); k < n; k++) {
        const d = addDraw(d10, it);
        if (!d.length) break;
        const { mod } = d[Math.floor(rnd() * d.length)]!;
        it = { ...it, modIds: [...it.modIds, mod.id], levels: { ...it.levels, [mod.id]: mod.tiers[0]!.ilvl } };
      }
      const perfect = allEssences(d10, it).filter((e) => e.results.length > 1);
      if (t % 2 && perfect.length) it = perfect[Math.floor(rnd() * perfect.length)]!.results[0]!.item; // porte déjà un mod d'essence parfaite
      const cap = it.rarity === 'magic' ? 1 : c.id.startsWith('Tablets') ? 2 : 3;
      for (const u of [...allOrbs(d10, it), ...allEssences(d10, it)]) {
        const what = `${c.id} ${JSON.stringify(it.modIds)} ${'orb' in u ? u.orb : u.name} ${u.omen}`;
        if (Math.abs(total(u.results) - 1) > 1e-9) throw new Error(`somme ${total(u.results)} : ${what}`);
        for (const { item: r } of u.results) {
          if (new Set(r.modIds).size !== r.modIds.length) throw new Error(`mod en double : ${what}`);
          if (r.rarity === it.rarity) for (const side of ['prefix', 'suffix']) if (r.modIds.filter((id) => d10.mods.get(id)!.type === side).length > cap) throw new Error(`trop de mods : ${what}`);
        }
      }
    }
  }, 60_000);
});

describe('mod retiré puis revenu', () => {
  const armour = 'Shields_str/LocalPhysicalDamageReductionRating'; // palier 5 sur le bouclier réel
  const want = (rs: Result[], max: number, floor = 0) => chanceOf(rs, [armour], false, (id, it) => tierChance(data.mods.get(id)!.tiers, { level: it.levels?.[id], ilvl: 78, floor, max }));

  it('meilleur palier d’un mod déjà présent : le Chaos peut le retirer et le remettre plus haut (avant : 0 %)', () => {
    const w = (id: string) => modWeight(data.mods.get(id)!.tiers, 78);
    // retiré 1 fois sur 4 ; il reste alors 1 préfixe et 2 suffixes, puis paliers 1 à 4 parmi les siens
    const after = addDraw(data, { ...shield, modIds: shield.modIds.filter((m) => m !== armour) }).find((d) => d.mod.id === armour)!.p;
    expect(want(applyOrb(data, shield, 'chaos'), 4)).toBeCloseTo((1 / 4) * after * (4000 / w(armour)), 12);
    expect(want(applyOrb(data, shield, 'annulment'), 4)).toBe(0); // l'Annulation ne le remet pas
    // palier 5 accepté : gardé (3 fois sur 4), ou revenu à un palier 1 à 5
    expect(want(applyOrb(data, shield, 'chaos'), 5)).toBeCloseTo(3 / 4 + (1 / 4) * after * (5000 / w(armour)), 12);
  });

  it('il perd son ancien niveau : Whittling ne se fie plus à un palier disparu', () => {
    const back = applyOrb(data, shield, 'chaos').filter((r) => shield.modIds.every((id) => r.item.modIds.includes(id)));
    expect(back).toHaveLength(4); // un objet par mod revenu, pas confondus
    for (const r of back) expect(Object.keys(r.item.levels!)).toHaveLength(3);
    for (const r of back) expect(applyOrb(data, r.item, 'chaos', { omen: 'whittling' })).toEqual([]);
  });

  it('il n’est plus profané ni d’artisanat', () => {
    const rs = applyOrb(data, { ...shield, desecrated: [armour], crafted: [armour] }, 'chaos', { omen: 'sinistral' });
    const redrawn = rs.filter((r) => r.item.modIds.includes(armour) && r.item.levels![armour] === undefined);
    expect(redrawn.length).toBeGreaterThan(0);
    for (const r of redrawn) expect([r.item.desecrated, r.item.crafted]).toEqual([[], []]);
  });

  it('essence parfaite dont l’objet a déjà le mod : pas proposée (deux fois le même mod donnait jusqu’à 200 %)', () => {
    const once = allEssences(data, shield).find((u) => u.name === 'Essence of Hysteria' && !u.omen)!;
    expect(allEssences(data, once.results[0]!.item).some((u) => u.name === 'Essence of Hysteria')).toBe(false);
    const hysteria = { kind: 'essence' as const, name: 'Essence of Hysteria' };
    for (const p of modChances(applySteps(data, shield, [hysteria, hysteria])).values()) expect(p).toBeLessThanOrEqual(1 + 1e-9);
  });
});

// Relecture du simulateur, 24/12/2026.
describe('simulateur : longues suites et objets normaux (1.0)', () => {
  const d10 = loadPatch('1.0.0');
  const normal = (cls: string): Item => ({ classId: cls, ilvl: 82, rarity: 'normal', corrupted: false, modIds: [] } as unknown as Item);
  const orb = (o: Orb): Step => ({ kind: 'orb', orb: o, strength: 'base' });

  it('anneau normal : enchaînements trouvés vite (avant : plus d\'une minute, overlay figé), et justes à 2 points près', () => {
    const ring = normal('Rings'), life = d10.classes.find((c) => c.id === 'Rings')!.pools.normal.prefixes.find((id) => id.endsWith('/IncreasedLife'))!;
    const t = performance.now();
    const pairs = bestPairs(d10, ring, [life], { top: Infinity });
    expect(performance.now() - t).toBeLessThan(15_000); // 1 à 2 s mesurées ; marge pour une machine chargée
    const p = pairs.find((x) => JSON.stringify(x.steps.map((s) => s.kind === 'orb' && [s.orb, s.strength, s.omen])) === JSON.stringify([['alchemy', 'base', undefined], ['exalted', 'base', undefined]]))!;
    expect(p.approx).toBe(true);
    expect(Math.abs(p.p - chanceOf(applySteps(d10, ring, [orb('alchemy'), orb('exalted')]), [life]))).toBeLessThan(0.02);
    expect(pairs.find((x) => x.steps[0]!.kind === 'orb' && x.steps[0]!.orb === 'transmutation')!.approx).toBe(false);
  }, 60_000);

  it('une 2e étape qui ne sert jamais ne fait jamais mieux que la première seule, même en calcul approché', () => {
    const ring = normal('Rings'), id = d10.classes.find((c) => c.id === 'Rings')!.pools.normal.prefixes[0]!;
    const one = chanceOf(applyOrb(d10, ring, 'alchemy'), [id]);
    const useless = bestPairs(d10, ring, [id], { top: Infinity }).filter((x) => x.steps.every((s) => s.kind === 'orb') && (x.steps[0] as { orb: Orb }).orb === 'alchemy' && ['transmutation', 'regal', 'augmentation'].includes((x.steps[1] as { orb: Orb }).orb));
    expect(useless.length).toBeGreaterThan(0);
    for (const x of useless) expect(x.p).toBeCloseTo(one, 12);
  }, 60_000);

  it('suite trop grande : échantillon régulier, somme 1, à 1 point près du calcul exact (limite du panneau, 10 000)', () => {
    const wand = normal('Wands'), steps = [orb('alchemy'), orb('exalted')]; // l'alchimie donne 22 439 objets
    const exact = modChances(applySteps(d10, wand, steps)), r = drain(playSuite(d10, wand, steps, 10_000));
    expect(r.approx).toBe(true);
    expect(r.results.reduce((a, x) => a + x.p, 0)).toBeCloseTo(1, 9);
    const near = modChances(r.results);
    for (const [id, p] of exact) expect(Math.abs((near.get(id) ?? 0) - p), id).toBeLessThan(0.01);
    expect(drain(playSuite(d10, wand, [orb('transmutation')], 10_000)).approx).toBe(false);
  }, 60_000);

  it('part des objets où chaque étape est sautée : 100 % pour une essence d\'un autre type d\'objet', () => {
    const boots = normal('Boots_dex');
    const r = drain(playSuite(d10, boots, [orb('transmutation'), { kind: 'essence', name: 'Essence of Nulle Part' }, orb('augmentation'), orb('exalted')]));
    expect(r.skipped).toHaveLength(4);
    r.skipped.forEach((x, k) => expect(x).toBeCloseTo(k % 2, 9));
  });

  it('étapes recoupées ou non : alliage, Infinite, Breach et Flux restent « non vérifié » dans une suite', () => {
    expect(checkedStep(orb('chaos'))).toBe(true);
    expect(checkedStep({ kind: 'essence', name: 'Greater Essence of the Body' })).toBe(true);
    expect(checkedStep({ kind: 'flux', flux: 'fire' })).toBe(false);
    for (const name of ["The Runebinder's Alloy", 'Lesser Essence of the Infinite', 'Essence of the Breach']) expect(checkedStep({ kind: 'essence', name }), name).toBe(false);
  });
});
