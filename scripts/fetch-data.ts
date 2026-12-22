// Télécharge les données de crafting d'un patch depuis POE2_HTC (AGPL-3.0, poids poe2db « DropChance »),
// et les textes du client français depuis Exiled Exchange 2 (MIT).
// Usage : node scripts/fetch-data.ts [patch]   (par défaut 1.0.0 ; 0.5.0 reste figé pour les tests)
import { mkdir, readFile, writeFile } from 'node:fs/promises';

// Versions figées : les sources changent sans changer de numéro de patch (0.5.0/mods.json a changé 16 fois).
// Pour passer à des données plus récentes : remplacer le commit, relancer, relire le diff git, relancer les tests.
// essences_extra.json (écrit à part, depuis poe2db 0.5, repris pour la 1.0.0) complète les essences de ce commit : à revoir si on le change (INCERTITUDES D3).
const HTC_COMMIT = '622e4e8c827920672f482be38a5b3c5a23719672'; // Dboire9/POE2_HTC, branche beta, 13/12/2026 (« Ship the 1.0.0 game data », poids estimés marqués)
const EE2_COMMIT = '275b5aa1325c86c0326adce2a10cf88d2c98c15f'; // Kvan7/Exiled-Exchange-2, 13/12/2026 (données 1.0)
const REPOE_COMMIT = '5fd57bd592f1d08a9768e3283aa14ba7fbc71511'; // repoe-fork/poe2, 12/12/2026 (« Export 1.0.0.2.8 », même client que POE2_HTC)

async function get(url: string): Promise<string> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} : HTTP ${res.status}`);
  return res.text();
}

const patch = process.argv[2] ?? '1.0.0';
const base = `https://raw.githubusercontent.com/Dboire9/POE2_HTC/${HTC_COMMIT}/data/patches/${patch}`;
const dir = new URL(`../data/patches/${patch}/`, import.meta.url);
await mkdir(dir, { recursive: true });

for (const file of ['mods.json', 'base_items.json', 'essences.json']) {
  const json = JSON.parse(await get(`${base}/${file}`)); // échoue si ce n'est pas du JSON valide
  if (json.patch !== patch) throw new Error(`${file} : patch ${json.patch}, attendu ${patch}`);
  await writeFile(new URL(file, dir), JSON.stringify(json));
  console.log(`${file} : ${json.count ?? '?'} entrées (généré ${json.generated})`);
}

// Textes du client français → noms anglais des bases et identifiants de stats.
const ee2 = `https://raw.githubusercontent.com/Kvan7/Exiled-Exchange-2/${EE2_COMMIT}`;
const ndjson = async (file: string): Promise<any[]> =>
  (await get(`${ee2}/renderer/public/data/fr/${file}`)).split('\n').filter(Boolean).map((l) => JSON.parse(l));
