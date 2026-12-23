import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadLang, loadPatch } from '../engine/loadPatch.ts';
import { listingLines, tooltipReader } from '../engine/tooltip.ts';
import { CELLS, collector, parseReserve, spread } from './collect.ts';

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
    expect(c.samples()).toMatchObject([{ i: 'y', k: CELLS[0]!.k, n: 7, b: 'Ruby', p: 0.05 }]);
    expect(readFileSync(file, 'utf8')).not.toContain('Vendeur');
  });
});
