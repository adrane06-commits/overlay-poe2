// Annonces du site d'échange officiel dans l'overlay (décision du joueur, 22/12/2026, en connaissance du risque : GGG n'autorise pas
// officiellement cette API aux outils tiers). Désactivé tant que chaque joueur ne l'active pas lui-même. Sans compte ni cookie, lecture
// seule, une recherche par objet copié, et les limites annoncées par le site sont respectées avant d'être atteintes.
const API = 'https://fr.pathofexile.com/api/trade2'; // l'adresse qu'utilise Exiled Exchange 2 pour le client français
const HEADERS = { 'Content-Type': 'application/json', 'User-Agent': 'OverlayPoE2' };

export interface Offer { amount: number; currency: string; indexed: string; ilvl: number; common: number }
export interface Market { total: number; min: number; mods: number; offers: Offer[] }
type Query = { query: { stats: { type: string; value?: { min: number }; filters: { id: string }[] }[] } };

/**
 * Temps d'attente (ms) avant la prochaine requête, d'après « max:fenêtre:sanction » et « compte:fenêtre:sanction en cours ».
 * sent : heures de nos requêtes, de la plus ancienne à la plus récente ; la place se libère quand la plus ancienne sort de la fenêtre,
 * pas à la fin d'une fenêtre entière. Sans elles (requêtes faites ailleurs) : la fenêtre entière.
 */
export function cooldown(headers: { get(name: string): string | null }, sent: number[] = [], now = Date.now()): number {
  let wait = (Number(headers.get('retry-after')) || 0) * 1000;
  for (const rule of (headers.get('x-rate-limit-rules') ?? '').split(',').filter(Boolean)) {
    const states = (headers.get(`x-rate-limit-${rule}-state`) ?? '').split(',').map((s) => s.split(':').map(Number));
    (headers.get(`x-rate-limit-${rule}`) ?? '').split(',').map((s) => s.split(':').map(Number)).forEach(([max, window], i) => {
      const [count, , banned] = states[i] ?? [];
      if (banned) wait = Math.max(wait, banned * 1000);
      else if (count! >= max! - 1) { // une de marge : dépasser bloque jusqu'à 30 minutes
        const last = sent.filter((t) => t > now - window! * 1000)[count! - max! + 1]; // celle dont la sortie laisse de nouveau une place
        wait = Math.max(wait, last === undefined ? window! * 1000 : last + window! * 1000 - now + 500);
      }
    });
  }
  return wait;
}

/** except : compte du joueur, dont les propres annonces fausseraient le prix de ses objets. */
export function readOffers(json: any, ids: string[], except?: string): Offer[] {
  return (json?.result ?? []).flatMap((r: any) => {
    const p = r?.listing?.price;
    if (except && r?.listing?.account?.name?.toLowerCase() === except.toLowerCase()) return [];
    if (!Number.isFinite(p?.amount) || typeof p.currency !== 'string') return [];
    const has = new Set(['explicitMods', 'fracturedMods', 'desecratedMods', 'craftedMods'].flatMap((k) => r.item?.[k] ?? []).map((m: any) => String(m?.hash).split('.').pop()));
    return [{ amount: p.amount, currency: p.currency, indexed: String(r.listing.indexed ?? ''), ilvl: Number(r.item?.ilvl) || 0, common: ids.filter((id) => has.has(id.split('.').pop()!)).length }];
  });
}

const until = { search: 0, fetch: 0, exchange: 0 }, sent: Record<keyof typeof until, number[]> = { search: [], fetch: [], exchange: [] };
/**
 * Limite que le site n'annonce pas, déduite le 23/12/2026 : 30 demandes en 4 minutes, recherches et annonces ensemble, puis 10 minutes de refus.
 * Temps (ms) avant de repasser sous `max` demandes en 5 minutes.
 */
