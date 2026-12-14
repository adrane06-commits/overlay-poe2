// Mods « de Sang » de la ligue Conquerors of Wraeclast (Fioles de sang : « Applies a Bloodmark in place of a suffix modifier of your
// choice ») : domaine « conquerors » des fichiers du jeu, absent de POE2_HTC et d'Exiled Exchange 2. Pour LIRE un objet qui en porte un,
// pas pour des chances (poids 0/1 dans RePoE, INCERTITUDES D7).
// Sources : RePoE (mods, stats, tags des bases) au commit figé de scripts/fetch-data.ts ; textes anglais et français de l'API publique du
// site d'échange officiel (www. et fr.pathofexile.com/api/trade2/data/stats), reliés par le texte anglais du mod.
// Usage : node scripts/fetch-league.ts   → data/patches/1.0.0/conquerors.json
import { writeFile } from 'node:fs/promises';
import { loadLang, loadPatch } from '../src/engine/loadPatch.ts';

const REPOE_COMMIT = '5fd57bd592f1d08a9768e3283aa14ba7fbc71511'; // même commit que scripts/fetch-data.ts (jeu 1.0.0.2.8)
const get = async (url: string) => {
  const res = await fetch(url, { headers: { 'User-Agent': 'overlay-poe2-data/1.0' } });
  if (!res.ok) throw new Error(`${url} : HTTP ${res.status}`);
  return res.json() as Promise<any>;
};
const repoe = Object.entries(await get(`https://raw.githubusercontent.com/repoe-fork/poe2/${REPOE_COMMIT}/data/mods.json`) as Record<string, any>);
const trade = async (host: string) => new Map<string, string>((await get(`https://${host}.pathofexile.com/api/trade2/data/stats`)).result
  .flatMap((c: any) => c.entries).map((e: any) => [e.id, e.text]));
const [en, fr] = [await trade('www'), await trade('fr')];
// texte anglais (« explicit » ou « fractured ») → id du site ; un même texte : même traduction
const byEn = new Map<string, string>();
for (const [id, text] of en) if (/^(explicit|fractured)\./.test(id) && !byEn.has(text)) byEn.set(text, id);

// « +(10-12)% increased [SkillSpeed|Skill Speed] » → « #% increased Skill Speed » (forme du site, signe ôté)
const strip = (t: string) => t.replace(/\[([^\]|]+)\|([^\]]+)\]/g, '$2').replace(/\[([^\]]+)\]/g, '$1');
const tmpl = (t: string) => strip(t).replace(/[+-]?(\(-?[\d.]+--?[\d.]+\)|\d+(\.\d+)?)/g, '#');

const data = loadPatch('1.0.0');
// secours : stats dont Exiled Exchange 2 a déjà un texte français (data/lang/fr.json) ; le mod est alors reconnu par ce texte
const known = new Set(Object.values(loadLang('fr').stats).flat());
// le site écrit le singulier (« Impales # time ») là où le mod du jeu a le pluriel
const find = (t: string) => byEn.get(t) ?? byEn.get(t.replace(/\b(times|seconds)\b/g, (w) => w.slice(0, -1)));
const classes: Record<string, any[]> = {};
const stats: Record<string, string[]> = {}; // texte français du jeu (un par ligne) → ids de stats du mod
let linked = 0;
const missing: string[] = [];
for (const [key, m] of repoe.filter(([, m]) => m.domain === 'conquerors')) {
  const full = tmpl(m.text ?? '');
  // le site garde parfois deux lignes du jeu en un texte (« … can\nalso be Boosted … »)
  const ids = full ? (find(full) ? [find(full)] : full.split('\n').map(find)) : [];
  const statIds: string[] = m.stats.map((s: any) => s.id);
  const viaTrade = ids.length > 0 && ids.every(Boolean);
  if (!viaTrade && !(full && statIds.every((s) => known.has(s)))) { missing.push(`${key} : ${full.replace(/\n/g, ' / ') || '(sans texte)'}`); continue; }
  linked++;
  // shortcut: chaque ligne pointe vers toutes les stats du mod (le site ne dit pas laquelle) ; suffit pour reconnaître le mod
  if (viaTrade) for (const id of ids as string[]) for (const line of fr.get(id)!.split('\n')) stats[line] ??= statIds;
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
await writeFile(new URL('../data/patches/1.0.0/conquerors.json', import.meta.url), JSON.stringify({
  source: `https://github.com/repoe-fork/poe2/tree/${REPOE_COMMIT}/data (mods.json) ; textes : API du site d'échange officiel, ${new Date().toISOString().slice(0, 10)}`,
  classes, stats, missing,
}, null, 1));
console.log(`conquerors.json : ${linked} mods de Sang reliés à leur texte, ${Object.values(classes).flat().length} par classe ; non reliés :\n  ${missing.join('\n  ')}`);
