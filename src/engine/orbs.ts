import type { Item, Mod, PatchData, Tier } from './types.ts';

// Règles des orbes : textes du jeu relevés sur poe2db.tw (Stackable_Currency, Omen) le 10/11/2026.
// Les points non écrits dans ces textes sont des hypothèses, listées dans docs/INCERTITUDES.md (R2 à R5).

export type Orb = 'transmutation' | 'augmentation' | 'regal' | 'alchemy' | 'exalted' | 'chaos' | 'annulment';
export type Strength = 'base' | 'greater' | 'perfect';
/**
 * sinistral/dextral = omen de côté de l'orbe (Exaltation, Erasure, Annulment) ; greater = Greater Exaltation ;
 * whittling = Omen of Whittling (Chaos : « remove the lowest level modifier ») ;
 * light = Omen of Light (Annulation : « will remove only Desecrated modifiers »).
 * Plus obtenables (notes du patch 0.3.0) donc absents : omens de Coronation et d'Alchemy, Greater Annulment.
 * Homogenising (Exaltation, Coronation) : retiré des butins en 0.4 (INCERTITUDES R12).
 */
export type Omen = 'sinistral' | 'dextral' | 'greater' | 'whittling' | 'light';
export interface Result { item: Item; p: number }

type Side = Mod['type'];

/** « Minimum Modifier Level » des versions Greater / Perfect (poe2db). */
const FLOORS: Partial<Record<Orb, Record<Strength, number>>> = {
  transmutation: { base: 0, greater: 44, perfect: 70 },
  augmentation: { base: 0, greater: 44, perfect: 70 },
  regal: { base: 0, greater: 35, perfect: 50 },
  exalted: { base: 0, greater: 35, perfect: 50 },
  chaos: { base: 0, greater: 35, perfect: 50 },
};
const SIDE_OMENS: Orb[] = ['exalted', 'chaos', 'annulment'];
const GREATER_OMENS: Orb[] = ['exalted'];

/** Poids de 1 dans nos données : poids inconnu, pas « très rare » (INCERTITUDES D5 ; CoE donne 1000 par palier à certains). */
export const unknownWeight = (m: Mod) => m.tiers.some((t) => t.weight <= 1);
/** Poids estimé par POE2_HTC en attendant ceux de poe2db pour la 1.0 (INCERTITUDES D6) ; un poids inconnu reste signalé comme tel. */
export const estimatedWeight = (m: Mod) => !!m.weightsAssumed && !unknownWeight(m);

/** Objet que les orbes ne modifient plus : corrompu, reflété, sanctifié (« most methods », R17) ou non modifiable. */
const frozen = (item: Item) => item.corrupted || !!item.locked;
const familiesOf = (m: Mod) => (m.families?.length ? m.families : [m.family]);
/** Préfixes (et suffixes) permis : magique 1, rare 3 ; tablette rare 2 (guide Exiled Bench 0.5.5, R24). */
export const maxPerSide = (item: Pick<Item, 'rarity' | 'classId'>) => (item.rarity !== 'rare' ? 1 : item.classId.startsWith('Tablets') ? 2 : 3);
/** L'objet sans ce mod, et sans ce qu'on savait de lui (palier, profané, artisanat) : s'il revient, c'est un nouveau tirage. */
function without(item: Item, id: string): Item {
  const rest = (ids: string[]) => ids.filter((m) => m !== id);
  const drop = (o: Record<string, number>) => { const { [id]: _, ...others } = o; return others; };
  return {
    ...item, modIds: rest(item.modIds), ...(item.levels ? { levels: drop(item.levels) } : {}),
    ...(item.floors?.[id] !== undefined ? { floors: drop(item.floors) } : {}), ...(item.essencePaliers?.[id] !== undefined ? { essencePaliers: drop(item.essencePaliers) } : {}),
    ...(item.desecrated ? { desecrated: rest(item.desecrated) } : {}), ...(item.crafted ? { crafted: rest(item.crafted) } : {}),
  };
}
/** Ce qui distingue deux objets pour la suite : rareté, mods, et ce qu'on sait de chacun ; how : aussi la force d'orbe ou l'essence qui l'a donné (paliers). */
const stateKey = (item: Item, how = true) => `${item.rarity}|${item.modIds.map((id) =>
  `${id}:${item.levels?.[id] ?? ''}${item.fractured?.includes(id) ? 'f' : ''}${item.desecrated?.includes(id) ? 'd' : ''}${item.crafted?.includes(id) ? 'c' : ''}${how ? `:${item.floors?.[id] ?? ''}:${item.essencePaliers?.[id] ?? ''}` : ''}`).sort().join('|')}`;
/**
 * Paliers qu'un mod peut donner : niveau entre minIlvl (orbe Greater/Perfect) et l'ilvl de l'objet. Si aucun n'atteint minIlvl,
 * le mod n'est pas exclu : il sort à son plus haut palier permis par l'ilvl (texte de ces orbes en jeu, INCERTITUDES R13).
 * Les paliers sont rangés du plus bas au plus haut niveau.
 */
