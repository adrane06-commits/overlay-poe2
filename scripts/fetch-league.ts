// Mods « de Sang » de la ligue Conquerors of Wraeclast (Fioles de sang : « Applies a Bloodmark in place of a suffix modifier of your
// choice ») : domaine « conquerors » des fichiers du jeu, absent de POE2_HTC et d'Exiled Exchange 2. Pour LIRE un objet qui en porte un,
// pas pour des chances (poids 0/1 dans RePoE, INCERTITUDES D7).
// Sources : RePoE (mods, stats, tags des bases) au commit figé de scripts/fetch-data.ts ; textes français relevés le 14/12/2026 sur le site
// d'échange officiel et gardés dans conquerors.json (GGG n'autorise pas son API aux outils tiers). Un mod nouveau ou sans texte est listé
// dans « missing ».
// Usage : node scripts/fetch-league.ts   → data/patches/1.0.0/conquerors.json
import { readFile, writeFile } from 'node:fs/promises';
import { loadLang, loadPatch } from '../src/engine/loadPatch.ts';

const REPOE_COMMIT = '789d4e61846b0926a1ceb3c53b8d91ad9c3f730a'; // même commit que scripts/fetch-data.ts (jeu 1.0.0.5.3)
const get = async (url: string) => {
  const res = await fetch(url, { headers: { 'User-Agent': 'overlay-poe2-data/1.0' } });
  if (!res.ok) throw new Error(`${url} : HTTP ${res.status}`);
  return res.json() as Promise<any>;
};
const repoe = Object.entries(await get(`https://raw.githubusercontent.com/repoe-fork/poe2/${REPOE_COMMIT}/data/mods.json`) as Record<string, any>);
const file = new URL('../data/patches/1.0.0/conquerors.json', import.meta.url);
const stats: Record<string, string[]> = JSON.parse(await readFile(file, 'utf8')).stats; // texte français du jeu (un par ligne) → ids de stats du mod

// « +(10-12)% increased [SkillSpeed|Skill Speed] » → « #% increased Skill Speed » (forme du site, signe ôté)
const strip = (t: string) => t.replace(/\[([^\]|]+)\|([^\]]+)\]/g, '$2').replace(/\[([^\]]+)\]/g, '$1');
const tmpl = (t: string) => strip(t).replace(/[+-]?(\(-?[\d.]+--?[\d.]+\)|\d+(\.\d+)?)/g, '#');

const data = loadPatch('1.0.0');
// stats dont on a un texte français (relevé, ou d'Exiled Exchange 2) : le mod est reconnu par ce texte
const known = new Set([...Object.values(loadLang('fr').stats), ...Object.values(stats)].flat());
const classes: Record<string, any[]> = {};
let linked = 0;
const missing: string[] = [];
for (const [key, m] of repoe.filter(([, m]) => m.domain === 'conquerors')) {
  const full = tmpl(m.text ?? '');
  const statIds: string[] = m.stats.map((s: any) => s.id);
  if (!full || !statIds.every((s) => known.has(s))) { missing.push(`${key} : ${full.replace(/\n/g, ' / ') || '(sans texte)'}`); continue; }
  linked++;
  for (const cls of data.classes) {
    const base = cls.bases.find((b) => data.corruption.bases[b]);
    const tags = base ? data.corruption.bases[base]!.tags : [];
    if ((m.spawn_weights.find((w: any) => tags.includes(w.tag))?.weight ?? 0) <= 0) continue;
    (classes[cls.id] ??= []).push({
      id: `${cls.id}/${key}`, type: m.generation_type, family: m.groups[0] ?? key, families: m.groups, source: 'conquerors', tags: m.implicit_tags,
      text: strip(m.text).replace(/\(-?[\d.]+--?[\d.]+\)/g, '#'),
      tiers: [{ name: m.name, ilvl: m.required_level, weight: 0, // mod sans nombre (« Cannot be Frozen ») : pas de plage, le jeu n'en affiche pas
      ranges: /\d/.test(m.text) ? m.stats.map((s: any) => [s.min, s.max]) : [], stats: statIds }],
    });
  }
}
await writeFile(file, JSON.stringify({
  source: `https://github.com/repoe-fork/poe2/tree/${REPOE_COMMIT}/data (mods.json) ; textes : site d'échange officiel, 2026-12-14`,
  classes, stats, missing,
}, null, 1));
console.log(`conquerors.json : ${linked} mods de Sang reliés à leur texte, ${Object.values(classes).flat().length} par classe ; non reliés :\n  ${missing.join('\n  ')}`);
