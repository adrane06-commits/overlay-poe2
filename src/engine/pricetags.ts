// Prix au survol (décision du joueur, 22/12/2026) : les lignes lues à l'écran qui sont exactement le nom d'un objet coté sur poe.ninja.
// Seulement des noms entiers comparés à une liste connue : jamais de valeur de mod (lecture pas assez fiable, voir CLAUDE.md).
import type { Lang } from './parseItem.ts';
import { itemCost, type Prices } from './prices.ts';

/** Ligne lue à l'écran et son cadre, en pixels physiques. */
export interface ScreenLine { t: string; x: number; y: number; w: number; h: number }
/** onItem : posée sur l'image de l'objet (line : sa case), sinon à côté du nom ; text : remplace le prix calculé. */
export interface PriceTag { name: string; count: number; div: number; unsure: boolean; best: boolean; line: ScreenLine; onItem?: boolean; text?: string }
/** Objet reconnu à son image : nom anglais et coin de sa case. */
export interface ScreenIcon { name: string; x: number; y: number }

// sans accents, espaces ni ponctuation : ce que la reconnaissance de Windows confond le plus souvent
const key = (s: string) => s.normalize('NFD').toUpperCase().replace(/Œ/g, 'OE').replace(/[^A-Z0-9]/g, '');

/** Nom lu → nom anglais (celui de poe.ninja), pour tout ce qui a un prix. */
export function pricedNames(prices: Prices, lang: Lang): Map<string, string> {
  const out = new Map<string, string>();
  const add = (fr: string, en: string) => { if (prices.items[en] && key(fr).length >= 5) out.set(key(fr), en); };
  for (const [fr, en] of Object.entries(lang.bases)) add(fr, en);
  for (const [en, fr] of Object.entries(lang.gems ?? {})) add(fr, en); // gemmes de lignée
  return out;
}

/** Étiquettes de prix : « 6x Ferraille d'armurier » compte pour 6 ; la plus chère est marquée s'il y en a plusieurs. */
export function priceTags(lines: ScreenLine[], names: Map<string, string>, prices: Prices): PriceTag[] {
  // « Prix de vente : 3x Orbe exalté » dans l'info-bulle d'un équipement : ce que paie le marchand, pas un prix du marché
  const sales = lines.filter((l) => key(l.t).endsWith('DEVENTE'));
  const mid = (l: ScreenLine) => l.x + l.w / 2;
  const tags = lines.flatMap((line) => {
    if (sales.some((v) => line.y > v.y && line.y - v.y < 3 * v.h && Math.abs(mid(line) - mid(v)) < 150)) return [];
    // « 1x » souvent lu « lx » ou « Ix »
    const m = line.t.trim().match(/^([\dlI|]{1,4})\s?[xX×]\s+(.+)$/) ?? line.t.trim().match(/^()(.+)$/);
    const name = m && names.get(key(m[2]!));
    if (!name) return [];
    const cost = itemCost(prices, name)!;
    const count = Number((m[1] || '1').replace(/[lI|]/g, '1')) || 1;
    return [{ name, count, div: cost.div * count, unsure: cost.unsure, best: false, line }];
  });
  return markBest(tags);
}

/** Prix à l'unité posé sur chaque objet reconnu à son image. */
export function iconTags(icons: ScreenIcon[], cell: number, prices: Prices): PriceTag[] {
  return markBest(icons.flatMap(({ name, x, y }) => {
    const cost = itemCost(prices, name);
    return cost ? [{ name, count: 1, div: cost.div, unsure: cost.unsure, best: false, onItem: true, line: { t: name, x, y, w: cell, h: cell } }] : [];
  }));
}

function markBest(tags: PriceTag[]): PriceTag[] {
  if (tags.length > 1) tags.reduce((a, b) => (b.div > a.div ? b : a)).best = true;
  return tags;
}
