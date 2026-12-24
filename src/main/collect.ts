// Réserve d'annonces pour estimer un rare sans attendre le site (demande du joueur, 23/12/2026, sur son PC seulement : le fichier
// reserve.jsonl doit exister). Jeu fermé seulement, 14 demandes en 5 minutes au plus, chaque case du tableau une fois par 20 h.
// On garde les mods, les chiffres et le prix d'un objet ; jamais le vendeur.
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import type { ReadItem } from '../engine/tooltip.ts';
import { writeWhole } from './files.ts';
import { fetchListings, searchListings } from './market.ts';

/** k : type d'objet (joyaux magiques : « jewel.magic ») et tranche de prix ; n : annonces de cette tranche sur le site (10 000 au plus) ; b : base ; f : mods et chiffres ; p : prix demandé, en divines ; x : le reste (absent avant la 1.0.21). */
export interface Sample { i: string; l: string; k: string; n: number; b: string; f: Record<string, number>; p: number; t: number; x?: Extra }
/** s : emplacements de runes ; w : ce que l'objet a de spécial (« corrupted », « desecrated »…) ; v : niveau d'objet ; o : ses chiffres par numéro du site (6 : qualité) ; d : date de l'annonce ; m : chaque mod, [identifiant avec sa sorte, valeurs, paliers (« P2 »), plages]. */
export interface Extra { s: number; w: string[]; v: number; o: Record<string, string>; d: number; m: [string, number[], string[], number[]][] }

/** Ce que l'info-bulle ne suffit pas à dire, pris tel que le site le donne ; jamais le vendeur ni sa note. */
export const extra = (item: any, indexed: unknown): Extra => ({
  s: item.sockets?.length ?? 0,
  w: Object.keys(item).filter((k) => item[k] === true && k !== 'verified' && k !== 'identified'),
  v: Number(item.ilvl) || 0,
  o: Object.fromEntries((item.properties ?? []).filter((p: any) => p?.values?.length).map((p: any) => [p.type ?? p.name, p.values.map((v: unknown[]) => v[0]).join(' ')])),
  d: Date.parse(String(indexed)) || 0,
  m: ['implicitMods', 'enchantMods', 'runeMods', 'fracturedMods', 'explicitMods', 'desecratedMods', 'craftedMods'].flatMap((k) => item[k] ?? []).filter((m: any) => m?.hash).map((m: any) => [String(m.hash).replace(/^stat\./, ''),
    (String(m.description).replace(/\[([^\]|]*\|)?([^\]]*)\]/g, '$2').match(/-?\d+(?:[.,]\d+)?/g) ?? []).map((v) => Number(v.replace(',', '.'))),
    (m.mods ?? []).flatMap((t: any) => t.tier ?? []), (m.mods ?? []).flatMap((t: any) => t.magnitudes ?? []).flatMap((r: any) => [Number(r.min), Number(r.max)])]),
});

const TYPES = ['jewel', 'jewel.magic', 'accessory.amulet', 'accessory.ring', 'accessory.belt', 'armour.boots', 'armour.gloves', 'armour.helmet', 'armour.chest', 'armour.focus', 'armour.quiver', 'armour.buckler', 'armour.crestshield', 'armour.targe', 'armour.towershield',
  'weapon.bow', 'weapon.crossbow', 'weapon.spear', 'weapon.warstaff', 'weapon.wand', 'weapon.staff', 'weapon.sceptre', 'weapon.onemace', 'weapon.twomace'];
// tranches en équivalent orbes exaltés : sinon presque toutes les annonces rendues seraient à 1 ex
const BANDS = [0, 1, 2.5, 5, 10, 20, 50, 120, 300, 900, 3000, 100_000];
export const CELLS = TYPES.flatMap((c) => BANDS.slice(1).map((max, i) => ({ k: `${c}/${i}`, c: c.replace('.magic', ''), rarity: c.endsWith('.magic') ? 'magic' : 'rare', min: BANDS[i]! + 0.01, max })));
const EVERY = 20 * 3600_000, KEEP = 4 * 24 * 3600_000;

/** Annonces réparties sur toute la liste, pas seulement les moins chères de la tranche. */
export const spread = (ids: string[], count: number): string[] => (ids.length <= count ? ids : Array.from({ length: count }, (_, i) => ids[Math.floor((i * ids.length) / count)]!));

/** Réserve relue du disque : une annonce revue garde sa dernière version ; les vieilles et celles d'une autre ligue partent. */
export function parseReserve(text: string, league: string, now = Date.now()): Sample[] {
  const out = new Map<string, Sample>();
  for (const line of text.split('\n')) {
    try { const s = JSON.parse(line) as Sample; if (s.l === league && now - s.t < KEEP && s.p > 0) out.set(s.i, s); } catch { /* ligne vide ou coupée par un arrêt */ }
  }
  return [...out.values()];
}

/** may : on a le droit de demander maintenant. read : objet du site → ses mods, comme à l'écran. unit : valeur d'une monnaie en divines, 0 si inconnue. */
export function collector(file: string, league: () => string | undefined, may: () => Promise<boolean>, read: (item: any) => ReadItem | null, unit: (currency: string) => number) {
  let samples: Sample[] = [], loaded = '', busy = false, retry = 0;
  let job: { cell: typeof CELLS[number]; n: number; query: string; ids: string[] } | null = null;
  const done = new Map<string, number>();
  const load = (l: string) => {
    samples = parseReserve(readFileSync(file, 'utf8'), l);
    writeWhole(file, samples.map((s) => JSON.stringify(s) + '\n').join(''));
    done.clear();
    for (const s of samples) if (s.x) done.set(s.k, Math.max(done.get(s.k) ?? 0, s.t));
    loaded = l;
    job = null;
  };
  const tick = async () => {
    const l = league();
    if (busy || !l || Date.now() < retry || !existsSync(file)) return;
    busy = true;
    try {
      if (loaded !== l) load(l);
      if (!await may()) return;
      if (!job) {
        const cell = CELLS.filter((c) => Date.now() - (done.get(c.k) ?? 0) > EVERY).sort((a, b) => (done.get(a.k) ?? 0) - (done.get(b.k) ?? 0))[0];
        if (!cell) return;
        const s = await searchListings(l, cell.c, cell.rarity, cell.min, cell.max);
        done.set(cell.k, Date.now());
        if (s.ids.length) job = { cell, n: s.total, query: s.id, ids: spread(s.ids, 20) };
        return;
      }
      const got = (await fetchListings(job.query, job.ids.splice(0, 10))).flatMap((r: any): Sample[] => {
        const price = Number(r?.listing?.price?.amount) * unit(String(r?.listing?.price?.currency)), it = price > 0 ? read(r.item) : null;
        return it && it.category === job!.cell.c && it.rarity === job!.cell.rarity && it.known === it.mods ? [{ i: String(r.id).slice(0, 16), l, k: job!.cell.k, n: job!.n, b: it.base, f: it.features, p: price, t: Date.now(), x: extra(r.item, r.listing.indexed) }] : [];
      });
      if (!job.ids.length) job = null;
      samples.push(...got);
      if (got.length) appendFileSync(file, got.map((s) => JSON.stringify(s) + '\n').join(''));
    } catch (e) { // site ou réseau : on laisse tranquille dix minutes
      console.error((e as Error).message);
      job = null;
      retry = Date.now() + 10 * 60_000;
    } finally { busy = false; }
  };
  return { tick, count: () => samples.length, samples: () => samples };
}
