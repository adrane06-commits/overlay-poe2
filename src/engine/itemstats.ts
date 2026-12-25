// Chiffres d'un objet que l'on peut additionner et comparer d'un objet à l'autre, lus sur ses lignes anglaises.
// Seulement les lignes sans condition, reconnues en entier : « +10% to Fire Resistance while on Low Life » ne compte pas.
// Défenses d'une pièce d'armure : (base + ajouts) × (1 + somme des %) × (1 + qualité). Source : Path of Building 2, src/Classes/Item.lua
// (« armourData »), vérifié sur les valeurs écrites dans deux vrais builds (itemstats.test.ts).
// Arme : dégâts de base + ajouts ; les % de dégâts physiques et la qualité ne touchent que le physique ; chaque borne est arrondie, puis
// (min + max) / 2 × attaques par seconde. Même source (« weaponData »), comparé aux valeurs affichées par le jeu (docs/INCERTITUDES.md, G5).
// Bouclier : (blocage de la base + ajouts) × (1 + somme des %), coupé à l'entier. Même source (« armourData.BlockChance »).

export type Range = [number, number];
export type Stats = Record<string, Range>;
/** « +2 to Level of all Melee Skills » : la clé est le texte du jeu. */
const LEVELS: [string, string][] = [
  ['all Skills', 'de toutes les Aptitudes'], ['all Melee Skills', 'des Aptitudes de Mêlée'], ['all Projectile Skills', 'des Aptitudes de Projectile'], ['all Minion Skills', 'des Aptitudes de Créature'], ['all Trap Skills', 'des Aptitudes de Piège'],
  ['all Spell Skills', 'des Sorts'], ['all Physical Spell Skills', 'des Sorts physiques'], ['all Fire Spell Skills', 'des Sorts de feu'], ['all Cold Spell Skills', 'des Sorts de froid'], ['all Lightning Spell Skills', 'des Sorts de foudre'], ['all Chaos Spell Skills', 'des Sorts de chaos'],
];
/** Dans l'ordre d'affichage. unit : ce qui suit le nombre. */
export const STATS: Record<string, { fr: string; unit: string }> = {
  dps: { fr: 'Dégâts par seconde', unit: '' }, pdps: { fr: 'dont physiques', unit: '' }, edps: { fr: 'dont élémentaires', unit: '' }, cdps: { fr: 'dont chaos', unit: '' },
  aps: { fr: 'Attaques par seconde', unit: '' }, crit: { fr: 'Critique de l’arme', unit: ' %' },
  life: { fr: 'Vie', unit: '' }, lifePct: { fr: 'Vie maximale', unit: ' %' }, mana: { fr: 'Mana', unit: '' }, spirit: { fr: 'Esprit', unit: '' },
  armour: { fr: 'Armure', unit: '' }, evasion: { fr: 'Évasion', unit: '' }, es: { fr: 'Bouclier d’énergie', unit: '' }, ward: { fr: 'Sauvegarde runique', unit: '' },
  block: { fr: 'Chances de bloquer', unit: ' %' }, blockPct: { fr: 'Blocage total', unit: ' %' },
  armourPct: { fr: 'Armure totale', unit: ' %' }, evasionPct: { fr: 'Évasion totale', unit: ' %' }, esPct: { fr: 'Bouclier d’énergie total', unit: ' %' },
  fire: { fr: 'Résistance au feu', unit: ' %' }, cold: { fr: 'Résistance au froid', unit: ' %' }, lightning: { fr: 'Résistance à la foudre', unit: ' %' }, chaos: { fr: 'Résistance au chaos', unit: ' %' },
  strength: { fr: 'Force', unit: '' }, dexterity: { fr: 'Dextérité', unit: '' }, intelligence: { fr: 'Intelligence', unit: '' },
  regen: { fr: 'Vie régénérée par seconde', unit: '' }, manaRegen: { fr: 'Régénération du Mana', unit: ' %' }, stun: { fr: 'Seuil d’Étourdissement', unit: '' }, accuracy: { fr: 'Précision', unit: '' },
  critInc: { fr: 'Augmentation du critique', unit: ' %' }, critMulti: { fr: 'Bonus de dégâts critiques', unit: ' %' }, elemental: { fr: 'Dégâts élémentaires des attaques', unit: ' %' },
  ...Object.fromEntries(LEVELS.map(([en, fr]) => [en, { fr: `Niveau ${fr}`, unit: '' }])),
  slow: { fr: 'Vitesse, poids de la pièce', unit: ' %' }, move: { fr: 'Vitesse de déplacement', unit: ' %' }, attack: { fr: 'Vitesse d’attaque', unit: ' %' }, cast: { fr: 'Vitesse d’incantation', unit: ' %' }, rarity: { fr: 'Rareté des objets', unit: ' %' },
};
/** Armure, Évasion, Bouclier d'énergie, Sauvegarde runique, dans cet ordre. */
export type Defence = [number, number, number, number];
/** Bouclier : chances de bloquer, en %. Bouclier ou armure de torse : malus de vitesse, négatif, en %. */
export interface Piece { block?: number; slow?: number }
export const DEFENCES = ['armour', 'evasion', 'es', 'ward'] as const;
/** Pièces d'armure : leurs lignes de défense ne valent que pour elles-mêmes. */
export const isArmour = (cls = '') => /^(Body Armour|Helmet|Gloves|Boots|TowerShield|Targe|CrestShield|Buckler|Focus)$/.test(cls);
/** Ce qu'une arme frappe sans rien d'autre : dégâts [min, max] par sorte, durée d'une attaque en ms, critique en %. */
export interface WeaponBase { ms: number; crit: number; dmg: Partial<Record<'Physical' | 'Fire' | 'Cold' | 'Lightning' | 'Chaos', Range>> }
export const isAttackWeapon = (cls = '') => /Bow|Crossbow|Mace|Warstaff|Dagger|Sword|Axe|Flail|Claw|Spear|Talisman/.test(cls);
const N = String.raw`([+-]?)(?:\((-?[\d.]+)-(-?[\d.]+)\)|([\d.]+))`;
const V = String.raw`(\(([\d.]+)-([\d.]+)\)|([\d.]+))`;
const ADDS = new RegExp(`^Adds ${V} to ${V} (Physical|Fire|Cold|Lightning|Chaos) [Dd]amage$`);
const r2 = (n: number) => Math.round(Math.round(n * 1e6) / 1e4) / 100;
const ATTR = 'Strength|Dexterity|Intelligence', ELEM = 'Fire|Cold|Lightning|Chaos';
const RULES: [RegExp, (m: string[]) => string[]][] = [
  [/^to maximum Life$/, () => ['life']], [/^to maximum Mana$/, () => ['mana']], [/^to Spirit$/, () => ['spirit']],
  [/^to Armour$/, () => ['armour']], [/^to Evasion Rating$/, () => ['evasion']], [/^to Armour and Evasion Rating$/, () => ['armour', 'evasion']], [/^to maximum Energy Shield$/, () => ['es']], [/^to maximum Runic Ward$/, () => ['ward']],
  [/^Life Regeneration per second$/, () => ['regen']], [/^to Stun Threshold$/, () => ['stun']], [/^to Accuracy Rating$/, () => ['accuracy']], [/^% to Block chance$/, () => ['block']],
  [new RegExp(`^to Level of (${LEVELS.map(([en]) => en).join('|')})$`), (m) => m],
  [/^to all Attributes$/, () => ['strength', 'dexterity', 'intelligence']],
  [new RegExp(`^to (${ATTR})(?: and (${ATTR}))?$`), (m) => m.map((x) => x.toLowerCase())],
  [/^% to all Elemental Resistances$/, () => ['fire', 'cold', 'lightning']],
  [new RegExp(`^% to (${ELEM})(?: and (${ELEM}))? Resistances?$`), (m) => m.map((x) => x.toLowerCase())],
];
const PCT: Record<string, string> = { 'maximum Life': 'lifePct', 'Movement Speed': 'move', 'Attack Speed': 'attack', 'Cast Speed': 'cast', 'Rarity of Items found': 'rarity',
  'Mana Regeneration Rate': 'manaRegen', 'Elemental Damage with Attacks': 'elemental', 'Critical Hit Chance': 'critInc', 'Critical Damage Bonus': 'critMulti' };

