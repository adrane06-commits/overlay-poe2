import type { Rolled } from './parseItem.ts';
import type { Corruption, Enchant } from './types.ts';

// Orbe Vaal : « Modifies an item unpredictably and Corrupts it » (poe2db). Résultats d'après Maxroll (corruption-outcomes, mis à jour
// le 24/05/2026). GGG ne publie pas leurs chances : parts égales supposées, comme Craft of Exile pour les enchantements (INCERTITUDES R19).
export type VaalOutcome = 'nothing' | 'reroll' | 'values' | 'enchant' | 'socket' | 'quality';

// « +1 socket (ignoring limit) » : casques, gants, bottes, armures, boucliers, focus, armes martiales ; qualité (jusqu'à 23 %) : baguettes, bâtons.
// Classes RePoE (les boucliers en ont trois depuis la 1.0). Aucun 4e résultat cité pour les autres (bijoux, carquois, sceptres, rondaches, talismans).
const SOCKET = new Set([
  'Helmet', 'Gloves', 'Boots', 'Body Armour', 'Shield', 'TowerShield', 'CrestShield', 'Targe', 'Focus', 'Bow', 'Crossbow', 'Warstaff', 'One Hand Mace', 'Two Hand Mace',
  'Spear', 'Flail', 'Claw', 'Dagger', 'One Hand Sword', 'Two Hand Sword', 'One Hand Axe', 'Two Hand Axe',
]);
const QUALITY = new Set(['Wand', 'Staff']);

/** Enchantements qu'une base peut recevoir : le premier tag de l'enchantement que la base porte décide (poids 0 = jamais). */
export function enchantsFor(c: Corruption, baseName: string): Enchant[] {
  const tags = c.bases[baseName]?.tags ?? [];
  return c.enchants.filter((e) => (e.spawn.find(([t]) => tags.includes(t))?.[1] ?? 0) > 0);
}

/**
 * Résultats d'une Orbe Vaal et leur part. Sans l'Omen of Corruption, qui retirait « rien » : « can no longer be obtained »
 * (notes du patch 0.5.0), vendu seulement en Standard depuis le 25/05/2026 (INCERTITUDES R12).
 */
export function vaalOutcomes(c: Corruption, baseName: string, unique: boolean): { kind: VaalOutcome; p: number }[] {
  const cls = c.bases[baseName]?.cls;
  if (!cls) return []; // base absente des fichiers du jeu : ni ses résultats ni ses enchantements ne sont connus
  const kinds: VaalOutcome[] = [
    'nothing', unique ? 'values' : 'reroll', 'enchant',
    ...(SOCKET.has(cls) ? ['socket' as const] : QUALITY.has(cls) ? ['quality' as const] : []),
  ];
  return kinds.map((kind) => ({ kind, p: 1 / kinds.length }));
}

/** Orbe divine : chance que la valeur relancée soit plus haute que l'actuelle, chaque valeur de la plage supposée aussi probable (R19). */
export function higherChance({ v, min, max, step }: Rolled): number {
  const [lo, hi] = min <= max ? [min, max] : [max, min];
  // valeur au-dessus de la plage (qualité, catalyseur) : jamais plus haute, pas une chance négative
  return Math.min(1, Math.max(0, Math.round((hi - v) / step)) / (Math.round((hi - lo) / step) + 1));
}

/** Vaal sur un unique : valeur relancée « up to 0.78-1.22 current roll », même hors de la plage (Maxroll) ; arrondie au pas affiché. */
export const vaalRange = ({ v, step }: Rolled): number[] => [v * 0.78, v * 1.22].map((x) => Math.round(x / step) * step).sort((a, b) => a - b);