const TOTAL = 26, WINDOW = 300_000;
export function totalWait(times: number[], max = TOTAL, now = Date.now()): number {
  const recent = times.filter((t) => t > now - WINDOW).sort((a, b) => a - b);
  return recent.length < max ? 0 : recent[recent.length - max]! + WINDOW - now;
}
async function call(kind: keyof typeof until, url: string, body?: object): Promise<any> {
  const left = Math.max(until[kind] - Date.now(), totalWait(Object.values(sent).flat()));
  if (left > 0) throw new Error(`limite de recherches du site atteinte, réessaie dans ${left > 90_000 ? `${Math.ceil(left / 60_000)} min` : `${Math.ceil(left / 1000)} s`}`);
  sent[kind] = [...sent[kind].filter((t) => t > Date.now() - 6 * 3600_000), Date.now()]; // 6 h : la plus longue fenêtre du site
  const r = await fetch(url, { method: body ? 'POST' : 'GET', headers: HEADERS, body: body && JSON.stringify(body), signal: AbortSignal.timeout(15_000) });
  until[kind] = Date.now() + cooldown(r.headers, sent[kind]);
  const j = await r.json().catch(() => null);
  if (!r.ok || !j || j.error) throw new Error(j?.error?.message ?? `site d'échange : HTTP ${r.status}`);
  return j;
}

/** Les 10 annonces les moins chères (achat immédiat) avec au moins `min` mods de l'objet au même palier ou mieux ; sans `min` : tous, ou 3 sur 4 s'il y a moins de 3 annonces. */
export async function searchMarket(query: Query, league: string, min?: number, except?: string): Promise<Market> {
  const q: Query = structuredClone(query);
  const group = q.query.stats[0]!, mods = group.type === 'count' ? group.filters.length : 0;
  const loose = Math.ceil(mods * 0.75);
  const k = mods ? Math.min(mods, Math.max(1, min ?? mods)) : 0;
  if (mods) group.value = { min: k };
  const s = await call('search', `${API}/search/poe2/${encodeURIComponent(league)}`, q);
  if (min === undefined && loose < k && !(s.result?.length >= 3)) {
    try { return await searchMarket(query, league, loose, except); } catch (e) { if (!s.result?.length) throw e; } // limite du site atteinte : on garde les annonces déjà trouvées
  }
  const ids: string[] = (s.result ?? []).slice(0, 10);
  const f = ids.length ? await call('fetch', `${API}/fetch/${ids.join()}?query=${encodeURIComponent(s.id)}&realm=poe2`) : null;
  return { total: Number(s.total) || ids.length, min: k, mods, offers: readOffers(f, group.filters.map((x) => x.id), except) };
}

/** Objets d'un type et d'une rareté entre deux prix (équivalent orbes exaltés), pour la réserve (collect.ts). */
export async function searchListings(league: string, category: string, rarity: string, min: number, max: number): Promise<{ id: string; total: number; ids: string[] }> {
  const s = await call('search', `${API}/search/poe2/${encodeURIComponent(league)}`, { query: { status: { option: 'securable' }, stats: [{ type: 'and', filters: [] }], filters: {
    type_filters: { filters: { category: { option: category }, rarity: { option: rarity } } }, trade_filters: { filters: { price: { min, max }, collapse: { option: 'true' } } } } }, sort: { price: 'asc' } });
  return { id: String(s.id), total: Number(s.total) || 0, ids: s.result ?? [] };
}
export const fetchListings = async (query: string, ids: string[]): Promise<any[]> => (await call('fetch', `${API}/fetch/${ids.join()}?query=${encodeURIComponent(query)}&realm=poe2`)).result?.filter(Boolean) ?? [];

/**
 * Objets semblables lus à l'écran : tous les critères ; sans annonce, tous un quart plus bas ; sinon 3 sur 4 (`loose`). Lâcher un critère d'abord
 * donnait 10 000 bagues à 1 ex pour une bague demandée 3 div (mesuré le 23/12/2026) : c'est la réunion des mods qui fait le prix.
 */
export async function findSimilar(query: Query, ask: (q: Query, min?: number) => Promise<Market>): Promise<Market & { loose: boolean }> {
  const group = query.query.stats[0]!, n = group.type === 'count' ? group.filters.length : 0;
  let r = { ...await ask(query, n || undefined), loose: false };
  const lower = structuredClone(query) as Query & { query: { filters?: { equipment_filters?: { filters: Record<string, { min: number }> } } } };
  const mins = [...lower.query.stats[0]!.filters.flatMap((f) => (f as { value?: { min: number } }).value ?? []), ...Object.values(lower.query.filters?.equipment_filters?.filters ?? {})];
  for (const v of mins) v.min = Math.floor(v.min * 7.5) / 10;
  for (const min of mins.length ? new Set([n, Math.ceil(n * 0.75)]) : []) {
    if (r.offers.length) break;
    try { r = { ...await ask(lower, min || undefined), loose: true }; } catch { break; } // limite du site atteinte : on garde ce qu'on a
  }
  return r;
}