/** « % increased … » → défenses touchées ; « maximum Energy Shield » est toujours global, « Energy Shield » seul est propre à la pièce. */
const DEF_PCT: Record<string, (typeof DEFENCES)[number][]> = {
  Armour: ['armour'], Evasion: ['evasion'], 'Evasion Rating': ['evasion'], 'Energy Shield': ['es'], 'Runic Ward': ['ward'], 'Armour and Evasion': ['armour', 'evasion'], 'Armour and Evasion Rating': ['armour', 'evasion'],
  'Armour and Energy Shield': ['armour', 'es'], 'Evasion and Energy Shield': ['evasion', 'es'], 'Evasion Rating and Energy Shield': ['evasion', 'es'], 'Armour, Evasion and Energy Shield': ['armour', 'evasion', 'es', 'ward'],
};

/** weapon : la vitesse d'attaque d'une arme ne concerne que cette arme, elle ne compte pas ici.
 * arm : l'arme sans ses mods ; donne edps, cdps, aps, crit, et le physique sans qualité (pMin, pMax : withQuality en fait pdps et dps).
 * piece : blocage et malus de vitesse (négatif, en %) que la base porte sans mod.
 * base : défenses de la base d'une pièce d'armure ; le résultat est alors celui de la pièce, sans sa qualité (withQuality). */
