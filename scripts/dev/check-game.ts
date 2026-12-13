// Compare nos données aux fichiers du jeu (RePoE, version figée dans data/patches/1.0.0/version.json), dans le sens que
// scripts/check-repoe.ts ne fait pas : les listes de mods (tirages normaux, palier par palier, et désécration) de chaque
// classe sont-elles exactement celles que les tags de ses bases permettent ?
// Usage : node scripts/dev/check-game.ts   (vérifié le 12/11/2026 : 0 absent, 0 en trop partout)
import { readFileSync } from 'node:fs';
import { loadPatch } from '../../src/engine/loadPatch.ts';

const data = loadPatch('1.0.0');
const commit = (JSON.parse(readFileSync(new URL('../../data/patches/1.0.0/version.json', import.meta.url), 'utf8')).source as string).split(' ')[1];
const res = await fetch(`https://raw.githubusercontent.com/repoe-fork/poe2/${commit}/data/mods.json`);
if (!res.ok) throw new Error(`RePoE : HTTP ${res.status}`);
const repoe = Object.values((await res.json()) as Record<string, any>);
const key = (stats: string[], lvl?: number) => [...stats].sort().join(',') + (lvl === undefined ? '' : `@${lvl}`);

// Listes par classe (tirages normaux, désécration), d'après les tags d'une de ses bases
for (const [what, domain] of [['tirages normaux', 'item'], ['désécration', 'desecrated']] as const) {
  const pool = repoe.filter((m) => m.domain === domain && ['prefix', 'suffix'].includes(m.generation_type));
  let absent = 0, extra = 0;
  for (const cls of data.classes) {
    const base = cls.bases.find((b) => data.corruption.bases[b]);
    if (!base) continue;
    const tags = data.corruption.bases[base]!.tags;
    const spawn = (m: any) => (m.spawn_weights.find((w: any) => tags.includes(w.tag))?.weight ?? 0) > 0;
    const ids = domain === 'item' ? [...cls.pools.normal.prefixes, ...cls.pools.normal.suffixes] : [...(cls.pools.desecrated?.prefixes ?? []), ...(cls.pools.desecrated?.suffixes ?? [])];
    // tirages normaux : comparés palier par palier ; désécration : mod par mod (un palier chacun)
    const lvl = (l: number) => (domain === 'item' ? l : undefined);
    const want = new Set(pool.filter(spawn).map((m) => key(m.stats.map((s: any) => s.id), lvl(m.required_level))));
    const have = new Set(ids.flatMap((id) => data.mods.get(id)!.tiers.map((t) => key(t.stats, lvl(t.ilvl)))));
    const a = [...want].filter((k) => !have.has(k)), e = [...have].filter((k) => !want.has(k));
    absent += a.length; extra += e.length;
    if (a.length || e.length) console.log(`  ${cls.id} (${what}) : ${a.length} absents, ${e.length} en trop`);
  }
  console.log(`Listes ${what} : ${absent} absents, ${extra} en trop`);
}
