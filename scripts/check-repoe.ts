// Compare les paliers de nos données (POE2_HTC) à RePoE, extrait des fichiers du jeu à jour, pour mesurer l'écart de patch.
// Un palier est retrouvé par son nom d'affixe, son côté et ses stats ; on compare son niveau et ses valeurs.
// Usage : node scripts/check-repoe.ts [patch]   (par défaut 1.0.0)
import { loadPatch } from '../src/engine/loadPatch.ts';

type RepoeMod = { domain: string; generation_type: string; name: string; required_level: number; stats: { id: string; min: number; max: number }[] };

const res = await fetch('https://raw.githubusercontent.com/repoe-fork/poe2/master/data/mods.json');
if (!res.ok) throw new Error(`RePoE : HTTP ${res.status}`);
const repoe = Object.values((await res.json()) as Record<string, RepoeMod>).filter((m) => m.domain === 'item');
const key = (name: string, side: string, stats: string[]) => `${name}|${side}|${[...stats].sort().join(',')}`;
const byKey = new Map<string, RepoeMod[]>();
for (const m of repoe) {
  const k = key(m.name, m.generation_type, m.stats.map((s) => s.id));
  byKey.set(k, [...(byKey.get(k) ?? []), m]);
}

const data = loadPatch(process.argv[2] ?? '1.0.0');
// Le niveau d'un palier compte pour les chances (palier possible ou non) ; ses valeurs seulement pour la lecture des objets
// (RePoE garde parfois une autre unité : régénération par minute, etc.).
let same = 0, units = 0, values = 0, level = 0, missing = 0;
const examples: string[] = [];
for (const mod of data.mods.values()) {
  if (mod.source !== 'normal') continue;
  for (const t of mod.tiers) {
    const found = byKey.get(key(t.name, mod.type, t.stats)) ?? [];
    const ranges = (m: RepoeMod) => JSON.stringify(t.stats.map((id) => { const s = m.stats.find((x) => x.id === id)!; return [s.min, s.max]; }));
    if (!found.length) {
      missing++;
      if (examples.length < 20) examples.push(`introuvable : ${mod.id} « ${t.name} » niveau ${t.ilvl}`);
    } else if (found.some((m) => m.required_level === t.ilvl && ranges(m) === JSON.stringify(t.ranges))) same++;
    else if (found.some((m) => m.required_level === t.ilvl)) {
      // Même rapport partout (×60, ×100…) : autre unité, pas un changement du jeu.
      const scaled = (m: RepoeMod) => {
        const r = (JSON.parse(ranges(m)) as number[][]).flat().map((v, i) => v / t.ranges.flat()[i]!);
        return r.every((x) => Number.isFinite(x) && Math.abs(x - r[0]!) < 0.06 * Math.abs(r[0]!));
      };
      if (found.some((m) => m.required_level === t.ilvl && scaled(m))) units++;
      else {
        values++;
        if (examples.length < 20) examples.push(`valeurs : ${mod.id} « ${t.name} » nous ${JSON.stringify(t.ranges)}, RePoE ${found.filter((m) => m.required_level === t.ilvl).map(ranges).join(' ou ')}`);
      }
    }
    else {
      level++;
      if (examples.length < 20) examples.push(`niveau : ${mod.id} « ${t.name} » nous ${t.ilvl}, RePoE ${found.map((m) => m.required_level).join(' ou ')}`);
    }
  }
}
const total = same + units + values + level + missing;
console.log(`${total} paliers : ${same} identiques, ${units} dans une autre unité, ${values} avec d'autres valeurs, ${level} à un autre niveau, ${missing} introuvables dans RePoE`);
for (const e of examples) console.log(' -', e);