function eligible(tiers: Tier[], minIlvl: number, ilvl: number): Tier[] {
  const reachable = tiers.filter((t) => t.ilvl <= ilvl);
  const high = reachable.filter((t) => t.ilvl >= minIlvl);
  return high.length ? high : reachable.slice(-1);
}

function getMod(data: PatchData, id: string): Mod {
  const m = data.mods.get(id);
  if (!m) throw new Error(`mod inconnu : ${id}`);
  return m;
}

/**
 * Un mod ajouté au hasard : chaque mod possible avec sa probabilité.
 * Poids d'un mod = somme des poids de ses paliers possibles (voir eligible) ;
 * un seul tirage sur les côtés libres réunis (R2, recoupé avec le tableau de Craft of Exile).
 * Les limites de côté suivent la rareté de `item` (maxPerSide).
 */
export function addDraw(data: PatchData, item: Item, minIlvl = 0, side?: Side): { mod: Mod; p: number }[] {
  const cls = data.classes.find((c) => c.id === item.classId);
  if (!cls) throw new Error(`classe inconnue : ${item.classId}`);
  const present = item.modIds.map((id) => getMod(data, id));
  const taken = new Set(present.flatMap(familiesOf));
  const full = (s: Side) => present.filter((m) => m.type === s).length >= maxPerSide(item);

  const candidates: { mod: Mod; w: number }[] = [];
  for (const id of [...cls.pools.normal.prefixes, ...cls.pools.normal.suffixes, ...(item.extra ?? [])]) {
    const mod = getMod(data, id);
    if ((side && mod.type !== side) || full(mod.type) || familiesOf(mod).some((f) => taken.has(f))) continue;
    const w = modWeight(mod.tiers, item.ilvl, minIlvl);
    if (w > 0) candidates.push({ mod, w });
  }
  const total = candidates.reduce((s, c) => s + c.w, 0);
  return candidates.map(({ mod, w }) => ({ mod, p: w / total })).sort((a, b) => b.p - a.p);
}

/**
 * Paliers d'un mod, du meilleur (palier 1) au plus faible, avec la part de chacun quand ce mod est ajouté :
 * poids du palier / poids du mod, avec la même règle de niveau que addDraw ; 0 si le palier est hors de portée.
 */
/** Poids d'un mod au tirage : somme des poids de ses paliers possibles (voir eligible). */
export const modWeight = (tiers: Tier[], ilvl: number, minIlvl = 0) => eligible(tiers, minIlvl, ilvl).reduce((s, t) => s + t.weight, 0);

export function tierShares(tiers: Tier[], ilvl: number, minIlvl = 0): { palier: number; tier: Tier; share: number }[] {
  const ok = eligible(tiers, minIlvl, ilvl);
  const w = ok.reduce((s, t) => s + t.weight, 0);
  return tiers.map((t, i) => ({ palier: tiers.length - i, tier: t, share: w && ok.includes(t) ? t.weight / w : 0 })).reverse();
}

/** Regroupe les résultats identiques (stateKey) et trie du plus probable au moins probable. */
function merge(results: Result[]): Result[] {
  const byKey = new Map<string, Result>();
  for (const r of results) gather(byKey, r.item, r.p);
  return sorted(byKey);
}
function gather(byKey: Map<string, Result>, item: Item, p: number) {
  const key = stateKey(item);
  const prev = byKey.get(key);
  if (prev) prev.p += p;
  else byKey.set(key, { item, p });
}
const sorted = (byKey: Map<string, Result>) => [...byKey.values()].sort((a, b) => b.p - a.p);

/** Ajoute un mod par entrée de `sides` (undefined = n'importe quel côté). Rien d'ajoutable dès le 1er tirage → orbe inutilisable. */
function add(data: PatchData, start: Result[], minIlvl: number, sides: (Side | undefined)[]): Result[] {
  let results = start;
  for (const [step, side] of sides.entries()) {
    results = merge(results.flatMap(({ item, p }) => {
      const draws = addDraw(data, item, minIlvl, side);
      if (draws.length === 0) return step === 0 ? [] : [{ item, p }];
      return draws.map((d) => ({ item: { ...item, modIds: [...item.modIds, d.mod.id], ...(minIlvl ? { floors: { ...item.floors, [d.mod.id]: minIlvl } } : {}) }, p: p * d.p }));
    }));
  }
  return results;
}

/** Retire `count` mods, chacun au hasard et à chances égales parmi ceux du côté demandé, jamais un mod fissuré (R3). */
function remove(data: PatchData, start: Result[], side: Side | undefined, count: number): Result[] {
  let results = start;
  for (let step = 0; step < count; step++) {
    results = merge(results.flatMap(({ item, p }) => {
      const removable = item.modIds.filter((id) => !item.fractured?.includes(id) && (!side || getMod(data, id).type === side));
      if (removable.length === 0) return step === 0 ? [] : [{ item, p }];
      return removable.map((id) => ({ item: without(item, id), p: p / removable.length }));
    }));
  }
  return results;
}

/**
 * Applique une orbe (avec sa force et un omen éventuel) et renvoie tous les objets possibles avec leur probabilité.
 * Renvoie [] si l'orbe ne s'utilise pas sur cet objet (mauvaise rareté, corrompu ou bloqué, plus de place, rien à retirer).
 */
