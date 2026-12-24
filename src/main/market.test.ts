import { afterEach, describe, expect, it, vi } from 'vitest';
import { accountSales, askedPrice, cooldown, eachItem, findSimilar, isAccount, marketWait, readOffers, readSale, searchMarket, totalWait, typicalPrice } from './market.ts';

const limits = (state: string, extra: Record<string, string> = {}) => new Headers({ 'x-rate-limit-rules': 'Ip', 'x-rate-limit-ip': '5:10:60,30:300:1800', 'x-rate-limit-ip-state': state, ...extra });
describe('limites du site d\'échange', () => {
  it('attend avant de dépasser, jamais après', () => {
    expect(cooldown(limits('1:10:0,1:300:0'))).toBe(0);
    expect(cooldown(limits('4:10:0,4:300:0'))).toBe(10_000);
    expect(cooldown(limits('1:10:0,29:300:0'))).toBe(300_000);
  });
  it('repart dès que notre plus ancienne requête sort de la fenêtre', () => {
    expect(cooldown(limits('4:10:0,4:300:0'), [91_000, 95_000, 98_000, 99_000], 100_000)).toBe(1500);
    expect(cooldown(limits('1:10:0,29:300:0'), [95_000], 100_000)).toBe(295_500);
    expect(cooldown(limits('5:10:0,5:300:0'), [99_000], 100_000)).toBe(10_000); // les autres viennent d'ailleurs : heure inconnue
  });
  it('plafond commun à toutes les demandes sur 5 minutes', () => {
    expect(totalWait([1000, 2000, 3000], 4, 10_000)).toBe(0);
    expect(totalWait([1000, 2000, 3000], 3, 10_000)).toBe(291_000);
    expect(totalWait([3000, 1000, 2000], 2, 10_000)).toBe(292_000);
    expect(totalWait([1000, 2000, 3000], 3, 302_000)).toBe(0);
  });
  it('sanction en cours ou « Retry-After »', () => {
    expect(cooldown(limits('6:10:45,6:300:0'))).toBe(45_000);
    expect(cooldown(limits('1:10:0,1:300:0', { 'retry-after': '120' }))).toBe(120_000);
    expect(cooldown(new Headers())).toBe(0);
  });
});
describe('objets absents de poe.ninja', () => {
  const sellers = (...l: [number, string, number][]) => ({ result: Object.fromEntries(l.map(([a, c, n], k) => [k, { listing: { offers: [{ exchange: { amount: a, currency: c }, item: { amount: n, currency: 'fer' } }] } }])) });
  const unit = (c: string) => (c === 'divine' ? 1 : c === 'exalted' ? 1 / 300 : 0);
  it('l\'appât seul à 1 ex ne compte pas ; 3 vendeurs à 1 ex, si', () => {
    expect(askedPrice(sellers([1, 'divine', 1], [1, 'exalted', 1], [2, 'divine', 2], [50, 'exalted', 1], [1, 'divine', 1]), 'fer', unit)).toEqual({ low: 1, mid: 1 });
    expect(askedPrice(sellers([1, 'exalted', 1], [1, 'exalted', 1], [1, 'exalted', 1], [1, 'divine', 1], [1, 'divine', 1], [1, 'divine', 1], [1, 'divine', 1]), 'fer', unit)).toEqual({ low: 1 / 300, mid: 1 });
  });
  it('pas assez de vendeurs d\'accord, autre objet, monnaie inconnue : pas de prix', () => {
    expect(askedPrice(sellers([1, 'divine', 1], [9, 'divine', 1]), 'fer', unit)).toBeNull();
    expect(askedPrice(sellers([1, 'divine', 1], [1, 'divine', 1], [1, 'divine', 1]), 'cuir', unit)).toBeNull();
    expect(askedPrice(sellers([1, 'x', 1], [1, 'x', 1], [1, 'x', 1]), 'fer', unit)).toBeNull();
    expect(askedPrice(null, 'fer', unit)).toBeNull();
  });
});
describe('annonces', () => {
  afterEach(() => vi.unstubAllGlobals());
  const result = [
    { listing: { price: { amount: 2, currency: 'divine' }, indexed: 'd' }, item: { ilvl: 70, explicitMods: [{ hash: 'stat.explicit.stat_1' }, { hash: 'stat.explicit.stat_9' }] } },
    { listing: { price: null }, item: {} }, null,
  ];
  it('prix et mods en commun ; annonce sans prix ou retirée : ignorée', () => {
    expect(readOffers({ result }, ['explicit.stat_1', 'explicit.stat_2'])).toEqual([{ amount: 2, currency: 'divine', indexed: 'd', ilvl: 70, common: 1 }]);
    expect(readOffers(null, [])).toEqual([]);
  });
  it('tous les mods, puis 3 sur 4 s\'il y a trop peu d\'annonces, puis plus aucune requête quand la limite approche', async () => {
    const sent: any[] = [];
    vi.stubGlobal('fetch', async (url: string, o: any) => {
      sent.push([url, o.body && JSON.parse(o.body)]);
      return new Response(JSON.stringify(url.includes('/search/') ? { id: 'q', total: 12, result: ['a', 'b'] } : { result }), { headers: limits(sent.length < 2 ? '1:10:0,1:300:0' : '4:10:0,4:300:0') });
    });
    const q = { query: { stats: [{ type: 'count', value: { min: 2 }, filters: [1, 2, 3, 4].map((n) => ({ id: `explicit.stat_${n}` })) }] } };
    expect(await searchMarket(q, 'L')).toMatchObject({ total: 12, min: 3, mods: 4, offers: [{ amount: 2 }] });
    expect(sent.slice(0, 2).map((x) => x[1].query.stats[0].value.min)).toEqual([4, 3]);
    await expect(searchMarket(q, 'L')).rejects.toThrow(/réessaie dans \d+ s/);
    expect(sent).toHaveLength(3);
  });
  it('limite atteinte à la 2e recherche : les annonces de la première restent', async () => {
    vi.useFakeTimers({ now: Date.now() + 3_600_000 }); // après les attentes du test d'avant
    vi.stubGlobal('fetch', async (url: string) => new Response(JSON.stringify(url.includes('/search/') ? { id: 'q', total: 1, result: ['a'] } : { result }), { headers: url.includes('/search/') ? limits('4:10:0,4:300:0') : {} }));
    const q = { query: { stats: [{ type: 'count', value: { min: 2 }, filters: [1, 2, 3, 4].map((n) => ({ id: `explicit.stat_${n}` })) }] } };
    expect(await searchMarket(q, 'L')).toMatchObject({ total: 1, min: 4, offers: [{ amount: 2 }] });
    vi.useRealTimers();
  });
});