export function itemStats(lines: string[], { weapon = false, base, arm, piece }: { weapon?: boolean; base?: Defence; arm?: WeaponBase; piece?: Piece } = {}): Stats {
  const out: Stats = {};
  const add = (key: string, [lo, hi]: Range) => { const o = out[key] ?? [0, 0]; out[key] = [o[0] + lo, o[1] + hi]; };
  const inc: Range[] = DEFENCES.map(() => [0, 0]);
  const hit: Record<string, [Range, Range]> = {};
  for (const [k, v] of Object.entries(arm?.dmg ?? {})) hit[k] = [[v[0], v[0]], [v[1], v[1]]];
  let speed: Range = [0, 0], crit: Range = [0, 0], critInc: Range = [0, 0], phys: Range = [0, 0], fixedCrit = 0;
  const plus = (a: Range, b: Range): Range => [a[0] + b[0], a[1] + b[1]];
  if (base) DEFENCES.forEach((k, i) => { if (base[i]) add(k, [base[i]!, base[i]!]); });
  if (piece?.block) add('block', [piece.block, piece.block]);
  if (piece?.slow) add('slow', [piece.slow, piece.slow]);
  const blockInc: Range = [0, 0];
  let skip = 0;
  for (const line of lines) {
    if (skip-- > 0) continue;
    if (/^Alternating every/.test(line)) { skip = 2 - (line.split('\n').length - 1); continue; } // deux bonus en alternance, pas permanents
    if (arm) {
      const add2 = line.trim().match(ADDS);
      if (add2) {
        const r = (k: number): Range => [Number(add2[k + 1] ?? add2[k + 3]), Number(add2[k + 2] ?? add2[k + 3])], h = hit[add2[9]!] ?? [[0, 0], [0, 0]];
        hit[add2[9]!] = [plus(h[0], r(1)), plus(h[1], r(5))];
        continue;
      }
      if (line.trim() === 'No Physical Damage') { delete hit.Physical; continue; }
      fixedCrit ||= Number(line.match(/^This Weapon's Critical Hit Chance is (\d+)%$/)?.[1] ?? 0);
    }
    const m = line.trim().match(new RegExp(`^${N}(.*)$`));
    if (!m) continue;
    const sign = m[1] === '-' ? -1 : 1, a = Number(m[2] ?? m[4]) * sign, b = Number(m[3] ?? m[4]) * sign, value: Range = [Math.min(a, b), Math.max(a, b)], rest = m[5]!.trim();
    const pct = rest.match(/^% (increased|reduced) (.+)$/);
    if (pct) {
      const key = PCT[pct[2]!], v: Range = pct[1] === 'reduced' ? [-value[1], -value[0]] : value, def = DEF_PCT[pct[2]!];
      if (arm && pct[2] === 'Attack Speed') speed = plus(speed, v);
      else if (arm && pct[2] === 'Physical Damage') phys = plus(phys, v);
      else if (arm && pct[2] === 'Critical Hit Chance') critInc = plus(critInc, v);
      if (pct[2] === 'Block chance') { if (piece?.block) { blockInc[0] += v[0]; blockInc[1] += v[1]; } else add('blockPct', v); }
      else if (key && !(weapon && /^(attack|critInc|critMulti|elemental)$/.test(key))) add(key, v);
      else if (def && base) for (const k of def) { const r = inc[DEFENCES.indexOf(k)]!; r[0] += v[0]; r[1] += v[1]; }
      else if (def || pct[2] === 'maximum Energy Shield') for (const k of def ?? ['es']) if (k !== 'ward') add(`${k}Pct`, v);
      continue;
    }
    if (arm && rest === '% to Critical Hit Chance') { crit = plus(crit, value); continue; }
    for (const [re, keys] of RULES) { const hit = rest.match(re); if (hit) { for (const k of keys(hit.slice(1).filter(Boolean))) add(k, value); break; } }
  }
  if (base) DEFENCES.forEach((k, i) => { const v = out[k]; if (v) out[k] = [v[0] * (1 + inc[i]![0] / 100), v[1] * (1 + inc[i]![1] / 100)]; });
  if (piece?.block) out.block = out.block!.map((v, i) => Math.floor(v * (1 + blockInc[i]! / 100) + 1e-6)) as Range;
  if (arm) {
    const aps = out.aps = [0, 1].map((i) => r2(1000 / Math.floor(arm.ms / (1 + speed[i]! / 100) + 1e-6))) as Range; // le jeu coupe la durée à la milliseconde
    out.crit = fixedCrit ? [fixedCrit, fixedCrit] : [0, 1].map((i) => r2((arm.crit + crit[i]!) * (1 + critInc[i]! / 100))) as Range;
    const dps = (kinds: string[]) => [0, 1].map((i) => kinds.reduce((n, k) => n + (hit[k] ? (Math.round(hit[k]![0][i]!) + Math.round(hit[k]![1][i]!)) / 2 : 0), 0) * aps[i]!) as Range;
    const edps = dps(['Fire', 'Cold', 'Lightning']), cdps = dps(['Chaos']);
    if (edps[1]) out.edps = edps;
    if (cdps[1]) out.cdps = cdps;
    if (hit.Physical) [out.pMin, out.pMax] = hit.Physical.map((v) => v.map((x, i) => x * (1 + phys[i]! / 100)) as Range) as [Range, Range];
  }
  return out;
}
/** Pour chaque ligne : n'entre-t-elle dans aucun chiffre ? (La retirer ne change rien : effet spécial, bonus sous condition, dégâts des sorts…) */
export function uncounted(lines: string[], opt: Parameters<typeof itemStats>[1]): boolean[] {
  const all = JSON.stringify(itemStats(lines, opt));
  return lines.map((_, i) => JSON.stringify(itemStats(lines.filter((_l, k) => k !== i), opt)) === all);
}
/** Les défenses d'une pièce d'armure, ou les dégâts d'une arme, à cette qualité, arrondis comme le jeu. */
export function withQuality(stats: Stats, quality: number): Stats {
  const { pMin, pMax, ...out } = stats, at = (r: Range) => r.map((v) => Math.round(Math.round(v * (100 + quality) * 100) / 10000)) as Range;
  for (const k of DEFENCES) if (out[k]) out[k] = at(out[k]!);
  if (out.aps) {
    if (pMin && pMax) { const lo = at(pMin), hi = at(pMax); out.pdps = [0, 1].map((i) => (lo[i]! + hi[i]!) / 2 * out.aps![i]!) as Range; }
    out.dps = [0, 1].map((i) => (out.pdps?.[i] ?? 0) + (out.edps?.[i] ?? 0) + (out.cdps?.[i] ?? 0)) as Range;
  }
  return out;
}

/** Ce que l'on gagne (ou perd, en négatif) en passant de l'un à l'autre, du pire au meilleur tirage. */
export function compareStats(from: Stats, to: Stats): { key: string; from: Range; to: Range; diff: Range }[] {
  return Object.keys(STATS).filter((k) => from[k] || to[k]).map((key) => {
    const a = from[key] ?? [0, 0], b = to[key] ?? [0, 0];
    return { key, from: a, to: b, diff: [b[0] - a[1], b[1] - a[0]] as Range };
  }).filter((x) => x.diff[0] || x.diff[1]);
}
const nb = (n: number, digits = 1) => `${n < 0 ? '−' : '+'}${String(Number(Math.abs(n).toFixed(digits))).replace('.', ',')}`;
export const showDiff = (key: string, [lo, hi]: Range) => {
  const d = key === 'aps' || key === 'crit' ? 2 : /dps$/.test(key) ? 0 : 1, a = nb(lo, d), b = nb(hi, d);
  return `${a === b ? a : `${a} à ${b}`}${STATS[key]!.unit} ${STATS[key]!.fr}`;
};
