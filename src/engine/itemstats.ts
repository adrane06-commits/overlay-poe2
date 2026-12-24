// Chiffres d'un objet que l'on peut additionner et comparer d'un objet à l'autre, lus sur ses lignes anglaises.
// Seulement les lignes sans condition, reconnues en entier : « +10% to Fire Resistance while on Low Life » ne compte pas.
// Volontairement absents : Armure, Évasion, Bouclier d'énergie et dégâts d'arme, qui dépendent de la base de l'objet.

export type Range = [number, number];
export type Stats = Record<string, Range>;
/** Dans l'ordre d'affichage. unit : ce qui suit le nombre. */
export const STATS: Record<string, { fr: string; unit: string }> = {
  life: { fr: 'Vie', unit: '' }, lifePct: { fr: 'Vie maximale', unit: ' %' }, mana: { fr: 'Mana', unit: '' }, spirit: { fr: 'Esprit', unit: '' },
  fire: { fr: 'Résistance au feu', unit: ' %' }, cold: { fr: 'Résistance au froid', unit: ' %' }, lightning: { fr: 'Résistance à la foudre', unit: ' %' }, chaos: { fr: 'Résistance au chaos', unit: ' %' },
  strength: { fr: 'Force', unit: '' }, dexterity: { fr: 'Dextérité', unit: '' }, intelligence: { fr: 'Intelligence', unit: '' },
  move: { fr: 'Vitesse de déplacement', unit: ' %' }, attack: { fr: 'Vitesse d’attaque', unit: ' %' }, cast: { fr: 'Vitesse d’incantation', unit: ' %' }, rarity: { fr: 'Rareté des objets', unit: ' %' },
};
const N = String.raw`([+-]?)(?:\((-?[\d.]+)-(-?[\d.]+)\)|([\d.]+))`;
const ATTR = 'Strength|Dexterity|Intelligence', ELEM = 'Fire|Cold|Lightning|Chaos';
const RULES: [RegExp, (m: string[]) => string[]][] = [
  [/^to maximum Life$/, () => ['life']], [/^to maximum Mana$/, () => ['mana']], [/^to Spirit$/, () => ['spirit']],
  [/^to all Attributes$/, () => ['strength', 'dexterity', 'intelligence']],
  [new RegExp(`^to (${ATTR})(?: and (${ATTR}))?$`), (m) => m.map((x) => x.toLowerCase())],
  [/^% to all Elemental Resistances$/, () => ['fire', 'cold', 'lightning']],
  [new RegExp(`^% to (${ELEM})(?: and (${ELEM}))? Resistances?$`), (m) => m.map((x) => x.toLowerCase())],
];
const PCT: Record<string, string> = { 'maximum Life': 'lifePct', 'Movement Speed': 'move', 'Attack Speed': 'attack', 'Cast Speed': 'cast', 'Rarity of Items found': 'rarity' };

/** weapon : la vitesse d'attaque d'une arme ne concerne que cette arme, elle ne compte pas ici. */
export function itemStats(lines: string[], weapon = false): Stats {
  const out: Stats = {};
  const add = (key: string, [lo, hi]: Range) => { const o = out[key] ?? [0, 0]; out[key] = [o[0] + lo, o[1] + hi]; };
  for (const line of lines) {
    const m = line.trim().match(new RegExp(`^${N}(.*)$`));
    if (!m) continue;
    const sign = m[1] === '-' ? -1 : 1, a = Number(m[2] ?? m[4]) * sign, b = Number(m[3] ?? m[4]) * sign, value: Range = [Math.min(a, b), Math.max(a, b)], rest = m[5]!.trim();
    const pct = rest.match(/^% (increased|reduced) (.+)$/);
    if (pct) {
      const key = PCT[pct[2]!];
      if (key && !(weapon && key === 'attack')) add(key, pct[1] === 'reduced' ? [-value[1], -value[0]] : value);
      continue;
    }
    for (const [re, keys] of RULES) { const hit = rest.match(re); if (hit) { for (const k of keys(hit.slice(1).filter(Boolean))) add(k, value); break; } }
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
const nb = (n: number) => `${n < 0 ? '−' : '+'}${String(Math.round(Math.abs(n) * 10) / 10).replace('.', ',')}`;
export const showDiff = (key: string, [lo, hi]: Range) => `${lo === hi ? nb(lo) : `${nb(lo)} à ${nb(hi)}`}${STATS[key]!.unit} ${STATS[key]!.fr}`;
