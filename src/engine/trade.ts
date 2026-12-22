import type { Lang, ParsedItem, UniqueItem } from './parseItem.ts';
import type { PatchData } from './types.ts';

/** Page de recherche du site d'échange officiel en français ; suivie de la ligue et de « ?q= » (comme Exiled Exchange 2 ; adresse du site vue chez le joueur le 22/12/2026). */
export const TRADE_URL = 'https://pathofexile2.com/fr/trade/search/poe2/';

/**
 * Recherche à pré-remplir sur le site d'échange, ouverte dans le navigateur par le joueur : l'overlay n'appelle jamais l'API du site
 * (CLAUDE.md). Unique : son nom. Autre objet : sa base, et au moins la moitié de ses mods au même palier ou mieux.
 */
export function tradeQuery(item: ParsedItem | UniqueItem, data: PatchData, lang: Lang): object {
  const type = Object.entries(lang.bases).find(([, en]) => en === item.baseName)?.[0] ?? item.baseName;
  const corrupted = { filters: { corrupted: { option: String(item.corrupted) } } };
  const build = (query: object) => ({ query: { status: { option: 'securable' }, type, ...query }, sort: { price: 'asc' } });
  if ('name' in item) return build({ name: item.name, stats: [{ type: 'and', filters: [] }], filters: { misc_filters: corrupted } });

  const mins = new Map<string, number>(); // id du site → valeur minimale (0 : aucune) ; deux mods de même stat s'additionnent, comme sur le site
  for (const id of item.modIds) {
    const mod = data.mods.get(id)!;
    const tier = mod.tiers.find((t) => t.ilvl === item.levels?.[id])!;
    const kind = item.fractured?.includes(id) ? 'fractured' : item.desecrated?.includes(id) ? 'desecrated' : item.crafted?.includes(id) ? 'crafted' : 'explicit';
    tier.stats.forEach((stat, k) => {
      const ids = lang.trade?.[stat] ?? [];
      const tradeId = ids.find((t) => t.startsWith(kind)) ?? ids.find((t) => t.startsWith('explicit'));
      if (!tradeId) return; // le maximum de « 2 à 3 dégâts » : le site n'a qu'un id, porté par le minimum
      const low = tier.ranges.length === tier.stats.length ? tier.ranges[k]![0]! : 0;
      // « 2 à 3 dégâts » : le site compare la moyenne des deux
      const v = stat.includes('minimum') && tier.stats[k + 1]?.includes('maximum') ? (low + (tier.ranges[k + 1]?.[0] ?? low)) / 2 : low;
      // valeur négative ou « réduit » : le sens du signe sur le site n'est pas sûr, on ne met pas de minimum
      mins.set(tradeId, (mins.get(tradeId) ?? 0) + (v > 0 && !/reduced|less/.test(mod.text) ? v : 0));
    });
  }
  const filters = [...mins].map(([id, min]) => (min ? { id, value: { min } } : { id }));
  return build({
    stats: [filters.length ? { type: 'count', value: { min: Math.ceil(filters.length / 2) }, filters } : { type: 'and', filters: [] }],
    filters: {
      type_filters: { filters: { rarity: { option: item.rarity }, ...(item.rarity === 'normal' ? { ilvl: { min: item.ilvl } } : {}) } },
      misc_filters: corrupted,
    },
  });
}
