// Lignes du jeu (anglaises) qui changent la survie d'un personnage et que l'on peut calculer sans rien supposer.
// Une ligne sous condition n'est gardée que si la condition se vérifie sur le build (nombre de gemmes de soutien rouges).
import { itemStats } from './itemstats.ts';

/** key : fire, cold, lightning, chaos (résistance, %) ; maxFire… (résistance maximale) ; armourToFire… (part de l'Armure qui protège aussi de ce type) ;
 * lessArmour (perte d'Armure et d'Évasion, %) ; guard (barrière : % de l'Armure et de l'Évasion) ; regen (Vie par seconde) ; regenPct (% de la Vie maximale par seconde) ; recoup ; rage (Rage maximale). need : gemmes de soutien de cette couleur. on : rune, classes d'objets. */
export interface Effect { key: string; v: number; line: number; need?: { color: 'r' | 'g' | 'b'; n: number }; on?: string[] }

const TYPES: Record<string, string[]> = { Fire: ['Fire'], Cold: ['Cold'], Lightning: ['Lightning'], Chaos: ['Chaos'], Elemental: ['Fire', 'Cold', 'Lightning'] };
// une fourchette (unique) compte pour sa valeur la plus basse
const V = String.raw`([+-]?(?:[\d.]+|\([\d.]+(?=-[\d.]+\))))(?:-[\d.]+\))?`;
const RULES: [RegExp, (m: string[]) => string[]][] = [
  [new RegExp(`^${V}% to (?:all )?Maximum (Fire|Cold|Lightning|Chaos|Elemental) Resistances?(.*)$`, 'i'), (m) => TYPES[cap(m[2]!)]!.map((t) => `max${t}`)],
  [new RegExp(`^${V}% to all Maximum Resistances(.*)$`, 'i'), () => ['Fire', 'Cold', 'Lightning', 'Chaos'].map((t) => `max${t}`)],
  [new RegExp(`^${V}% of Armour also applies to (Fire|Cold|Lightning|Chaos|Elemental) Damage(.*)$`, 'i'), (m) => TYPES[cap(m[2]!)]!.map((t) => `armourTo${t}`)],
  [/^([\d.]+)% less Armour and Evasion Rating(.*)$/i, () => ['lessArmour']],
  [/^Regenerate ([\d.]+)% of (?:your )?maximum Life per second(.*)$/i, () => ['regenPct']],
  [/^([\d.]+)% of Damage taken Recouped as Life(.*)$/i, () => ['recoup']],
  [/^([+-]?[\d.]+) to Maximum Rage(.*)$/i, () => ['rage']],
];
const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1).toLowerCase();
const RED = /^ if you have at least (\d+) (Red|Green|Blue) Support Gems Socketed$/i;

export function readEffects(lines: string[]): Effect[] {
  return lines.flatMap((raw, line) => {
    const text = raw.replace(/\s+/g, ' ').trim();
    for (const [re, keys] of RULES) {
      const m = text.match(re);
      if (!m) continue;
      const tail = m.at(-1)!, n = tail.match(RED);
      if (tail && !n) return []; // sous une condition que le build ne dit pas
      return keys(m).map((key): Effect => ({ key, v: Number(m[1]!.replace('(', '')), line, ...(n ? { need: { color: n[2]![0]!.toLowerCase() as 'r', n: Number(n[1]) } } : {}) }));
    }
    const s = itemStats([text]);
    return ['fire', 'cold', 'lightning', 'chaos', 'regen'].flatMap((key) => (s[key] && s[key]![0] === s[key]![1] ? [{ key, v: s[key]![0], line }] : []));
  });
}

/** Ce qu'une compétence ou un soutien coûte en Vie : hit (dégâts d'un type, par cumul de l'effet « stack »), use (% de la Vie à chaque utilisation), rage (% de la Vie maximale par seconde et par Rage). */
export interface Cost { kind: 'hit' | 'use' | 'rage'; v: number; type?: 'Fire'; stack?: string }
export function readCosts(lines: string[]): Cost[] {
  return lines.flatMap((raw): Cost[] => {
    const text = raw.replace(/\s+/g, ' '), hit = text.match(/gain 1 ([\w ]+?) then take ([\d.]+) Fire Damage per \1/), rage = text.match(/^Lose ([\d.]+) ?% of maximum life per rage per second/i);
    const use = text.match(/^(?:Supported Skills )?Sacrifices? ([\d.]+)% of (?:your )?(?:maximum )?Life(?: on use)?$/i) ?? text.match(/^Lose ([\d.]+)% of maximum Life, Mana, and Energy Shield when you use/i);
    if (hit) return [{ kind: 'hit', v: Number(hit[2]), type: 'Fire', stack: hit[1]!.replace(/ /g, '') }];
    return rage ? [{ kind: 'rage', v: Number(rage[1]) }] : use ? [{ kind: 'use', v: Number(use[1]) }] : [];
  });
}
/** Barrière d'une compétence passive (Égide magique) : part de l'Armure et de l'Évasion, plafond, recharge en secondes. */
export function readGuard(lines: string[]): { pct: number; max: number; seconds: number } | undefined {
  const t = lines.join('\n').replace(/\s+/g, ' '), m = t.match(/Barrier can take Elemental Damage equal to ([\d.]+)% of your Armour and Evasion Rating, up to a maximum of (\d+)/i), s = t.match(/Barrier Recharges after ([\d.]+) seconds/i);
  return m && s ? { pct: Number(m[1]), max: Number(m[2]), seconds: Number(s[1]) } : undefined;
}
