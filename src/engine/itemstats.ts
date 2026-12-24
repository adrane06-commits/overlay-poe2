// Chiffres d'un objet que l'on peut additionner et comparer d'un objet à l'autre, lus sur ses lignes anglaises.
// Seulement les lignes sans condition, reconnues en entier : « +10% to Fire Resistance while on Low Life » ne compte pas.
// Défenses d'une pièce d'armure : (base + ajouts) × (1 + somme des %) × (1 + qualité). Source : Path of Building 2, src/Classes/Item.lua
// (« armourData »), vérifié sur les valeurs écrites dans deux vrais builds (itemstats.test.ts). Volontairement absents : les dégâts d'arme.

export type Range = [number, number];
export type Stats = Record<string, Range>;
/** Dans l'ordre d'affichage. unit : ce qui suit le nombre. */
export const STATS: Record<string, { fr: string; unit: string }> = {
  life: { fr: 'Vie', unit: '' }, lifePct: { fr: 'Vie maximale', unit: ' %' }, mana: { fr: 'Mana', unit: '' }, spirit: { fr: 'Esprit', unit: '' },
  armour: { fr: 'Armure', unit: '' }, evasion: { fr: 'Évasion', unit: '' }, es: { fr: 'Bouclier d’énergie', unit: '' }, ward: { fr: 'Sauvegarde runique', unit: '' },
  armourPct: { fr: 'Armure totale', unit: ' %' }, evasionPct: { fr: 'Évasion totale', unit: ' %' }, esPct: { fr: 'Bouclier d’énergie total', unit: ' %' },
  fire: { fr: 'Résistance au feu', unit: ' %' }, cold: { fr: 'Résistance au froid', unit: ' %' }, lightning: { fr: 'Résistance à la foudre', unit: ' %' }, chaos: { fr: 'Résistance au chaos', unit: ' %' },
  strength: { fr: 'Force', unit: '' }, dexterity: { fr: 'Dextérité', unit: '' }, intelligence: { fr: 'Intelligence', unit: '' },
  move: { fr: 'Vitesse de déplacement', unit: ' %' }, attack: { fr: 'Vitesse d’attaque', unit: ' %' }, cast: { fr: 'Vitesse d’incantation', unit: ' %' }, rarity: { fr: 'Rareté des objets', unit: ' %' },
};
/** Armure, Évasion, Bouclier d'énergie, Sauvegarde runique, dans cet ordre. */
export type Defence = [number, number, number, number];
export const DEFENCES = ['armour', 'evasion', 'es', 'ward'] as const;
/** Pièces d'armure : leurs lignes de défense ne valent que pour elles-mêmes. */
export const isArmour = (cls = '') => /^(Body Armour|Helmet|Gloves|Boots|TowerShield|Targe|CrestShield|Buckler|Focus)$/.test(cls);
const N = String.raw`([+-]?)(?:\((-?[\d.]+)-(-?[\d.]+)\)|([\d.]+))`;
const ATTR = 'Strength|Dexterity|Intelligence', ELEM = 'Fire|Cold|Lightning|Chaos';
const RULES: [RegExp, (m: string[]) => string[]][] = [
  [/^to maximum Life$/, () => ['life']], [/^to maximum Mana$/, () => ['mana']], [/^to Spirit$/, () => ['spirit']],
  [/^to Armour$/, () => ['armour']], [/^to Evasion Rating$/, () => ['evasion']], [/^to Armour and Evasion Rating$/, () => ['armour', 'evasion']], [/^to maximum Energy Shield$/, () => ['es']], [/^to maximum Runic Ward$/, () => ['ward']],
  [/^to all Attributes$/, () => ['strength', 'dexterity', 'intelligence']],
  [new RegExp(`^to (${ATTR})(?: and (${ATTR}))?$`), (m) => m.map((x) => x.toLowerCase())],
  [/^% to all Elemental Resistances$/, () => ['fire', 'cold', 'lightning']],
  [new RegExp(`^% to (${ELEM})(?: and (${ELEM}))? Resistances?$`), (m) => m.map((x) => x.toLowerCase())],
];
const PCT: Record<string, string> = { 'maximum Life': 'lifePct', 'Movement Speed': 'move', 'Attack Speed': 'attack', 'Cast Speed': 'cast', 'Rarity of Items found': 'rarity' };