/**
 * Un seul prix : le plus bas que 3 annonces partagent à moitié près (1, 5, 5, 10, 10, 10, 11 ex : 10 ; les premières sont souvent des appâts) ;
 * sans accord, la 3e annonce la moins chère, ou la plus chère s'il y en a moins de 3.
 */
export const typicalPrice = (values: number[]): number | null => {
  const v = [...values].sort((a, b) => a - b);
  return v.find((x, i) => i + 2 < v.length && v[i + 2]! <= x * 1.5) ?? v[Math.min(2, v.length - 1)] ?? null;
};

/** Objets empilables du site d'échange (nom anglais → id et image) : ceux que poe.ninja ne cote pas (matériaux de forge…) y ont une image et des annonces. */
export async function tradeStatic(): Promise<Map<string, { id: string; image: string }>> {
  const r = await fetch('https://www.pathofexile.com/api/trade2/data/static', { headers: HEADERS, signal: AbortSignal.timeout(15_000) });
  if (!r.ok) throw new Error(`site d'échange : HTTP ${r.status}`);
  const j = await r.json() as { result?: { entries?: { id?: unknown; text?: unknown; image?: unknown }[] }[] };
  return new Map((j.result ?? []).flatMap((g) => g.entries ?? []).flatMap(({ id, text, image }) =>
    typeof id === 'string' && typeof text === 'string' && typeof image === 'string' && image.startsWith('/gen/image/') ? [[text, { id, image: `https://web.poecdn.com${image}` }] as const] : []));
}

/**
 * Prix demandés à l'unité, en divines. low : le plus bas que 3 vendeurs différents demandent à moitié près (une annonce seule est souvent un
 * appât) ; mid : celui du vendeur du milieu. Souvent très loin l'un de l'autre : beaucoup mettent « 1 » en attendant qu'on négocie (Fer cramoisi
 * le 22/12/2026 : 14 vendeurs à 1 ex, 86 à 1 div), donc les deux sont montrés. null : moins de 3 vendeurs d'accord.
 */
export interface Asked { low: number; mid: number }
export function askedPrice(json: any, id: string, unit: (currency: string) => number): Asked | null {
  const all = Object.values<any>(json?.result ?? {}).flatMap((r) => {
    const units = (r?.listing?.offers ?? []).filter((o: any) => o?.item?.currency === id && o.item.amount > 0 && o.exchange?.amount > 0)
      .map((o: any) => (o.exchange.amount / o.item.amount) * unit(o.exchange.currency)).filter((v: number) => v > 0 && Number.isFinite(v));
    return units.length ? [Math.min(...units)] : []; // une valeur par vendeur
  }).sort((a, b) => a - b);
  const k = all.findIndex((v, i) => i + 2 < all.length && all[i + 2]! <= v * 1.5);
  return k < 0 ? null : { low: all[k]!, mid: Math.max(all[k]!, all[all.length >> 1]!) };
}

export const searchExchange = async (id: string, league: string, unit: (currency: string) => number): Promise<Asked | null> =>
  askedPrice(await call('exchange', `${API}/exchange/poe2/${encodeURIComponent(league)}`, { query: { status: { option: 'online' }, want: [id], have: ['exalted', 'divine'] }, sort: { have: 'asc' }, engine: 'new' }), id, unit);
export const exchangeReady = () => Date.now() >= until.exchange;

/** Temps à attendre (ms) avant de pouvoir refaire une recherche sans dépasser les limites du site ; max : demandes en 5 minutes que cet usage s'autorise. */
export const marketWait = (max = TOTAL - 1) => Math.max(0, until.search - Date.now(), until.fetch - Date.now(), totalWait(Object.values(sent).flat(), max)); // une recherche en fait deux : la liste, puis les annonces

/** Site qui refuse (trop de demandes, par exemple faites aussi dans le navigateur) : on attend ce qu'il dit, puis on reprend ; 3 essais. */
export async function patient<T>(pause: () => Promise<void>, ask: () => Promise<T>): Promise<T> {
  for (let k = 1; ; k++) {
    await pause();
    try { return await ask(); } catch (e) { if (k === 3 || !marketWait()) throw e; }
  }
}

/** Un objet après l'autre : un refus du site pour l'un (recherche trop compliquée, par exemple) n'arrête pas les suivants. Trois échecs de suite : on arrête, et on rend l'erreur. */
export async function eachItem<T>(items: T[], stop: () => boolean, one: (item: T, k: number) => Promise<void>, failed: (item: T, k: number) => void): Promise<string | undefined> {
  let row = 0;
  for (const [k, item] of items.entries()) {
    if (stop()) return undefined;
    try { await one(item, k); row = 0; } catch (e) {
      failed(item, k);
      if (++row === 3) return (e as Error).message;
    }
  }
  return undefined;
}