export function applyOrb(data: PatchData, item: Item, orb: Orb, opts: { strength?: Strength; omen?: Omen } = {}): Result[] {
  const { strength = 'base', omen } = opts;
  const floors = FLOORS[orb];
  if (strength !== 'base' && !floors) throw new Error(`${orb} n'existe pas en version ${strength}`);
  if ((omen === 'sinistral' || omen === 'dextral') && !SIDE_OMENS.includes(orb)) throw new Error(`pas d'omen de côté pour ${orb}`);
  if (omen === 'greater' && !GREATER_OMENS.includes(orb)) throw new Error(`pas d'omen « greater » pour ${orb}`);
  if (omen === 'whittling' && orb !== 'chaos') throw new Error(`Omen of Whittling : Chaos seulement, pas ${orb}`);
  if (omen === 'light' && orb !== 'annulment') throw new Error(`Omen of Light : Annulation seulement, pas ${orb}`);
  if (frozen(item)) return [];

  const floor = floors?.[strength] ?? 0;
  const side: Side | undefined = omen === 'sinistral' ? 'prefix' : omen === 'dextral' ? 'suffix' : undefined;
  const start = (rarity: Item['rarity']): Result[] => [{ item: { ...item, rarity }, p: 1 }];
  const n = item.modIds.length;

  switch (orb) {
    case 'transmutation':
      return item.rarity === 'normal' ? add(data, start('magic'), floor, [undefined]) : [];
    case 'augmentation':
      return item.rarity === 'magic' ? add(data, start('magic'), floor, [undefined]) : [];
    case 'regal':
      return item.rarity === 'magic' ? add(data, start('rare'), floor, [undefined]) : [];
    case 'alchemy':
      // shortcut: objet normal seulement ; poe2db accepte aussi un magique, sans dire ce que deviennent ses mods (R4).
      return item.rarity === 'normal' ? add(data, start('rare'), 0, [undefined, undefined, undefined, undefined]) : [];
    case 'exalted':
      return item.rarity === 'rare' && n < 2 * maxPerSide(item) ? add(data, start('rare'), floor, omen === 'greater' ? [undefined, undefined] : [side]) : [];
    case 'chaos': {
      if (item.rarity !== 'rare' || n === 0) return [];
      if (omen !== 'whittling') return add(data, remove(data, start('rare'), side, 1), floor, [undefined]);
      // Whittling : retire le mod de plus bas niveau ; à égalité, chacun à chances égales (hypothèse, R9). Niveaux inconnus → inutilisable.
      // Un mod fissuré n'est jamais retiré : le plus bas des autres l'est (règle de Craft of Exile, R15).
      const free = item.modIds.filter((id) => !item.fractured?.includes(id));
      const lv = free.map((id) => item.levels?.[id]);
      if (!free.length || lv.some((l) => l === undefined)) return [];
      const low = Math.min(...(lv as number[]));
      const lowest = free.filter((_, k) => lv[k] === low);
      return add(data, lowest.map((id) => ({ item: without(item, id), p: 1 / lowest.length })), floor, [undefined]);
    }
    case 'annulment': {
      if (item.rarity === 'normal' || n === 0) return [];
      if (omen !== 'light') return remove(data, start(item.rarity), side, 1);
      // Light : un mod profané révélé au hasard (un seul possible depuis la 0.5 : « limited to 1 Desecrated modifier »)
      const desecrated = item.modIds.filter((id) => item.desecrated?.includes(id));
      return desecrated.map((id) => ({ item: without(item, id), p: 1 / desecrated.length }));
    }
  }
}

/** floor : niveau minimum des paliers que cette force peut donner (pour tierShares). */
export interface OrbUse { orb: Orb; strength: Strength; omen?: Omen; floor: number; results: Result[] }

/** Toutes les combinaisons orbe × force × omen qui existent. */
export function orbSteps(): { orb: Orb; strength: Strength; omen?: Omen }[] {
  const steps: { orb: Orb; strength: Strength; omen?: Omen }[] = [];
  for (const orb of ['transmutation', 'augmentation', 'regal', 'alchemy', 'exalted', 'chaos', 'annulment'] as Orb[]) {
    const strengths: Strength[] = FLOORS[orb] ? ['base', 'greater', 'perfect'] : ['base'];
    const omens: (Omen | undefined)[] = [undefined];
    if (SIDE_OMENS.includes(orb)) omens.push('sinistral', 'dextral');
    if (GREATER_OMENS.includes(orb)) omens.push('greater');
    if (orb === 'chaos') omens.push('whittling');
    if (orb === 'annulment') omens.push('light');
    for (const strength of strengths) for (const omen of omens) steps.push({ orb, strength, omen });
  }
  return steps;
}

/** Toutes les orbes utilisables sur cet objet, pour chaque force et chaque omen possibles (ce qu'affiche l'overlay). */
export function allOrbs(data: PatchData, item: Item): OrbUse[] {
  return orbSteps().flatMap(({ orb, strength, omen }) => {
    const results = applyOrb(data, item, orb, { strength, omen });
    return results.length ? [{ orb, strength, omen, floor: FLOORS[orb]?.[strength] ?? 0, results }] : [];
  });
}