const bases: Record<string, string> = {};
const gems: Record<string, string> = {}; // suivi de build : nom anglais → français, des gemmes et des uniques
const uniques: Record<string, string> = {};
// Onglet Build : image officielle (serveur d'images de GGG) et taille dans l'inventaire, par nom anglais.
type Icon = { icon: string; w: number; h: number };
const icons: { bases: Record<string, Icon>; uniques: Record<string, Icon> } = { bases: {}, uniques: {} };
for (const x of await ndjson('items.ndjson')) {
  if (x.namespace === 'ITEM') bases[x.name] = x.refName;
  if (x.namespace === 'GEM') gems[x.refName] = x.name;
  if (x.namespace === 'UNIQUE') uniques[x.refName] = x.name;
  const kind = x.namespace === 'ITEM' ? icons.bases : x.namespace === 'UNIQUE' ? icons.uniques : null;
  if (kind && x.icon && !kind[x.refName]) kind[x.refName] = { icon: x.icon, w: x.w, h: x.h };
}
const stats: Record<string, string[]> = {};
const negated = new Set<string>(); // textes d'une valeur négative (« #% de Réduction du prérequis d'Attributs » : marque « negate » d'EE2)
type Matcher = { string: string; negate?: boolean };
const frMatchers = new Map<string, Matcher[]>();
const trade: Record<string, string[]> = {}; // stat du jeu → ses ids de mod sur le site d'échange (lien de recherche, src/engine/trade.ts)
const tradeToStat = new Map<string, string>(); // id du site de trade (« explicit.stat_789117908 ») → stat du jeu
// EE2 1.0 regroupe parfois plusieurs stats sous une ligne (« resolve » : Évasion locale ou globale…) : chacune compte.
const flat = (list: any[]) => list.flatMap((s) => s.stats ?? [s]);
for (const s of flat(await ndjson('stats.ndjson'))) {
  if (!s.id) continue; // stats « pseudo » du site de trade, sans identifiant de jeu
  frMatchers.set(s.id, s.matchers);
  for (const m of s.matchers) {
    if (!stats[m.string]?.includes(s.id)) (stats[m.string] ??= []).push(s.id);
    if (m.negate) negated.add(m.string);
  }
  for (const list of Object.values(s.trade?.ids ?? {}) as string[][]) for (const t of list) {
    tradeToStat.set(t, s.id);
    if (/^(explicit|fractured|desecrated|crafted)\./.test(t) && !trade[s.id]?.includes(t)) (trade[s.id] ??= []).push(t);
  }
}
// shortcut: EE2 1.0 ne marque plus « plus rapide » comme valeur négative, alors que nos données ont -30 à -20 pour « faster Curse
// Activation » (rune des gants) ; marque remise à la main. Le test « toute valeur négative… » signale tout autre cas.
negated.add("L'Activation des Malédictions est #% plus rapide");
// Textes changés par le jeu après ces données d'EE2 (0.5.5.9 : « d'Augmentation du Taux de Régénération de Mana » devenu
// « …de Taux… », 102 textes au 16/11/2026) : on reconnaît aussi ceux du site de trade officiel en français. Seulement les textes
// nouveaux : un texte déjà connu garde ses stats.
// shortcut: le site ne donne que la forme positive ; une forme « de Réduction » changée reste inconnue, à revoir si EE2 se met à jour.
const tradeRes = await fetch('https://fr.pathofexile.com/api/trade2/data/stats', { headers: { 'User-Agent': 'OverlayPoE2-fetch-data' } });
if (!tradeRes.ok) throw new Error(`site de trade : HTTP ${tradeRes.status}`);
let tradeAdded = 0;
const tradeText = new Map<string, string>(); // stat → son nouveau texte, pour l'affichage (plus bas, `en`)
for (const g of (await tradeRes.json()).result) for (const e of g.entries) {
  const id = tradeToStat.get(e.id);
  const text = e.text.replace(/ \([^()]*\)$/, ''); // « (Local) », « (Joyau) » : précisions du site, absentes du jeu
  if (!id || stats[text]) continue;
  stats[text] = [id];
  if (!tradeText.has(id)) tradeText.set(id, text);
  tradeAdded++;
}
const langDir = new URL('../data/lang/', import.meta.url);
await mkdir(langDir, { recursive: true });
await writeFile(new URL('fr.json', langDir), JSON.stringify({
  source: `https://github.com/Kvan7/Exiled-Exchange-2/tree/${EE2_COMMIT}/renderer/public/data/fr (MIT, voir LICENSE-ExiledExchange2.txt) ; `
    + `${tradeAdded} textes de https://fr.pathofexile.com/api/trade2/data/stats relevés le ${new Date().toISOString().slice(0, 10)}`,
  bases,
  stats,
  negated: [...negated],
  gems,
  uniques,
  trade,
}));
// Mods profanés et d'essence : POE2_HTC ne donne pas leurs ids de stats. On les relie par leur texte anglais à ceux d'EE2 (data/en),
// pour reconnaître un tel mod lu en jeu. Nombres et « + » de tête ignorés des deux côtés (« +1 » = « +# »).
const enNorm = (t: string) => t.replace(/^\+(?=[#\d])/, '').replace(/\d+(?:\.\d+)?/g, '#');
const enIds = new Map<string, string[]>();
const enMatchers = new Map<string, Matcher[]>();
for (const s of flat((await get(`${ee2}/renderer/public/data/en/stats.ndjson`)).split('\n').filter(Boolean).map((l) => JSON.parse(l)))) {
  if (!s.id) continue;
  enMatchers.set(s.id, s.matchers);
  for (const m of s.matchers) { const k = enNorm(m.string); if (!enIds.get(k)?.includes(s.id)) enIds.set(k, [...(enIds.get(k) ?? []), s.id]); }
}
const byText: Record<string, string[]> = {};
const modList: { source: string; text: string }[] = JSON.parse(await readFile(new URL('mods.json', dir), 'utf8')).mods;
const texts = new Set(modList.filter((m) => m.source !== 'normal').map((m) => m.text));
for (const text of texts) {
  // une stat peut tenir sur deux lignes (« …gain an\nadditional… ») : le texte entier d'abord, puis ligne par ligne
  const ids = enIds.get(enNorm(text)) ?? text.split('\n').map((l) => enIds.get(enNorm(l))).flatMap((x) => x ?? [undefined]);
  if (ids.every(Boolean)) byText[text] = [...new Set(ids as string[])];
}
await writeFile(new URL('stats_by_text.json', dir), JSON.stringify({
  source: `textes anglais de https://github.com/Kvan7/Exiled-Exchange-2/tree/${EE2_COMMIT}/renderer/public/data/en (MIT)`,
  stats: byText,
}));
// Texte anglais → texte français au même rang dans EE2 : la forme exacte d'une ligne de mod (« reduced » → « Réduction »,
// « faster » → « plus rapide »), quel que soit le signe gardé par nos données. Si les deux listes diffèrent (« Slowing Potency » :
// 2 textes anglais, 4 français) ou n'ont pas la même marque « negate » à ce rang, le premier texte français qui a la même marque.
const en: Record<string, string> = {};
const craftable = new Set(modList.flatMap((m) => m.text.split('\n').map(enNorm)));
for (const [id, list] of enMatchers) {
  const local = frMatchers.get(id);
  if (!local) continue;
  list.forEach((m, i) => {
    const same = local.length === list.length && !!local[i]!.negate === !!m.negate ? local[i] : local.find((f) => !!f.negate === !!m.negate);
    // Texte changé par le jeu (site de trade, plus haut) : affiché à la place de celui d'EE2, seulement pour les mods de nos données.
    // Ailleurs (joyaux uniques, cartes), le site donne parfois une autre variante de la stat (« lignée de Medved » pour « de Vorana »).
    const fresh = !m.negate && craftable.has(enNorm(m.string)) ? tradeText.get(id) : undefined;
    if (same) en[enNorm(m.string)] ??= (fresh ?? same.string).replace(/\u00a0/g, ' '); // EE2 1.0 : parfois une espace insécable
  });
}
const frFile = new URL('fr.json', langDir);
await writeFile(frFile, JSON.stringify({ ...JSON.parse(await readFile(frFile, 'utf8')), en }));
console.log(`fr.json : ${Object.keys(en).length} textes anglais traduits`);
console.log(`stats_by_text.json : ${Object.keys(byText).length} textes de mods profanés ou d'essence reliés sur ${texts.size}`);

// Enchantements de corruption (Orbe Vaal) et tags des bases qui décident lesquels sont possibles : absents de POE2_HTC,
// repris de RePoE (export des fichiers du jeu). Bases limitées à celles que le client français peut afficher.
const repoe = async (file: string): Promise<Record<string, any>> => JSON.parse(await get(`https://raw.githubusercontent.com/repoe-fork/poe2/${REPOE_COMMIT}/data/${file}`));
const known = new Set(Object.values(bases));
const corrBases: Record<string, { cls: string; tags: string[] }> = {};
const repoeBases = Object.values(await repoe('base_items.json'));
for (const b of repoeBases) {
  if (b.domain === 'item' && b.release_state === 'released' && known.has(b.name)) corrBases[b.name] ??= { cls: b.item_class, tags: b.tags };
}
const repoeMods = Object.entries(await repoe('mods.json'));
const strip = (t: string) => t.replace(/\[(?:[^\]|]*\|)?([^\]]*)\]/g, '$1'); // « [Resistances|Fire Resistance] » → « Fire Resistance »
const enchants = repoeMods.filter(([, m]) => m.domain === 'item' && m.generation_type === 'corrupted').map(([id, m]) => ({
  id,
  text: strip(m.text),
  stats: m.stats.map((s: any) => s.id),
  ranges: m.stats.map((s: any) => [s.min, s.max]),
  spawn: m.spawn_weights.map((w: any) => [w.tag, w.weight]),
}));
await writeFile(new URL('corruption.json', dir), JSON.stringify({
  source: `https://github.com/repoe-fork/poe2/tree/${REPOE_COMMIT}/data (mods.json, base_items.json)`,
  enchants,
  bases: corrBases,
}));
console.log(`corruption.json : ${enchants.length} enchantements, ${Object.keys(corrBases).length} bases`);

// Mods profanés du jeu absents de POE2_HTC (données de juillet) : 72 au 12/11/2026, surtout les mods « Abyss » d'armure (gants,
// casques, armures, boucliers). Ajoutés depuis RePoE aux listes de chaque classe, avec leurs ids de stats ; un mod déjà présent
// (mêmes stats ou même texte) n'est pas doublé. Poids inconnus (INCERTITUDES R7) : 1.
const normText = (t: string) => t.replace(/\(-?\d+(?:\.\d+)?--?\d+(?:\.\d+)?\)|\d+(?:\.\d+)?/g, '#').replace(/\s+/g, '').toLowerCase();
const statKey = (ids: string[]) => [...ids].sort().join(',');
const htcMods = new Map((JSON.parse(await readFile(new URL('mods.json', dir), 'utf8')).mods as any[]).map((m) => [m.id, m]));
const htcClasses: any[] = JSON.parse(await readFile(new URL('base_items.json', dir), 'utf8')).items;
const desecrated = repoeMods.filter(([, m]) => m.domain === 'desecrated' && ['prefix', 'suffix'].includes(m.generation_type));
const desecratedExtra: Record<string, any[]> = {};
const desecratedStats: Record<string, string[]> = {}; // mod de POE2_HTC au même texte mais aux stats absentes ou autres : celles du jeu
const desecratedRemoved: Record<string, string[]> = {}; // mods de POE2_HTC que le jeu n'autorise pas sur la classe
for (const cls of htcClasses) {
  const tags: string[] | undefined = repoeBases.find((b) => b.domain === 'item' && cls.bases.includes(b.name))?.tags;
  if (!tags) continue;
  const pool = cls.pools.desecrated ? [...cls.pools.desecrated.prefixes, ...cls.pools.desecrated.suffixes].map((id: string) => htcMods.get(id)) : [];
  const seen = new Set(pool.flatMap((m: any) => [statKey(byText[m.text] ?? []), normText(m.text)]));
  for (const [key, m] of desecrated) {
    if ((m.spawn_weights.find((w: any) => tags.includes(w.tag))?.weight ?? 0) <= 0) continue;
    const text = strip(m.text).replace(/\(-?\d+(?:\.\d+)?--?\d+(?:\.\d+)?\)/g, '#');
    const stats = m.stats.map((s: any) => s.id);
    if (seen.has(statKey(stats))) continue;
    const twin = pool.find((p: any) => normText(p.text) === normText(text));
    if (twin) { desecratedStats[twin.id] = stats; continue; }
    (desecratedExtra[cls.id] ??= []).push({
      id: `${cls.id}/${key}`, type: m.generation_type, family: m.groups[0] ?? key, families: m.groups, source: 'desecrated', tags: m.implicit_tags, text,
      tiers: [{ name: m.name, ilvl: m.required_level, weight: 1, ranges: m.stats.map((s: any) => [s.min, s.max]), stats }],
    });
  }
  // 1.0.0 : POE2_HTC (pages de poe2db) garde sur les Pavois la parade (passée aux Targes) et la recharge du bouclier d'énergie, que les
  // fichiers du jeu n'y autorisent plus. Retirés de la liste de la classe ; seulement les mods dont on connaît les stats.
  const allowed = new Set(desecrated.filter(([, m]) => (m.spawn_weights.find((w: any) => tags.includes(w.tag))?.weight ?? 0) > 0).map(([, m]) => statKey(m.stats.map((s: any) => s.id))));
  const removed = pool.filter((p: any) => { const s = desecratedStats[p.id] ?? byText[p.text]; return s?.length && !allowed.has(statKey(s)); }).map((p: any) => p.id);
  if (removed.length) desecratedRemoved[cls.id] = removed;
}
await writeFile(new URL('desecrated_extra.json', dir), JSON.stringify({
  source: `https://github.com/repoe-fork/poe2/tree/${REPOE_COMMIT}/data (mods.json)`, classes: desecratedExtra, stats: desecratedStats, removed: desecratedRemoved,
}));
console.log(`desecrated_extra.json : ${Object.values(desecratedExtra).flat().length} mods profanés ajoutés, ${Object.keys(desecratedStats).length} aux stats corrigées, ${Object.values(desecratedRemoved).flat().length} retirés`);
await writeFile(new URL('icons.json', dir), JSON.stringify({
  source: `https://github.com/Kvan7/Exiled-Exchange-2/tree/${EE2_COMMIT}/renderer/public/data/fr/items.ndjson (MIT ; images © GGG)`, ...icons,
}));
console.log(`icons.json : ${Object.keys(icons.bases).length} bases, ${Object.keys(icons.uniques).length} uniques`);
// Suivi de build : ids du jeu attendus par les fichiers .build du planificateur (passifs, gemmes, ascendances).
const tree = await repoe('passive_skill_trees/Default.json');
const passives = Object.fromEntries(Object.values(tree.passives as Record<string, any>).map((p) => [String(p.hash), p.id]));
const buildGems = Object.fromEntries(Object.entries(await repoe('skill_gems.json')).map(([id, g]) => [id, { en: g.base_item.display_name, type: g.gem_type }]));
const ascendancies = Object.fromEntries(Object.entries(await repoe('ascendancies.json')).filter(([, a]) => !a.name.startsWith('[DNT')).map(([id, a]) => [a.name, id]));
await writeFile(new URL('build.json', dir), JSON.stringify({
  source: `https://github.com/repoe-fork/poe2/tree/${REPOE_COMMIT}/data (passive_skill_trees/Default.json, skill_gems.json, ascendancies.json)`,
  passives, gems: buildGems, ascendancies,
}));
console.log(`build.json : ${Object.keys(passives).length} passifs, ${Object.keys(buildGems).length} gemmes, ${Object.keys(ascendancies).length} ascendances`);
// Version du jeu de ces données : l'overlay la compare à celle que RePoE publie (src/main/update.ts, gamePatch) pour signaler un patch.
const game = (await get(`https://raw.githubusercontent.com/repoe-fork/poe2/${REPOE_COMMIT}/exported-version.txt`)).trim();
await writeFile(new URL('version.json', dir), JSON.stringify({ game, source: `repoe-fork/poe2 ${REPOE_COMMIT}` }));
console.log(`version.json : jeu ${game}`);

// La licence MIT exige de garder sa mention complète avec les données reprises.
await writeFile(new URL('LICENSE-ExiledExchange2.txt', langDir), await get(`${ee2}/LICENSE`));
console.log(`fr.json : ${Object.keys(bases).length} bases, ${Object.keys(stats).length} textes de stats`);
