import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadLang, loadPatch } from '../engine/loadPatch.ts';
import { listingLines, tooltipReader } from '../engine/tooltip.ts';
import { CELLS, collector, extra, parseReserve, spread } from './collect.ts';

const { read } = tooltipReader(loadPatch('1.0.0'), loadLang('fr'));
const amulet = { name: 'Rosaire géniteur', baseType: 'Amulette solaire', typeLine: 'Amulette solaire', rarity: 'Rare', ilvl: 80, implicitMods: [{ description: "+13 d'[Spirit|Esprit]" }],
  explicitMods: [{ description: "44% d'Augmentation du [EnergyShield|Bouclier d'énergie] maximal" }, { description: '+26% à la [Resistances|Résistance au feu]' }, { description: '+22% à la [Resistances|Résistance au froid]' }] };
const dir = mkdtempSync(join(tmpdir(), 'reserve-'));
afterEach(() => { vi.unstubAllGlobals(); });

describe('réserve d\'annonces', () => {
  it('objet du site lu comme une info-bulle', () => {
    expect(read(listingLines(amulet), 1440)).toMatchObject({ base: 'Solar Amulet', category: 'accessory.amulet', known: 3, mods: 3, features: { 'explicit.stat_2482852589': 44, elemental: 48 } });
  });
  it('joyau : reconnu sans classe d\'équipement, cherché avec sa base', () => {
    const r = read(listingLines({ rarity: 'Magic', typeLine: "Saphir explosif de l'envoûtement", baseType: 'Saphir', explicitMods: [{ description: "9% d'Augmentation des Dégâts des Sorts" }] }), 1440)!;
    expect(r).toMatchObject({ rarity: 'magic', base: 'Sapphire', category: 'jewel', known: 1, mods: 1 });
    expect(r.query).toMatchObject({ query: { type: 'Saphir' } });
  });
  it('annonces réparties, vieilles ou d\'une autre ligue oubliées, ligne coupée ignorée', () => {
    expect(spread(['a', 'b', 'c', 'd', 'e', 'f'], 3)).toEqual(['a', 'c', 'e']);
    const s = (i: string, t: number, l = 'L', p = 1) => JSON.stringify({ i, l, k: 'x/0', n: 1, b: 'B', f: {}, p, t });
    const now = 10 * 24 * 3600_000;
    expect(parseReserve([s('1', now), s('1', now, 'L', 2), s('2', 0), s('3', now, 'M'), '{"i":"4'].join('\n'), 'L', now).map((v) => [v.i, v.p])).toEqual([['1', 2]]);
  });
  it('emplacements de runes, corrompu, qualité, paliers et date de l\'annonce gardés tels que le site les donne', () => {
    expect(extra({ verified: true, identified: true, corrupted: true, ilvl: 81, note: '~b/o 1 divine', sockets: [{ type: 'rune' }, { type: 'rune' }], properties: [{ name: '[Boots|Bottes]', values: [] }, { name: '[Quality|Qualité]', values: [['+20%', 1]], type: 6 }],
      explicitMods: [{ description: '30% d\'Augmentation de la Vitesse de déplacement', hash: 'stat.explicit.stat_2250533757', mods: [{ tier: 'P1', magnitudes: [{ min: '30', max: '30' }] }] }],
      desecratedMods: [{ description: 'Immunité au [Chill|Gel léger]', hash: 'stat.desecrated.stat_1' }] }, '2026-12-23T20:00:00Z'))
      .toEqual({ s: 2, w: ['corrupted'], v: 81, o: { 6: '+20%' }, d: Date.UTC(2026, 11, 23, 20), m: [['explicit.stat_2250533757', [30], ['P1'], [30, 30]], ['desecrated.stat_1', [], [], []]] });
  });
  it('cases collectées avant la 1.0.21 (sans ces détails) : refaites tout de suite', async () => {
    const file = join(dir, 'ancienne.jsonl'), line = (k: string, x?: object) => JSON.stringify({ i: k, l: 'L', k, n: 1, b: 'B', f: {}, p: 1, t: Date.now(), x }) + '\n', asked: string[] = [];
    vi.stubGlobal('fetch', async (_: string, init: { body: string }) => { asked.push(init.body); return new Response(JSON.stringify({ id: 'q', total: 0, result: [] })); });
    writeFileSync(file, line(CELLS[0]!.k, {}) + line(CELLS[1]!.k));
    const c = collector(file, () => 'L', async () => true, () => null, () => 1);
    await c.tick();
    expect(JSON.parse(asked[0]!).query.filters.trade_filters.filters.price).toMatchObject({ min: CELLS[1]!.min });
  });
  it('annonce redemandée une seule fois après 20 h : là, partie ou absente ; un refus du site ne la redemande pas', async () => {
    const d = mkdtempSync(join(tmpdir(), 'ventes-')), file = join(d, 'reserve.jsonl'), sales = join(d, 'ventes.jsonl'), urls: string[] = [];
    const line = (h: string, hours: number, q = 'q1') => JSON.stringify({ i: h, l: 'L', k: CELLS[0]!.k, n: 1, b: 'B', f: {}, p: 1, t: Date.now() - hours * 3600_000, x: {}, h, q }) + '\n';
    vi.stubGlobal('fetch', async (url: string) => {
      urls.push(url);
      if (url.includes('q2')) return new Response('{"error":{"message":"non"}}', { status: 404 });
      return new Response(JSON.stringify(url.includes('/search/') ? { id: 'n', total: 0, result: [] } : { result: [{ id: 'a', item: {}, listing: { price: { amount: 3, currency: 'divine' } } }, { id: 'b', gone: true, item: {}, listing: {} }, null] }));
    });
    writeFileSync(file, line('a', 21) + line('b', 21) + line('c', 200) + line('neuve', 1) + line('d', 21, 'q2'));
    const make = () => collector(file, () => 'L', async () => true, () => null, () => 1);
    const c = make();
    await c.tick();
    expect(urls[0]).toContain('/fetch/a,b,c?query=q1');
    const rows = () => readFileSync(sales, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
    expect(rows().map((s) => [s.i, s.p, s.c.e, s.c.p])).toEqual([['a', 1, 'là', 3], ['b', 1, 'partie', undefined], ['c', 1, 'absente', undefined]]);
    await c.tick();
    expect(rows()[3]).toMatchObject({ err: 'non' });
    await make().tick(); // relancé : seule celle que le site a refusée est retentée
    expect(urls.map((u) => /fetch\/([^?]*)/.exec(u)?.[1])).toEqual(['a,b,c', 'd', 'd']);
  });
  it('rien sans le fichier, rien quand le jeu est ouvert ; sinon une demande à la fois, sans le vendeur', async () => {
    const file = join(dir, 'reserve.jsonl'), calls: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => {
      calls.push(url.includes('/search/') ? 'recherche' : 'annonces');
      return new Response(JSON.stringify(url.includes('/search/') ? { id: 'q', total: 7, result: ['z'] } : { result: [{ id: 'z', listing: { price: { amount: 10, currency: 'exalted' }, account: { name: 'Vendeur#1234' } }, item: amulet }, { id: 'y', listing: { price: { amount: 5, currency: 'exalted' } }, item: { ...amulet, name: 'Éclat noir', baseType: 'Rubis', typeLine: 'Rubis', implicitMods: [] } }] }));
    });
    let open = true;
    const c = collector(file, () => 'L', async () => !open, (i) => read(listingLines(i), 1440), (m) => (m === 'exalted' ? 0.01 : 0));
    await c.tick();
    expect(existsSync(file)).toBe(false);
    writeFileSync(file, '');
    await c.tick();
    expect(calls).toEqual([]);
    open = false;
    await c.tick();
    await c.tick();
    expect(calls).toEqual(['recherche', 'annonces']);
    expect(c.samples()).toMatchObject([{ i: 'y', k: CELLS[0]!.k, n: 7, b: 'Ruby', p: 0.05, h: 'y', q: 'q' }]);
    expect(readFileSync(file, 'utf8')).not.toContain('Vendeur');
  });
  it('site qui refuse les vieilles recherches : deux essais, puis la collecte continue', async () => {
    const file = join(mkdtempSync(join(tmpdir(), 'ventes-')), 'reserve.jsonl'), urls: string[] = [];
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 24 * 3600_000 }); // loin des demandes des autres tests (limite du site) ; reste en dernier : il laisse une attente dans le futur
    vi.stubGlobal('fetch', async (url: string) => { urls.push(url.includes('/search/') ? 'recherche' : 'annonces'); return url.includes('/search/') ? new Response('{"id":"n","total":0,"result":[]}') : new Response('{"error":{"message":"non"}}', { status: 404 }); });
    writeFileSync(file, ['q1', 'q2', 'q3'].map((q) => JSON.stringify({ i: q, l: 'L', k: CELLS[0]!.k, n: 1, b: 'B', f: {}, p: 1, t: Date.now() - 21 * 3600_000, x: {}, h: q, q }) + '\n').join(''));
    const c = collector(file, () => 'L', async () => true, () => null, () => 1);
    for (let i = 0; i < 3; i++) { await c.tick(); vi.setSystemTime(Date.now() + 11 * 60_000); }
    vi.useRealTimers();
    expect(urls).toEqual(['annonces', 'annonces', 'recherche']);
  });
});