// --- Essences : textes du jeu sur poe2db.tw/us/Essence (10/11/2026) ---
// Lesser / normale / Greater : « Upgrades a Magic item to a Rare item, adding a guaranteed modifier ».
// Perfect (et essences corrompues) : « Removes a random modifier and augments a Rare item with a new guaranteed modifier ».

const ESSENCE_PREFIX = { LESSER: 'Lesser Essence of ', NORMAL: 'Essence of ', GREATER: 'Greater Essence of ', PERFECT: 'Perfect Essence of ' };
type EssenceLevel = keyof typeof ESSENCE_PREFIX;
/** palier : palier fixe du mod garanti (1 = le meilleur), s'il correspond à un palier normal (essencePalier). */
export interface EssenceUse { name: string; mod: string; palier?: number; omen?: 'sinistral' | 'dextral'; results: Result[] }

/**
 * Essences qui ont un mod pour cette classe d'objet : nom anglais, niveau, mod garanti. Alliages (ligue Runes of Aldur) compris :
 * « Removes a random modifier and augments a Rare item with a new guaranteed modifier » (poe2db, 13 pages lues le 12/11/2026),
 * le texte des essences parfaites, donc le même calcul ; leurs mods sont ceux de POE2_HTC (niveau PERFECT), identiques à poe2db.
 */
// mods : tous ceux que l'essence peut donner sur cette classe. Essence of the Infinite sur une base Dex/Int : Dextérité OU
// Intelligence (« +# to Strength, Dexterity or Intelligence », poe2db) ; Craft of Exile leur donne le même poids (1500 / 1500 sur un
// bouclier For/Int, 12/11/2026) : parts égales. Jusqu'au 12/11/2026, seul le premier était pris (Dextérité à 100 %).
function classEssences(data: PatchData, classId: string): { name: string; level: EssenceLevel; mod: string; mods: string[]; alloy?: boolean }[] {
  const own = (ids: string[]) => ids.filter((id) => id.startsWith(`${classId}/`));
  return data.essences.flatMap((e) => {
    if (e.name.includes('Alloy')) {
      const mods = own(e.tiers.PERFECT);
      // POE2_HTC écrit « The Runebinders Alloy » : le nom du jeu (et de poe.ninja) a une apostrophe
      return mods.length ? [{ name: e.name.replace(/^The (\w+)s Alloy$/, "The $1's Alloy"), level: 'PERFECT' as const, mod: mods[0]!, mods, alloy: true }] : [];
    }
    const onlyPerfect = !e.tiers.LESSER.length; // essences corrompues (Hysteria, the Abyss…) : « Essence of X », pas « Perfect »
    return (Object.keys(ESSENCE_PREFIX) as EssenceLevel[]).flatMap((level) => {
      const mods = own(e.tiers[level]);
      return mods.length ? [{ name: (onlyPerfect ? 'Essence of ' : ESSENCE_PREFIX[level]) + e.name, level, mod: mods[0]!, mods }] : [];
    });
  });
}

/** Essences qu'on peut mettre dans une suite d'étapes pour cette classe (Perfect : aussi avec omen de Crystallisation). */
export function essenceSteps(data: PatchData, classId: string): { name: string; omen?: 'sinistral' | 'dextral' }[] {
  return classEssences(data, classId).flatMap(({ name, level, alloy }) =>
    level === 'PERFECT' && !alloy ? [{ name }, { name, omen: 'sinistral' as const }, { name, omen: 'dextral' as const }] : [{ name }]);
}

