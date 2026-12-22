// Annonces du site d'échange officiel dans l'overlay (décision du joueur, 22/12/2026, en connaissance du risque : GGG n'autorise pas
// officiellement cette API aux outils tiers). Désactivé tant que chaque joueur ne l'active pas lui-même. Sans compte ni cookie, lecture
// seule, une recherche par objet copié, et les limites annoncées par le site sont respectées avant d'être atteintes.
const API = 'https://fr.pathofexile.com/api/trade2'; // l'adresse qu'utilise Exiled Exchange 2 pour le client français
const HEADERS = { 'Content-Type': 'application/json', 'User-Agent': 'OverlayPoE2' };

export interface Offer { amount: number; currency: string; indexed: string; ilvl: number; common: number }
export interface Market { total: number; min: number; mods: number; offers: Offer[] }
type Query = { query: { stats: { type: string; value?: { min: number }; filters: { id: string }[] }[] } };

/** Temps d'attente (ms) avant la prochaine requête, d'après « max:fenêtre:sanction » et « compte:fenêtre:sanction en cours ». */
export function cooldown(headers: { get(name: string): string | null }): number {
  let wait = (Number(headers.get('retry-after')) || 0) * 1000;
  for (const rule of (headers.get('x-rate-limit-rules') ?? '').split(',').filter(Boolean)) {
    const states = (headers.get(`x-rate-limit-${rule}-state`) ?? '').split(',').map((s) => s.split(':').map(Number));
    (headers.get(`x-rate-limit-${rule}`) ?? '').split(',').map((s) => s.split(':').map(Number)).forEach(([max, window], i) => {
      const [count, , banned] = states[i] ?? [];
      if (banned) wait = Math.max(wait, banned * 1000);
      else if (count! >= max! - 1) wait = Math.max(wait, window! * 1000); // une de marge : dépasser bloque jusqu'à 30 minutes
    });
  }
  return wait;
}

export function readOffers(json: any, ids: string[]): Offer[] {
  return (json?.result ?? []).flatMap((r: any) => {
    const p = r?.listing?.price;
    if (!Number.isFinite(p?.amount) || typeof p.currency !== 'string') return [];
    const has = new Set(['explicitMods', 'fracturedMods', 'desecratedMods', 'craftedMods'].flatMap((k) => r.item?.[k] ?? []).map((m: any) => String(m?.hash).split('.').pop()));
    return [{ amount: p.amount, currency: p.currency, indexed: String(r.listing.indexed ?? ''), ilvl: Number(r.item?.ilvl) || 0, common: ids.filter((id) => has.has(id.split('.').pop()!)).length }];
  });
}

const until = { search: 0, fetch: 0 };
async function call(kind: keyof typeof until, url: string, body?: object): Promise<any> {
  const left = until[kind] - Date.now();
  if (left > 0) throw new Error(`limite de recherches du site atteinte, réessaie dans ${left > 90_000 ? `${Math.ceil(left / 60_000)} min` : `${Math.ceil(left / 1000)} s`}`);
  const r = await fetch(url, { method: body ? 'POST' : 'GET', headers: HEADERS, body: body && JSON.stringify(body), signal: AbortSignal.timeout(15_000) });
  until[kind] = Date.now() + cooldown(r.headers);
  const j = await r.json().catch(() => null);
  if (!r.ok || !j || j.error) throw new Error(j?.error?.message ?? `site d'échange : HTTP ${r.status}`);
  return j;
}

/** Les 10 annonces les moins chères (achat immédiat) avec au moins `min` mods de l'objet au même palier ou mieux ; sans `min` : tous, ou 3 sur 4 s'il y a moins de 3 annonces. */
export async function searchMarket(query: Query, league: string, min?: number): Promise<Market> {
  const q: Query = structuredClone(query);
  const group = q.query.stats[0]!, mods = group.type === 'count' ? group.filters.length : 0;
  const loose = Math.ceil(mods * 0.75);
  const k = mods ? Math.min(mods, Math.max(1, min ?? mods)) : 0;
  if (mods) group.value = { min: k };
  const s = await call('search', `${API}/search/poe2/${encodeURIComponent(league)}`, q);
  if (min === undefined && loose < k && !(s.result?.length >= 3)) return searchMarket(query, league, loose);
  const ids: string[] = (s.result ?? []).slice(0, 10);
  const f = ids.length ? await call('fetch', `${API}/fetch/${ids.join()}?query=${encodeURIComponent(s.id)}&realm=poe2`) : null;
  return { total: Number(s.total) || ids.length, min: k, mods, offers: readOffers(f, group.filters.map((x) => x.id)) };
}