/** « % increased … » → défenses touchées ; « maximum Energy Shield » est toujours global, « Energy Shield » seul est propre à la pièce. */
const DEF_PCT: Record<string, (typeof DEFENCES)[number][]> = {
  Armour: ['armour'], Evasion: ['evasion'], 'Evasion Rating': ['evasion'], 'Energy Shield': ['es'], 'Runic Ward': ['ward'], 'Armour and Evasion': ['armour', 'evasion'], 'Armour and Evasion Rating': ['armour', 'evasion'],
  'Armour and Energy Shield': ['armour', 'es'], 'Evasion and Energy Shield': ['evasion', 'es'], 'Evasion Rating and Energy Shield': ['evasion', 'es'], 'Armour, Evasion and Energy Shield': ['armour', 'evasion', 'es', 'ward'],
};

/** weapon : la vitesse d'attaque d'une arme ne concerne que cette arme, elle ne compte pas ici.
 * base : défenses de la base d'une pièce d'armure ; le résultat est alors celui de la pièce, sans sa qualité (withQuality). */
export function itemStats(lines: string[], { weapon = false, base }: { weapon?: boolean; base?: Defence } = {}): Stats {
  const out: Stats = {};
  const add = (key: string, [lo, hi]: Range) => { const o = out[key] ?? [0, 0]; out[key] = [o[0] + lo, o[1] + hi]; };
  const inc: Range[] = DEFENCES.map(() => [0, 0]);
  if (base) DEFENCES.forEach((k, i) => { if (base[i]) add(k, [base[i]!, base[i]!]); });
  for (const line of lines) {
    const m = line.trim().match(new RegExp(`^${N}(.*)$`));
    if (!m) continue;
    const sign = m[1] === '-' ? -1 : 1, a = Number(m[2] ?? m[4]) * sign, b = Number(m[3] ?? m[4]) * sign, value: Range = [Math.min(a, b), Math.max(a, b)], rest = m[5]!.trim();
    const pct = rest.match(/^% (increased|reduced) (.+)$/);
    if (pct) {
      const key = PCT[pct[2]!], v: Range = pct[1] === 'reduced' ? [-value[1], -value[0]] : value, def = DEF_PCT[pct[2]!];
      if (key && !(weapon && key === 'attack')) add(key, v);
      else if (def && base) for (const k of def) { const r = inc[DEFENCES.indexOf(k)]!; r[0] += v[0]; r[1] += v[1]; }
      else if (def || pct[2] === 'maximum Energy Shield') for (const k of def ?? ['es']) if (k !== 'ward') add(`${k}Pct`, v);
      continue;
    }
    for (const [re, keys] of RULES) { const hit = rest.match(re); if (hit) { for (const k of keys(hit.slice(1).filter(Boolean))) add(k, value); break; } }
  }
  if (base) DEFENCES.forEach((k, i) => { const v = out[k]; if (v) out[k] = [v[0] * (1 + inc[i]![0] / 100), v[1] * (1 + inc[i]![1] / 100)]; });
  return out;
}
/** Les défenses d'une pièce d'armure à cette qualité, arrondies comme le jeu. */
export function withQuality(stats: Stats, quality: number): Stats {
  const out = { ...stats };
  for (const k of DEFENCES) if (out[k]) out[k] = out[k]!.map((v) => Math.round(Math.round(v * (100 + quality) * 100) / 10000)) as Range;
  return out;
}

/** Ce que l'on gagne (ou perd, en négatif) en passant de l'un à l'autre, du pire au meilleur tirage. */
export function compareStats(from: Stats, to: Stats): { key: string; from: Range; to: Range; diff: Range }[] {
  return Object.keys(STATS).filter((k) => from[k] || to[k]).map((key) => {
    const a = from[key] ?? [0, 0], b = to[key] ?? [0, 0];
    return { key, from: a, to: b, diff: [b[0] - a[1], b[1] - a[0]] as Range };
  }).filter((x) => x.diff[0] || x.diff[1]);
}
const nb = (n: number) => `${n < 0 ? '−' : '+'}${String(Math.round(Math.abs(n) * 10) / 10).replace('.', ',')}`;
export const showDiff = (key: string, [lo, hi]: Range) => `${lo === hi ? nb(lo) : `${nb(lo)} à ${nb(hi)}`}${STATS[key]!.unit} ${STATS[key]!.fr}`;