/** Toutes les essences utilisables sur cet objet (nom anglais de l'essence), avec Crystallisation sénestre/dextre pour les Perfect ; `only` : cette essence seulement. */
export function allEssences(data: PatchData, item: Item, only?: string): EssenceUse[] {
  if (frozen(item)) return [];
  const uses: EssenceUse[] = [];
  const countSide = (side: Side) => item.modIds.filter((id) => getMod(data, id).type === side).length;
  // « items can only have 1 crafted modifier at a time » (notes du patch 0.5.0) : ce que fait un alliage sur un objet qui a déjà un
  // mod d'artisanat n'est pas écrit, il n'est pas proposé (R21).
  const hasCrafted = !!item.crafted?.some((id) => item.modIds.includes(id));
  for (const { name, level, mod, mods, alloy } of classEssences(data, item.classId)) {
    if (only !== undefined && name !== only) continue;
    // 1.0.0 : « augments a Rare item with a new guaranteed Fractured Crafted modifier » (fichiers du jeu, RePoE) : fissuré et d'artisanat
    const breach = name === 'Essence of the Breach';
    const palier = essencePalier(data, item.classId, name, mod);
    const share = 1 / mods.length; // un des mods possibles, à parts égales
    const fixed = (it: Item, m: string) => (palier === undefined ? {} : { essencePaliers: { ...it.essencePaliers, [m]: palier } });
    if (level !== 'PERFECT') {
      if (item.rarity === 'magic') uses.push({ name, mod, palier, results: mods.map((m) => ({ item: { ...item, rarity: 'rare' as const, modIds: [...item.modIds, m], ...fixed(item, m) }, p: share })) });
      continue;
    }
    if (item.rarity !== 'rare' || item.modIds.length === 0 || ((alloy || breach) && hasCrafted)) continue;
    if (mods.some((m) => item.modIds.includes(m))) continue; // l'objet a déjà ce mod : deux fois le même est impossible (R6)
    // Crystallisation : « Perfect or Corrupted Essence » seulement, pas les alliages
    for (const omen of alloy ? [undefined] : [undefined, 'sinistral', 'dextral'] as const) {
      const from: Side | undefined = omen === 'sinistral' ? 'prefix' : omen === 'dextral' ? 'suffix' : undefined;
      const results: Result[] = [];
      let possible = true;
      for (const m of mods) {
        const side = getMod(data, m).type;
        const full = countSide(side) >= 3;
        if (full && from && from !== side) { possible = false; break; } // le côté du mod garanti resterait plein
        // Côté du mod garanti déjà plein : on suppose que le mod retiré est de ce côté (R6).
        const removed = remove(data, [{ item, p: 1 }], from ?? (full ? side : undefined), 1);
        if (!removed.length) { possible = false; break; }
        // le mod d'un alliage est un mod d'artisanat (« new crafted modifiers ») : noté, pour qu'un second alliage ne soit pas proposé
        const add = (it: Item): Item => ({
          ...it, modIds: [...it.modIds, m], ...fixed(it, m),
          ...(alloy || breach ? { crafted: [...(it.crafted ?? []), m] } : {}),
          ...(breach ? { fractured: [...(it.fractured ?? []), m] } : {}),
        });
        results.push(...removed.map((r) => ({ item: add(r.item), p: r.p * share })));
      }
      if (possible) uses.push({ name, mod, palier, omen, results: merge(results) });
    }
  }
  return uses;
}

// --- Flux : « Transforms a random Cold or Lightning Resistance modifier on an item to an equivalent Fire Resistance modifier » ---
// Fichiers du jeu 1.0.0 (RePoE 5fd57bd5) ; en 0.5 « Transforms all […] ». Notes 1.0.0 : « transform a single random modifier to their
// corresponding type, and can no longer create multiple modifiers of the same type ». Équivalences : poe2db (« Mod Equivalencies »), D7.

export type Flux = 'fire' | 'cold' | 'lightning' | 'chaos';
export const FLUXES: Flux[] = ['fire', 'cold', 'lightning', 'chaos'];
/** Familles de chaque élément : résistance, résistance maximale, hybride avec le chaos (undefined : pas d'équivalent écrit). */
const RES: Record<Flux, (string | undefined)[]> = {
  fire: ['FireResistance', 'MaximumFireResist', 'FireAndChaosDamageResistance'],
  cold: ['ColdResistance', 'MaximumColdResist', 'ColdAndChaosDamageResistance'],
  lightning: ['LightningResistance', 'MaximumLightningResistance', 'LightningAndChaosDamageResistance'],
  chaos: ['ChaosResistance', 'MaximumChaosResistance', undefined],
};

/**
 * Un Flux : un des mods de résistance d'un autre élément, à chances égales (« a random », comme les retraits, R3), devient le mod
 * équivalent de l'élément du Flux. [] si le Flux ne s'utilise pas, ou si un des mods tirables tombe dans un cas qu'aucune source
 * n'écrit (D7) : mod d'arrivée déjà sur l'objet, mod fissuré, profané, d'essence ou d'artisanat, pas d'équivalent dans la classe.
 */
export function applyFlux(data: PatchData, item: Item, flux: Flux): Result[] {
  if (frozen(item) || item.rarity === 'normal') return [];
  const has = new Set(item.modIds.flatMap((id) => familiesOf(getMod(data, id))));
  const picks: { id: string; to: string }[] = [];
  for (const id of item.modIds) {
    const mod = getMod(data, id);
    const k = Math.max(...FLUXES.filter((e) => e !== flux && e !== 'chaos').map((e) => RES[e].indexOf(mod.family)));
    if (k < 0) continue;
    const family = RES[flux][k];
    const to = [...data.mods.values()].filter((m) => m.id.startsWith(`${item.classId}/`) && m.source === 'normal' && m.family === family);
    const odd = mod.source !== 'normal' || [item.fractured, item.desecrated, item.crafted].some((l) => l?.includes(id));
    if (!family || to.length !== 1 || has.has(family) || odd) return [];
    picks.push({ id, to: to[0]!.id });
  }
  return picks.map(({ id, to }) => {
    const { [id]: _, ...levels } = item.levels ?? {}; // palier d'arrivée : non calculé (Void : autre échelle de valeurs)
    return { item: { ...item, modIds: item.modIds.map((m) => (m === id ? to : m)), levels }, p: 1 / picks.length };
  });
}

/** Flux utilisables sur cet objet. */
export const allFluxes = (data: PatchData, item: Item) =>
  FLUXES.flatMap((flux) => { const results = applyFlux(data, item, flux); return results.length ? [{ flux, results }] : []; });

// --- Suite d'étapes (simulateur) ---

