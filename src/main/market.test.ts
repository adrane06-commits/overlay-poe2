import { afterEach, describe, expect, it, vi } from 'vitest';
import { cooldown, readOffers, searchMarket } from './market.ts';

const limits = (state: string, extra: Record<string, string> = {}) => new Headers({ 'x-rate-limit-rules': 'Ip', 'x-rate-limit-ip': '5:10:60,30:300:1800', 'x-rate-limit-ip-state': state, ...extra });
describe('limites du site d\'échange', () => {
  it('attend avant de dépasser, jamais après', () => {
    expect(cooldown(limits('1:10:0,1:300:0'))).toBe(0);
    expect(cooldown(limits('4:10:0,4:300:0'))).toBe(10_000);
    expect(cooldown(limits('1:10:0,29:300:0'))).toBe(300_000);
  });
  it('sanction en cours ou « Retry-After »', () => {
    expect(cooldown(limits('6:10:45,6:300:0'))).toBe(45_000);
    expect(cooldown(limits('1:10:0,1:300:0', { 'retry-after': '120' }))).toBe(120_000);
    expect(cooldown(new Headers())).toBe(0);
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
    await expect(searchMarket(q, 'L')).rejects.toThrow('réessaie dans 10 s');
    expect(sent).toHaveLength(3);
  });
});