describe('objets mis en vente par le joueur', () => {
  const mod = (id: string, description: string, ...mods: number[][]) => ({ hash: `stat.explicit.stat_${id}`, description, mods: mods.map((m) => ({ magnitudes: m.map((min) => ({ min: String(min), max: '99' })) })) });
  it('rare : même règle que F2 (bas du palier, moyenne, somme, pas de minimum pour « réduit »)', () => { // forme relevée sur le site le 23/12/2026
    const s = readSale({ listing: { stash: { name: '5', x: 3, y: 0 }, price: { amount: 1, currency: 'divine' } }, item: { rarity: 'Rare', name: ' Rideau géniteur', typeLine: 'Tenue ascétique', baseType: 'Tenue ascétique', ilvl: 51,
      explicitMods: [mod('1', '+8 d\'Intelligence', [5]), mod('2', '34 à 42 Dégâts', [24, 36]), mod('3', '42% de Réduction de la Durée', [41]), mod('4', '+30 de Vie', [10], [20])] } })!;
    expect(s).toMatchObject({ name: 'Rideau géniteur', base: 'Tenue ascétique', rare: true, tab: '5', x: 3, y: 0, asked: { amount: 1, currency: 'divine' } });
    expect(s.query.query.stats[0]).toEqual({ type: 'count', value: { min: 2 }, filters: [{ id: 'explicit.stat_1', value: { min: 5 } }, { id: 'explicit.stat_2', value: { min: 30 } }, { id: 'explicit.stat_3' }, { id: 'explicit.stat_4', value: { min: 30 } }] });
  });
  it('unique : par son nom ; orbe : ignorée ; réponse abîmée : ignorée', () => {
    expect(readSale({ item: { rarity: 'Unique', name: 'Chasseur de têtes', baseType: 'Ceinture lourde', explicitMods: [mod('1', 'x', [5])] } })!.query.query).toMatchObject({ name: 'Chasseur de têtes', stats: [{ type: 'and', filters: [] }] });
    expect(readSale({ item: { rarity: 'Currency', baseType: 'Orbe du chaos' } })).toBeNull();
    expect(readSale(null)).toBeNull();
  });
  it('ses propres annonces ne comptent pas dans le prix', () => {
    const offer = (name: string) => ({ listing: { account: { name }, price: { amount: 1, currency: 'divine' } }, item: {} });
    expect(readOffers({ result: [offer('Moi#1234'), offer('Autre#1')] }, [], 'moi#1234')).toHaveLength(1);
  });
  it('refus du site : attend, puis reprend', async () => {
    vi.useFakeTimers({ now: Date.now() + 7_200_000 });
    let n = 0;
    vi.stubGlobal('fetch', async (url: string) => (++n === 1 ? new Response('{"error":{"message":"Rate limit exceeded"}}', { status: 429, headers: { 'retry-after': '30' } })
      : new Response(JSON.stringify(url.includes('/search/') ? { id: 'q', total: 1, result: ['a'] } : { result: [{ item: { rarity: 'Rare', name: 'A', baseType: 'B' } }] }))));
    const waits: number[] = [];
    const r = await accountSales('Moi#1234', 'L', async () => { const w = marketWait(); if (w) { waits.push(w); vi.setSystemTime(Date.now() + w); } });
    expect(waits).toEqual([30_000]);
    expect(r.sales).toHaveLength(1);
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  it('un objet refusé par le site n\'arrête pas les suivants ; trois de suite, oui ; arrêt demandé en route', async () => {
    const run = async (bad: number[], stopAt = 99) => {
      const seen: number[] = [], failed: number[] = [];
      const error = await eachItem([0, 1, 2, 3, 4, 5], () => seen.length >= stopAt, async (n) => { seen.push(n); if (bad.includes(n)) throw new Error('refus'); }, (n) => failed.push(n));
      return [seen, failed, error];
    };
    expect(await run([1, 2, 4])).toEqual([[0, 1, 2, 3, 4, 5], [1, 2, 4], undefined]);
    expect(await run([1, 2, 3])).toEqual([[0, 1, 2, 3], [1, 2, 3], 'refus']);
    expect(await run([], 2)).toEqual([[0, 1], [], undefined]);
  });
  it('nom de compte', () => {
    expect(['Moi#1234', 'Moi', '#1234', 'a#b#1234', ''].map(isAccount)).toEqual([true, false, false, false, false]);
  });
});

describe('objets semblables', () => {
  const query = { query: { stats: [{ type: 'count', filters: [{ id: 'a', value: { min: 20 } }, { id: 'b', value: { min: 10 } }, { id: 'c' }, { id: 'd' }] }], filters: { equipment_filters: { filters: { ar: { min: 400 } } } } } };
  const run = async (counts: number[]) => {
    const asked: unknown[] = [];
    const r = await findSimilar(query, async (q: any, min) => { asked.push([min, q.query.stats[0].filters[0].value.min, q.query.filters.equipment_filters.filters.ar.min]); const n = counts.shift()!; return { total: n, min: 0, mods: 4, offers: Array(n).fill({}) } as never; });
    return [r.loose, r.offers.length, asked];
  };
  it('tous les critères, puis plus bas, puis 3 sur 4 : on s\'arrête dès la première annonce', async () => {
    expect(await run([1])).toEqual([false, 1, [[4, 20, 400]]]);
    expect(await run([0, 2])).toEqual([true, 2, [[4, 20, 400], [4, 15, 300]]]);
    expect(await run([0, 0, 5])).toEqual([true, 5, [[4, 20, 400], [4, 15, 300], [3, 15, 300]]]);
  });
  it('un seul prix : celui que 3 annonces partagent, sinon la 3e', () => {
    expect(typicalPrice([1, 5, 5, 10, 10, 10, 10, 11])).toBe(10); // amulette du joueur, 23/12/2026
    expect([typicalPrice([54, 5, 21, 129]), typicalPrice([8]), typicalPrice([])]).toEqual([54, 8, null]);
  });
});