export type Step =
  | { kind: 'orb'; orb: Orb; strength: Strength; omen?: Omen }
  | { kind: 'essence'; name: string; omen?: 'sinistral' | 'dextral' }
  | { kind: 'flux'; flux: Flux };

/** Étape dont le calcul a été recoupé (Craft of Exile, tirages au hasard) ; pas les Flux (D7), les alliages (R6), Infinite (D3) ni Breach. */
export const checkedStep = (s: Step) => s.kind === 'orb' || (s.kind === 'essence' && !/Alloy|the Infinite|the Breach/.test(s.name));

/** Va au bout d'un calcul découpé en morceaux (playSuite, pairSearch), d'une traite. */
export function drain<T>(work: Generator<void, T>): T {
  for (;;) { const r = work.next(); if (r.done) return r.value; }
}

/**
 * Au plus n objets, pris à intervalle régulier dans les probabilités cumulées (un objet probable est pris à coup sûr, plusieurs
 * fois s'il le faut). Une Orbe d'alchimie sur un anneau donne 27 690 objets : essayer la suite sur chacun prenait plus d'une minute.
 */
function thin(results: Result[], n: number): Result[] {
  if (results.length <= n) return results;
  const gap = results.reduce((s, r) => s + r.p, 0) / n;
  let at = gap / 2, sum = 0;
  return results.flatMap((r) => {
    sum += r.p;
    let k = 0;
    while (at < sum && k < n) { at += gap; k++; }
    return k ? [{ item: r.item, p: k * gap }] : [];
  });
}

/** skipped : pour chaque étape, part des objets où elle ne sert pas ; approx : chances approchées (trop d'objets possibles, thin). */
export interface Suite { results: Result[]; skipped: number[]; approx: boolean }

/**
 * Applique les étapes l'une après l'autre sur tous les objets possibles, `limit` au plus avant chaque étape.
 * Une étape impossible sur un des objets obtenus (plus de place, mauvaise rareté…) le laisse tel quel : le joueur la saute.
 * Rend la main après chaque objet : le processus principal peut faire autre chose entre deux.
 */
export function* playSuite(data: PatchData, item: Item, steps: Step[], limit = Infinity): Generator<void, Suite> {
  let results: Result[] = [{ item, p: 1 }], approx = false;
  const skipped: number[] = [];
  for (const step of steps) {
    approx ||= results.length > limit;
    const out = new Map<string, Result>(); // regroupés au fur et à mesure : jusqu'à un million de résultats, sinon tous gardés puis triés d'un bloc
    let skip = 0;
    for (const { item: it, p } of thin(results, limit)) {
      const next = step.kind === 'orb' ? applyOrb(data, it, step.orb, step)
        : step.kind === 'flux' ? applyFlux(data, it, step.flux)
        : allEssences(data, it, step.name).find((u) => u.omen === step.omen)?.results ?? [];
      if (!next.length) { skip += p; gather(out, it, p); }
      for (const r of next) gather(out, r.item, p * r.p);
      yield;
    }
    skipped.push(skip);
    results = sorted(out);
  }
  return { results, skipped, approx };
}

/** Résultat exact d'une suite (playSuite sans limite). */
export const applySteps = (data: PatchData, item: Item, steps: Step[]): Result[] => drain(playSuite(data, item, steps)).results;

const PAIR_SAMPLE = 300; // objets gardés après une 1re étape qui en donne plus de PAIR_LIMIT (alchimie)
const PAIR_LIMIT = 1000;

/**
 * Enchaînements de deux étapes (orbe, omen ou essence, puis une autre) classés par chance d'avoir les mods voulus (clé : `key`),
 * calculée comme applySteps : une 2e étape impossible sur un des objets obtenus le laisse tel quel.
 * max : le mod voulu doit être à ce palier ou meilleur (absent ou 0 : tous).
 * approx : après une Orbe d'alchimie, trop d'objets possibles : la chance de la 1re étape est exacte, ce que la 2e y change est
 * mesuré sur PAIR_SAMPLE objets. Rend la main après chaque objet intermédiaire, comme playSuite.
 */
