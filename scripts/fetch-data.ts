// Télécharge les données de crafting d'un patch depuis POE2_HTC (AGPL-3.0, poids poe2db « DropChance »),
// et les textes du client français depuis Exiled Exchange 2 (MIT).
// Usage : node scripts/fetch-data.ts [patch]   (par défaut 1.0.0 ; 0.5.0 reste figé pour les tests)
import { mkdir, readFile, writeFile } from 'node:fs/promises';

// Versions figées : les sources changent sans changer de numéro de patch (0.5.0/mods.json a changé 16 fois).
// Pour passer à des données plus récentes : remplacer le commit, relancer, relire le diff git, relancer les tests.
// essences_extra.json (écrit à part, depuis poe2db 0.5, repris pour la 1.0.0) complète les essences de ce commit : à revoir si on le change (INCERTITUDES D3).
const HTC_COMMIT = 'c2dd71e7b6ecc3d68965b5f5c84641f0348d3b33'; // Dboire9/POE2_HTC, branche beta, 24/12/2026 (jeu 1.0.1, poids toujours en partie estimés)
const EE2_COMMIT = '153d8ecf23a97d9e053d5af62962456b66f603e9'; // Kvan7/Exiled-Exchange-2, 17/12/2026 (données 1.0)
const REPOE_COMMIT = 'a81cb43314612d1f577f0ad08f413cc8a6f92f64'; // repoe-fork/poe2, 24/12/2026 (« Export 1.0.1.2.2 »)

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
  if (file === 'mods.json') for (const mod of Object.values(json.mods) as any[]) for (const t of mod.tiers) {
    // Poids que poe2db ne donne pas et que POE2_HTC prend depuis le 24/12/2026 à Craft of Exile : pas repris (CLAUDE.md, règle 2 ;
    // INCERTITUDES D5), ils restent inconnus. La Vitesse d'incantation en part aussi (« patch-notes » = chiffre de CoE × 1,25).
    if (t.weightSource === 'craft-of-exile' || (t.weightSource?.startsWith('patch-notes') && mod.id.endsWith('/IncreasedCastSpeed'))) {
      t.weight = 1;
      t.weightSource = 'placeholder:craft-of-exile';
    }
    t.name = t.name?.replace(/, tier \d+$/, ''); // ajouté par POE2_HTC aux mods de rune : absent du texte du jeu
  }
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
  x.name = x.name?.replace(/\s+/g, ' ').trim(); // 27 noms d'EE2 finissent par une espace (« Noyau d'âme de Tacati… ») : jamais retrouvés sinon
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
    if (/^(explicit|fractured|desecrated|crafted)\./.test(t) && !trade[s.id]?.includes(t)) (trade[s.id] ??= []).push(t);
  }
}
// shortcut: EE2 1.0 ne marque plus « plus rapide » comme valeur négative, alors que nos données ont -30 à -20 pour « faster Curse
// Activation » (rune des gants) ; marque remise à la main. Le test « toute valeur négative… » signale tout autre cas.
negated.add("L'Activation des Malédictions est #% plus rapide");
// Textes changés par le jeu après les données d'EE2 (0.5.5.9 : « d'Augmentation du Taux de Régénération de Mana » devenu
// « …de Taux… ») : relevés sur le site d'échange jusqu'au 13/12/2026, figés dans fr-site.json (GGG n'autorise pas son API aux outils
// tiers). Seulement les textes nouveaux : un texte déjà connu garde ses stats.
// shortcut: textes positifs seulement, plus de nouveau relevé ; si le jeu en change d'autres, les prendre dans RePoE (data/French).
const langDir = new URL('../data/lang/', import.meta.url);
let tradeAdded = 0;
const tradeText = new Map<string, string>(); // stat → son nouveau texte, pour l'affichage (plus bas, `en`)
for (const [text, id] of Object.entries(JSON.parse(await readFile(new URL('fr-site.json', langDir), 'utf8')).texts as Record<string, string>)) {
  if (stats[text]) continue;
  stats[text] = [id];
  if (!tradeText.has(id)) tradeText.set(id, text);
  tradeAdded++;
}
await mkdir(langDir, { recursive: true });
await writeFile(new URL('fr.json', langDir), JSON.stringify({
  source: `https://github.com/Kvan7/Exiled-Exchange-2/tree/${EE2_COMMIT}/renderer/public/data/fr (MIT, voir LICENSE-ExiledExchange2.txt) ; `
    + `${tradeAdded} textes de fr-site.json`,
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
    if (same) en[enNorm(m.string)] ??= (fresh ?? same.string).replace(/\u00a0/g, ' ').replace(/\\'/g, "'").replace(/ {2,}/g, ' '); // EE2 1.0 : parfois une espace insécable, « l\' », deux espaces
  });
}
// EE2 range les variantes d'une même stat dans un ordre différent en anglais et en français : « même rang » donne alors un autre nom
// (« Arc » → « Orage », « Allocates Bounty Hunter » → « Chair augmentée » ; vu le 22/12/2026, onglet Build). Les fichiers du jeu (RePoE,
// anglais et français) font foi : textes reliés par stat et condition, noms de gemmes et de passifs par identifiant.
// Pas pour les mods de craft : leur texte est vérifié sur de vrais objets, et une même phrase anglaise y couvre plusieurs stats.
const repoe = async (file: string): Promise<Record<string, any>> => JSON.parse(await get(`https://raw.githubusercontent.com/repoe-fork/poe2/${REPOE_COMMIT}/data/${file}`));
const strip = (t: string) => t.replace(/\[(?:[^\]|]*\|)?([^\]]*)\]/g, '$1'); // « [Resistances|Fire Resistance] » → « Fire Resistance »
// Mod d'essence trop récent pour EE2 (essence Sanguar, 1.0.1) : ids de stats et texte français des fichiers du jeu, même texte anglais.
const [modsEn, modsFr] = [await repoe('mods.json'), await repoe('French/mods.json')];
const plainMod = (t: string) => strip(t).replace(/\u00a0/g, ' ').replace(/[+-]?\(-?[\d.]+--?[\d.]+\)|\d+(?:\.\d+)?/g, '#');
const byGameText = new Map(Object.entries(modsEn).filter(([, m]) => m.text && m.stats.length).map(([k, m]) => [plainMod(m.text), k]));
for (const text of texts) {
  const key = !byText[text] && byGameText.get(text);
  if (!key) continue;
  const ids: string[] = modsEn[key].stats.map((x: any) => x.id), fr = plainMod(modsFr[key]?.text ?? '');
  byText[text] = ids;
  if (fr && !stats[fr]) stats[fr] = ids;
  if (fr) en[text] ??= fr;
  console.log(`relié par les fichiers du jeu : ${fr.replace(/\n/g, ' / ')}`);
}
await writeFile(new URL('stats_by_text.json', dir), JSON.stringify({
  source: `textes anglais de https://github.com/Kvan7/Exiled-Exchange-2/tree/${EE2_COMMIT}/renderer/public/data/en (MIT)`,
  stats: byText,
}));
const gameText = (t: string) => enNorm(strip(t).replace(/\u00a0/g, ' ').replace(/\{\d+[^}]*\}/g, '#'));
const holes = (t: string) => [...t.matchAll(/\{(\d+)/g)].map((m) => m[1]).join();
const [descEn, descFr] = (await Promise.all(['', 'French/'].map((d) => repoe(`${d}stat_translations/stat_descriptions.json`)))) as [any[], any[]];
const gameFr = new Map<string, Set<string>>();
descEn.forEach((e, i) => {
  if (e.ids.join() !== descFr[i]?.ids.join()) return;
  for (const x of e.English ?? []) {
    const f = descFr[i].French?.find((y: any) => JSON.stringify(y.condition) === JSON.stringify(x.condition));
    if (f && holes(f.string) === holes(x.string)) gameFr.set(gameText(x.string), (gameFr.get(gameText(x.string)) ?? new Set()).add(gameText(f.string)));
  }
});
const pairNames = (a: Record<string, any>, b: Record<string, any>, name: (x: any) => string | undefined) => {
  const out: Record<string, string> = {};
  for (const k of Object.keys(a)) { const e = name(a[k]), f = b[k] && name(b[k]); if (e && f) out[e] ??= f.trim(); }
  return out;
};
const [gemEn, gemFr, treeEn, treeFr] = await Promise.all(['skill_gems.json', 'French/skill_gems.json', 'passive_skill_trees/Default.json', 'French/passive_skill_trees/Default.json'].map(repoe));
const gameGems = pairNames(gemEn!, gemFr!, (g) => g.base_item?.display_name);
const passiveNames = pairNames(treeEn!.passives, treeFr!.passives, (p) => p.name);
for (const [k, fr] of Object.entries(gameGems)) if (!gems[k] || gems[k] === k) gems[k] = fr; // noms restés en anglais dans EE2
// « Legacy of X » : pas de liste appariée dans RePoE ; les 14 noms français d'EE2, remis en face du bon mot anglais
const LEGACY: Record<string, string> = {
  Gold: 'Or', Jade: 'Jade', Ruby: 'Rubis', Topaz: 'Topaze', Basalt: 'Basalte', Silver: 'Argent', Bismuth: 'Bismuth', Diamond: 'Diamant',
  Granite: 'Granite', Sulphur: 'Soufre', Amethyst: 'Améthyste', Sapphire: 'Saphir', Stibnite: 'Stibnite', Quicksilver: 'Vif-argent',
};
// Plusieurs stats partagent ce texte anglais ; à ce rang, EE2 donne celui des cartes (« trouvés »). Le jeu écrit « cédés » sur l'équipement.
en['#% increased Rarity of Items found'] = "#% d'Augmentation de la Rareté des Objets cédés";
let fixed = 0;
for (const k of Object.keys(en)) {
  if (craftable.has(k)) continue;
  let m, fr: string | undefined;
  if ((m = k.match(/^# to Level of all (.+) Skills$/)) && gems[m[1]!]) fr = `# au Niveau de toutes les Aptitudes de ${gems[m[1]!]}`;
  else if ((m = k.match(/^Allocates (.+)$/)) && passiveNames[m[1]!]) fr = `Attribue ${passiveNames[m[1]!]}`;
  else if ((m = k.match(/^Legacy of (.+)$/)) && LEGACY[m[1]!]) fr = `Héritage de ${LEGACY[m[1]!]}`;
  else if ((m = k.match(/^Passives in Radius of (.+) can be Allocated\nwithout being connected to your tree$/)) && passiveNames[m[1]!]) {
    fr = `Les Talents situés dans le Rayon de ${passiveNames[m[1]!]} peuvent être Attribués sans être connectés à votre Arbre des Talents`;
  } else {
    const all = gameFr.get(k);
    if (all?.size === 1 && !all.has(gameText(en[k]!))) fr = [...all][0];
    // aptitude sans gemme (« Summon Spectre », « Tamed Companion ») : rang EE2 non fiable, on garde l'anglais, marqué « non traduit »
    else if (/^# to Level of all (Summon Spectre|Tamed Companion) Skills$/.test(k)) { delete en[k]; fixed++; }
  }
  if (fr && fr !== en[k]) { en[k] = fr; fixed++; }
}
console.log(`fr.json : ${fixed} textes corrigés d'après les fichiers du jeu`);
// Bases de craft sans nom français dans EE2 : celui des fichiers du jeu. Un nom déjà pris par une autre base (« Arc de protecteur »)
// reste à celle d'EE2 : toutes ces paires sont de la même classe, donc les mêmes mods.
const [basesEn, basesFr] = [await repoe('base_items.json'), await repoe('French/base_items.json')];
const craftList = (JSON.parse(await readFile(new URL('base_items.json', dir), 'utf8')).items as { bases: string[] }[]).flatMap((c) => c.bases);
const craftBases = new Set(craftList.filter((b) => craftList.indexOf(b) === craftList.lastIndexOf(b))); // « Energy Blade » : dans deux classes, on ne saurait pas laquelle lire
let basesAdded = 0;
for (const [id, b] of Object.entries(basesEn)) {
  const name = basesFr[id]?.name?.replace(/\s+/g, ' ').trim();
  if (b.release_state !== 'released' || !craftBases.has(b.name) || !name || name === b.name || bases[name] || Object.values(bases).includes(b.name)) continue;
  bases[name] = b.name;
  basesAdded++;
}
console.log(`fr.json : ${basesAdded} noms de bases ajoutés d'après les fichiers du jeu`);
const frFile = new URL('fr.json', langDir);
await writeFile(frFile, JSON.stringify({ ...JSON.parse(await readFile(frFile, 'utf8')), bases, gems, stats, en }));
console.log(`fr.json : ${Object.keys(en).length} textes anglais traduits`);
console.log(`stats_by_text.json : ${Object.keys(byText).length} textes de mods profanés ou d'essence reliés sur ${texts.size}`);

// Enchantements de corruption (Orbe Vaal) et tags des bases qui décident lesquels sont possibles : absents de POE2_HTC,
// repris de RePoE (export des fichiers du jeu). Bases limitées à celles que le client français peut afficher.
const known = new Set(Object.values(bases));
const corrBases: Record<string, { cls: string; tags: string[] }> = {};
const repoeBases = Object.values(basesEn);
for (const b of repoeBases) {
  if (b.domain === 'item' && b.release_state === 'released' && known.has(b.name)) corrBases[b.name] ??= { cls: b.item_class, tags: b.tags };
}
const repoeMods = Object.entries(modsEn);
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