/** Nom de compte complet, comme sur le site : « Nom#1234 ». */
export const isAccount = (v: unknown): v is string => typeof v === 'string' && /^[^#\s][^#]{0,40}#\d{4,5}$/.test(v);

/** Objet mis en vente par le joueur. asked : son prix demandé. query : la recherche d'objets semblables, même règle que tradeQuery. */
export interface Sale { name: string; base: string; rare: boolean; tab: string; x: number; y: number; asked: { amount: number; currency: string } | null; query: Query }

export function readSale(r: any): Sale | null {
  const it = r?.item, rarity = String(it?.rarity ?? '').toLowerCase();
  if (!['normal', 'magic', 'rare', 'unique'].includes(rarity) || typeof it.baseType !== 'string') return null; // orbes, gemmes : prix poe.ninja
  const mins = new Map<string, number>();
  for (const m of ['explicitMods', 'fracturedMods', 'desecratedMods', 'craftedMods'].flatMap((k) => it[k] ?? [])) {
    const id = String(m?.hash ?? '').replace(/^stat\./, '');
    if (!/^\w+\.stat_\d+/.test(id)) continue;
    // bas du palier, moyenne pour « 2 à 3 dégâts » ; valeur négative ou « réduit » : pas de minimum (sens du signe pas sûr)
    const low = (m.mods ?? []).reduce((sum: number, t: any) => {
      const v = (t?.magnitudes ?? []).map((g: any) => Number(g?.min));
      return sum + (v.length ? v.reduce((a: number, b: number) => a + b, 0) / v.length : 0);
    }, 0);
    mins.set(id, (mins.get(id) ?? 0) + (low > 0 && !/rédu|moins|reduced|less/i.test(String(m.description)) ? low : 0));
  }
  const filters = rarity === 'unique' ? [] : [...mins].map(([id, min]) => (min ? { id, value: { min } } : { id }));
  const name = String(it.name ?? '').trim(), p = r.listing?.price;
  const query = {
    query: {
      status: { option: 'securable' }, type: it.baseType, ...(rarity === 'unique' ? { name } : {}),
      stats: [filters.length ? { type: 'count', value: { min: Math.ceil(filters.length / 2) }, filters } : { type: 'and', filters: [] }],
      filters: {
        ...(rarity === 'unique' ? {} : { type_filters: { filters: { rarity: { option: rarity }, ...(rarity === 'normal' ? { ilvl: { min: Number(it.ilvl) || 0 } } : {}) } } }),
        misc_filters: { filters: { corrupted: { option: String(!!it.corrupted) } } },
      },
    },
    sort: { price: 'asc' },
  };
  return {
    name: name || String(it.typeLine ?? it.baseType).trim(), base: it.baseType, rare: rarity === 'rare', tab: String(r.listing?.stash?.name ?? ''), x: Number(r.listing?.stash?.x) || 0, y: Number(r.listing?.stash?.y) || 0,
    asked: Number.isFinite(p?.amount) && typeof p.currency === 'string' ? { amount: p.amount, currency: p.currency } : null, query,
  };
}

/** Objets mis en vente par ce compte (100 au plus : ce que le site donne en une recherche). total : tout ce qu'il a en vente. */
export async function accountSales(account: string, league: string, pause: () => Promise<void>): Promise<{ total: number; sales: Sale[] }> {
  const s = await patient(pause, () => call('search', `${API}/search/poe2/${encodeURIComponent(league)}`, { query: { status: { option: 'any' }, stats: [{ type: 'and', filters: [] }], filters: { trade_filters: { filters: { account: { input: account } } } } }, sort: { price: 'desc' } }));
  const ids: string[] = s.result ?? [], sales: Sale[] = [];
  for (let k = 0; k < ids.length; k += 10) {
    if (k) await new Promise((r) => setTimeout(r, 1000)); // le site refuse les rafales
    const f = await patient(pause, () => call('fetch', `${API}/fetch/${ids.slice(k, k + 10).join()}?query=${encodeURIComponent(s.id)}&realm=poe2`));
    sales.push(...(f.result ?? []).flatMap((r: any) => readSale(r) ?? []));
  }
  return { total: Number(s.total) || ids.length, sales };
}