export function* pairSearch(
  data: PatchData, item: Item, wanted: string[], opts: { all?: boolean; key?: (id: string) => string; top?: number; max?: number } = {},
): Generator<void, { steps: Step[]; p: number; approx: boolean }[]> {
  const { max } = opts;
  const good = (id: string, it: Item) => (max ? palierChance(data.mods.get(id)!.source === 'normal' ? data.mods.get(id)!.tiers : undefined, it, id, max) : 1);
  const chance = (rs: Result[]) => chanceOf(rs, wanted, opts.all, good, opts.key);
  const sKey = (s: Step) => JSON.stringify([s.kind, s.kind === 'orb' ? [s.orb, s.strength] : s.kind === 'flux' ? s.flux : s.name, s.kind === 'flux' ? null : s.omen ?? null]);
  const uses = (it: Item) => [
    ...allOrbs(data, it).map((u) => ({ step: { kind: 'orb', orb: u.orb, strength: u.strength, omen: u.omen } as Step, results: u.results })),
    ...allEssences(data, it).map((e) => ({ step: { kind: 'essence', name: e.name, omen: e.omen } as Step, results: e.results })),
  ];
  const second: { step: Step; key: string }[] = [
    ...orbSteps().map((s) => ({ kind: 'orb' as const, ...s })),
    ...essenceSteps(data, item.classId).map((e) => ({ kind: 'essence' as const, ...e })),
  ].map((step) => ({ step, key: sKey(step) }));
  const cache = new Map<string, Map<string, number>>(); // objet intermédiaire → ce que chaque 2e étape change à la chance
  const pairs: { steps: Step[]; p: number; approx: boolean }[] = [];
  for (const first of uses(item)) {
    const approx = first.results.length > PAIR_LIMIT;
    const gain = new Map<string, number>();
    for (const r of approx ? thin(first.results, PAIR_SAMPLE) : first.results) {
      const k = stateKey(r.item, !!max);
      let by = cache.get(k);
      if (!by) {
        const self = chance([{ item: r.item, p: 1 }]);
        cache.set(k, (by = new Map(uses(r.item).map((u) => [sKey(u.step), chance(u.results) - self]))));
        yield;
      }
      for (const [s, g] of by) gain.set(s, (gain.get(s) ?? 0) + r.p * g);
    }
    const self = chance(first.results);
    for (const { step, key } of second) pairs.push({ steps: [first.step, step], p: Math.min(1, Math.max(0, self + (gain.get(key) ?? 0))), approx: approx && gain.has(key) });
  }
  return pairs.sort((a, b) => b.p - a.p).slice(0, opts.top ?? 30);
}
export const bestPairs = (...args: Parameters<typeof pairSearch>) => drain(pairSearch(...args));

// --- Désécration : textes du jeu sur poe2db.tw/us/Desecrated_Modifiers (10/11/2026) ---
// Un os ajoute un mod profané non révélé, puis le Puits des âmes le révèle. Poids et nombre de choix non publiés :
// on ne liste que les mods profanés possibles, sans chances (R7).

export interface Desecration { bone: string; mods: string[]; removal: Result[] }

/**
 * Omens de désécration (textes poe2db, 12/11/2026). Necromancy : « your next Desecration attempt will add only prefix / suffix modifiers ».
 * Liege, Sovereign, Blackblooded : « your next Weapon or Jewellery Desecration attempt will guarantee a random Amanamu / Ulaman / Kurgal
 * modifier » (tags amanamu_mod, ulaman_mod, kurgal_mod de nos données). Les chances restent inconnues (R7) : seule la liste change.
 */
export type DesecrationOmen = 'sinistral' | 'dextral' | 'liege' | 'sovereign' | 'blackblooded';
export const DESECRATION_OMENS: Record<DesecrationOmen, string> = {
  sinistral: 'Omen of Sinistral Necromancy', dextral: 'Omen of Dextral Necromancy',
  liege: 'Omen of the Liege', sovereign: 'Omen of the Sovereign', blackblooded: 'Omen of the Blackblooded',
};
const LORD_TAG: Partial<Record<DesecrationOmen, string>> = { liege: 'amanamu_mod', sovereign: 'ulaman_mod', blackblooded: 'kurgal_mod' };

/** Mods profanés possibles avec cet omen parmi `mods` ; null s'il ne sert pas sur cette classe (seigneurs : armes et bijoux, pas armures). */
export function desecrationOmen(data: PatchData, classId: string, mods: string[], omen: DesecrationOmen): string[] | null {
  const tag = LORD_TAG[omen];
  if (tag) return bonePart(classId) === 'Rib' ? null : mods.filter((id) => getMod(data, id).tags?.includes(tag));
  return mods.filter((id) => getMod(data, id).type === (omen === 'sinistral' ? 'prefix' : 'suffix'));
}

const bonePart = (classId: string) =>
  /^(Rings|Amulets|Belts)/.test(classId) ? 'Collarbone' : /^(Body_Armours|Helmets|Gloves|Boots|Shields|Tower_Shields|Targes|Crest_Shields|Bucklers|Foci)/.test(classId) ? 'Rib' : 'Jawbone';

/** Os utilisables (nom anglais), mods profanés possibles, et chance de perdre chaque mod si l'objet est plein. */
export function allDesecrations(data: PatchData, item: Item): Desecration[] {
  const pool = data.classes.find((c) => c.id === item.classId)?.pools.desecrated;
  // une rune sertie ajoute aussi ses mods (les bottes du joueur ont reçu « de la Chronomancie » par désécration)
  const ids = [...(pool ? [...pool.prefixes, ...pool.suffixes] : []), ...(item.extra ?? [])];
  // « Items with Desecrated Modifiers cannot be Desecrated again » (poe2db, 11/11/2026).
  if (!ids.length || item.rarity !== 'rare' || frozen(item) || item.desecrated?.some((id) => item.modIds.includes(id))) return [];
  const taken = new Set(item.modIds.flatMap((id) => familiesOf(getMod(data, id))));
  // « If modifiers are full then a random modifier is also removed » : retrait à chances égales (R3).
  const removal = item.modIds.length >= 6 ? remove(data, [{ item, p: 1 }], undefined, 1) : [];
  return (['Gnawed', 'Preserved', 'Ancient'] as const)
    .filter((bone) => bone !== 'Gnawed' || item.ilvl <= 64) // Gnawed : « Maximum Item Level 64 »
    .map((bone) => ({
      bone: `${bone} ${bonePart(item.classId)}`,
      mods: ids.filter((id) => {
        const mod = getMod(data, id);
        const floor = bone === 'Ancient' ? 40 : 0; // Ancient : « Minimum Modifier Level 40 »
        return !familiesOf(mod).some((f) => taken.has(f)) && mod.tiers.some((t) => t.ilvl >= floor && t.ilvl <= item.ilvl);
      }),
      removal,
    }));
}

