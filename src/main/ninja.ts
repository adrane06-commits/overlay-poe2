// Prix du marché d'échange de PoE2 sur poe.ninja (API publique utilisée par son site). Aucune donnée du joueur n'est envoyée.
import type { Prices } from '../engine/prices.ts';

const API = 'https://poe.ninja/poe2/api';
// orbes ; omens (Ritual) ; essences ; Flux (Expedition) ; puis tout ce que le prix au survol peut reconnaître (vus le 22/12/2026)
const TYPES = ['Currency', 'Ritual', 'Essences', 'Expedition', 'Runes', 'SoulCores', 'Idols', 'Verisium', 'Breach', 'Delirium', 'Abyss', 'Fragments', 'UncutGems', 'LineageSupportGems'];

// objets uniques (vus le 22/12/2026) : clé « nom|base », car la même arme sur une base runeforgée vaut parfois 80 fois plus
const UNIQUES = ['UniqueWeapons', 'UniqueArmours', 'UniqueAccessories', 'UniqueFlasks', 'UniqueJewels', 'UniqueCharms', 'UniqueTablets', 'UniqueSanctumRelics'];

async function get(url: string): Promise<any> {
  const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`poe.ninja : HTTP ${res.status}`);
  return res.json();
}

/** Ligue de défi en cours : la première ligue d'économie qui n'est ni Standard ni hardcore. */
export async function fetchPrices(): Promise<Prices> {
  const state = await get(`${API}/data/index-state`);
  const league = state?.economyLeagues?.find((l: any) => !l.hardcore && l.name !== 'Standard')?.name;
  if (typeof league !== 'string') throw new Error('poe.ninja : ligue introuvable');
  const items: Prices['items'] = {};
  const ids: Prices['ids'] = {};
  const images: Prices['images'] = {};
  let exPerDiv = 0;
  for (const type of TYPES) {
    const j = await get(`${API}/economy/exchange/current/overview?league=${encodeURIComponent(league)}&type=${type}`)
      .catch((e) => { if (type === 'Currency') throw e; console.error(e.message); return null; }); // une catégorie en panne n'enlève pas les autres prix
    if (!j) continue;
    if (j?.core?.primary !== 'divine') throw new Error('poe.ninja : prix pas en divines'); // format attendu, vu le 10/11/2026
    exPerDiv = Number(j.core.rates?.exalted) || exPerDiv;
    const names = new Map<string, string>((j.items ?? []).map((i: any) => [i.id, i.name]));
    const urls = new Map<string, unknown>((j.items ?? []).map((i: any) => [i.id, i.image]));
    for (const l of j.lines ?? []) {
      const name = names.get(l.id);
      if (name) ids[l.id] = name;
      const url = urls.get(l.id);
      if (name && typeof url === 'string') images[name] = url;
      if (name && Number.isFinite(l.primaryValue) && l.primaryValue > 0) items[name] = { div: l.primaryValue, volume: Number(l.volumePrimaryValue) || 0 };
    }
  }
  await Promise.all(UNIQUES.map(async (type) => {
    const j = await get(`${API}/economy/stash/current/item/overview?league=${encodeURIComponent(league)}&type=${type}`).catch((e) => { console.error(e.message); return null; }); // en plus : les orbes restent utilisables sans
    if (j?.core?.primary !== 'divine') return;
    for (const l of j.lines ?? []) {
      // annonces de la réserve publique, pas des échanges : moins de 10, prix peu sûr
      if (!l.corrupted && l.name && l.baseType && l.primaryValue > 0) items[`${l.name}|${l.baseType}`] = { div: l.primaryValue, volume: l.listingCount / 10 };
      if (!l.corrupted && l.name && l.baseType && typeof l.icon === 'string') images[`${l.name}|${l.baseType}`] = l.icon;
    }
  }));
  if (!exPerDiv) throw new Error('poe.ninja : taux exaltée/divine absent');
  return { league, at: Date.now(), exPerDiv, ids, images, items };
}