// --- Orbe de fracture : « Fracture a random modifier on a rare item with at least 4 modifiers, locking it in place » (poe2db, 10/11/2026) ---
// Notes du patch 1.0.0 : « at least 4 Fracturable Modifiers (previously 4 Modifiers) », « Desecrated Modifiers […] cannot be Fractured ».

/** Chance que chaque mod soit fracturé (chances égales, comme les retraits : R3) ; vide si l'orbe ne s'utilise pas sur cet objet. */
export function fractureChances(item: Item): { mod: string; p: number }[] {
  const fracturable = item.modIds.filter((id) => !item.desecrated?.includes(id));
  // Déjà fissuré : pas de seconde fracture supposée (R15).
  if (item.rarity !== 'rare' || frozen(item) || fracturable.length < 4 || item.fractured?.length) return [];
  return fracturable.map((mod) => ({ mod, p: 1 / fracturable.length }));
}

/** Chance d'avoir chaque mod sur l'objet obtenu. */
export function modChances(results: Result[]): Map<string, number> {
  const chances = new Map<string, number>();
  for (const r of results) for (const id of r.item.modIds) chances.set(id, (chances.get(id) ?? 0) + r.p);
  return chances;
}

/**
 * Chance que l'objet obtenu porte au moins un (ou tous, si `all`) des mods voulus.
 * `key` : ce qui repère un mod voulu (son id, ou son texte pour que la Vie d'une essence compte comme celle d'une orbe).
 * `good` : chance que ce mod soit à un palier voulu (1 : tout palier compte) ; les paliers de mods différents sont tirés à part.
 */
export function chanceOf(results: Result[], wanted: string[], all = false, good: (id: string, item: Item) => number = () => 1, key: (id: string) => string = (id) => id): number {
  return results.reduce((s, r) => {
    const q = wanted.map((w) => Math.max(0, ...r.item.modIds.filter((id) => key(id) === w).map((id) => good(id, r.item))));
    return s + r.p * (all ? q.reduce((a, b) => a * b, 1) : 1 - q.reduce((a, b) => a * (1 - b), 1));
  }, 0);
}

/**
 * Chance qu'un mod de l'objet obtenu soit au palier `max` ou meilleur (1 = le meilleur). level : son niveau lu en jeu s'il n'a pas quitté
 * l'objet, sinon il vient d'être tiré (paliers : tierShares). Sans paliers, un mod d'essence a son palier fixe `essence`, s'il est connu.
 */
export function tierChance(tiers: Tier[] | undefined, o: { level?: number; ilvl: number; floor: number; max: number; essence?: number }): number {
  if (o.level !== undefined) return tiers && tiers.length - tiers.findIndex((t) => t.ilvl === o.level) <= o.max ? 1 : 0;
  if (!tiers) return (o.essence ?? Infinity) <= o.max ? 1 : 0;
  return tierShares(tiers, o.ilvl, o.floor).reduce((s, t) => (t.palier <= o.max ? s + t.share : s), 0);
}

/** tierChance pour un mod d'un objet calculé : il sait lui-même comment chaque mod est arrivé (levels, floors, essencePaliers). tiers : ceux d'un mod tiré au hasard, sinon undefined. */
export const palierChance = (tiers: Tier[] | undefined, item: Pick<Item, 'ilvl' | 'levels' | 'floors' | 'essencePaliers'>, id: string, max: number): number =>
  tierChance(tiers, { level: item.levels?.[id], ilvl: item.ilvl, floor: item.floors?.[id] ?? 0, max, essence: item.essencePaliers?.[id] });

/**
 * Palier (1 = le meilleur) du mod qu'ajoute une essence : son palier normal aux mêmes valeurs, dans la même classe.
 * undefined si aucun ne correspond (essences parfaites, mods propres aux essences).
 */
export function essencePalier(data: PatchData, classId: string, essence: string, modId: string): number | undefined {
  const mod = getMod(data, modId);
  const ranges = JSON.stringify(mod.tiers.find((t) => t.name === essence)?.ranges);
  const cls = data.classes.find((c) => c.id === classId)!;
  for (const id of [...cls.pools.normal.prefixes, ...cls.pools.normal.suffixes]) {
    const twin = getMod(data, id);
    if (twin.text !== mod.text) continue;
    const k = twin.tiers.findIndex((t) => JSON.stringify(t.ranges) === ranges);
    if (k >= 0) return twin.tiers.length - k;
  }
  return undefined;
}
