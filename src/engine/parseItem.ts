import type { Item, Mod, PatchData, Tier } from './types.ts';

/**
 * Table de langue (data/lang/<code>.json) : nom de base local → nom anglais, texte de stat local → ids de stats du jeu,
 * negated : textes qui portent une valeur négative (« #% de Réduction du prérequis d'Attributs ») ;
 * en : texte anglais d'EE2 (nombres et « + » de tête remplacés par « # ») → texte local au même rang.
 */
/** gems, uniques : nom anglais → nom français (suivi de build). trade : id de stat du jeu → ids de mod du site d'échange. */
export interface Lang { bases: Record<string, string>; stats: Record<string, string[]>; negated?: string[]; en?: Record<string, string>; gems?: Record<string, string>; uniques?: Record<string, string>; trade?: Record<string, string[]> }
export const enNorm = (t: string) => t.replace(/^\+(?=[#\d])/, '').replace(/\d+(?:\.\d+)?/g, '#'); // comme scripts/fetch-data.ts

/**
 * Texte d'un mod dans la langue du client (ex. « # de Vie maximale ») ; texte anglais des données à défaut.
 * Avec `data`, une stat sans texte local prend celui de sa jumelle au même texte anglais (Bouclier d'énergie local / global).
 * Valeur négative (« #% reduced Attribute Requirements » : -35 dans nos données) : le texte du jeu pour une valeur négative
 * (« #% de Réduction… », marque « negate » d'EE2), pas « Augmentation ».
 */
export function labeler(lang: Lang, data?: PatchData): (mod: Pick<Mod, 'text'> & { tiers: (Pick<Tier, 'stats'> & Partial<Pick<Tier, 'ranges'>>)[] }) => string {
  const negated = new Set(lang.negated);
  const byStat = new Map<string, string>();
  const reduced = new Map<string, string>();
  for (const [text, ids] of Object.entries(lang.stats)) {
    const map = negated.has(text) ? reduced : byStat;
    for (const id of ids) if (!map.has(id)) map.set(id, text);
  }
  const own = (id: string, neg: boolean) => (neg && reduced.get(id)) || byStat.get(id) || reduced.get(id);
  const text = (id: string, neg: boolean) => own(id, neg) ?? (data && sameText(data).get(id)?.map((p) => own(p, neg)).find(Boolean));
  return (mod) => {
    // D'abord le texte anglais du mod traduit ligne à ligne : la forme exacte du jeu (« reduced », « faster »), même quand nos données
    // gardent la valeur affichée (positive) au lieu de la valeur de la stat (négative), comme 30 mods profanés ou d'essence.
    const lines = mod.text.split('\n').map((l) => lang.en?.[enNorm(l)]);
    if (lines.every(Boolean)) return lines.join(' / ');
    const { stats, ranges } = mod.tiers[0]!;
    const neg = (k: number) => ranges?.length === stats.length && ranges[k]!.every((x) => x < 0);
    return [...new Set(stats.map((id, k) => text(id, neg(k))).filter(Boolean))].join(' / ') || mod.text;
  };
}

/** Plage de chaque valeur d'un mod sur ces paliers : [plus bas, plus haut]. */
export const rangesOf = (tiers: Pick<Tier, 'ranges'>[]): number[][] =>
  tiers[0]!.ranges.map((_, k) => [Math.min(...tiers.flatMap((t) => t.ranges[k] ?? [])), Math.max(...tiers.flatMap((t) => t.ranges[k] ?? []))]);

/**
 * Chaque « # » d'un texte de mod remplacé par sa plage (« 10–189 de Vie maximale »), dans l'ordre (le même que nos données,
 * vérifié sur les mods à plusieurs valeurs le 11/11/2026). Valeur négative écrite sans signe : le texte (labeler) dit déjà « Réduction ».
 * Texte inchangé si le nombre de « # » et de plages diffère, ou si une valeur change de signe d'un palier à l'autre (`all` : tous
 * les paliers du mod, dont le texte a été choisi) : un seul mod de rune, « Leech Life #% faster » positif puis négatif.
 */
export function fillRanges(text: string, ranges: number[][], all = ranges): string {
  if ((text.match(/#/g)?.length ?? 0) !== ranges.length || ranges.flat().some((x) => !Number.isFinite(x))) return text;
  if (all.some(([a, b]) => a! < 0 !== b! < 0)) return text;
  const num = (x: number) => String(Math.abs(x)).replace('.', ',');
  let k = 0;
  return text.replace(/#/g, () => {
    const [a, b] = ranges[k++]!.map(Math.abs).sort((x, y) => x - y);
    return a === b ? num(a!) : `${num(a!)}–${num(b!)}`;
  });
}

/**
 * Texte anglais d'un mod avec ses valeurs, dans l'ordre de nos données. Le texte vient du plus bas palier : une valeur fixe
 * à ce palier y est écrite en clair (« Adds 1 to # Lightning Damage ») ; on remplace alors chaque nombre, pas seulement les « # ».
 */
export function modText(mod: Mod, values: string[]): string {
  const slots = (mod.text.match(/#/g)?.length ?? 0) === values.length ? /#/g : /#|\d+(?:\.\d+)?/g;
  let k = 0;
  return mod.text.replace(slots, (t) => values[k++] ?? t);
}

export interface ParsedItem extends Item {
  baseName: string; // nom anglais de la base
  warnings: string[]; // écarts entre l'objet en jeu et nos données (signe d'un changement de patch)
  english: string; // l'objet réécrit en anglais (copie avancée) : l'import de Craft of Exile ne lit pas le français
  paliers: Record<string, number>; // palier de chaque mod tel que le jeu l'affiche (« Palier : 2 ») ; absent pour un mod d'essence sans palier
  shown: Record<string, string>; // lignes de chaque mod telles qu'en jeu, avec leurs valeurs (« +156(128-159) à l'Armure »)
}

// shortcut: libellés du client français seulement ; ajouter ceux de l'anglais si un joueur l'utilise.
const RARITY: Record<string, ParsedItem['rarity'] | 'unique'> = { Normal: 'normal', Magique: 'magic', Rare: 'rare', Unique: 'unique' };
// « Fissuré », « Profané » devant le côté : chaînes ModDescriptionLineFractured/Desecrated du jeu (relevées par Exiled Exchange 2) ;
// « { Profané Suffixe : « de la Chronomancie » (Palier : 1) } » vu sur un objet réel le 11/11/2026.
// « Artisanat » (CRAFTED_MODIFIER d'EE2, « Crafted » en anglais) : mod ordinaire posé par artisanat, lu comme un autre (INCERTITUDES R21).
const MOD_HEADER = /^\{\s*((?:(?:Fissuré|Profané|Artisanat)\s+)*)(Préfixe|Suffixe)\s*:\s*«\s*(.+?)\s*»(?:\s*\(Palier\s*:\s*(\d+)\))?/;
// Marques anglaises en fin de ligne de stat, gardées par le client français comme « (augmented) » (exemples d'Exiled Exchange 2).
const FRACTURED = / \(fractured\)$/;
// « Peut générer des modificateurs de Chronomancie (rune) » : stat warping_rune_add_item_tag_N d'une rune sertie. Elle ajoute un tag
// à l'objet, donc ces mods entrent dans ses tirages. N → nos ids « <classe>/Rune_<type>_… » (textes anglais d'EE2 : « Can roll Chronomancy modifiers »).
const RUNE_TAGS: Record<string, string> = {
  warping_rune_add_item_tag_1: 'chronomancy', warping_rune_add_item_tag_2: 'soul', warping_rune_add_item_tag_3: 'berserking',
  warping_rune_add_item_tag_4: 'marksman', warping_rune_add_item_tag_5: 'decay', warping_rune_add_item_tag_6: 'destruction',
};
// une valeur, avec sa plage éventuelle : « +156(128-159) », « 4 », « -10(-15--5) »
const VALUE = /[+-]?\d+(?:\.\d+)?(?:\((-?\d+(?:\.\d+)?)-(-?\d+(?:\.\d+)?)\))?/g;
// ItemPopupMirrored / Sanctified / Unmodifiable du jeu (textes français d'EE2) : « Mirrored copies cannot be modified » (poe2db)
const LOCKS = ['Reflété', 'Sanctifié', 'Non modifiable'];
const ILVL = /^Niveau de l['’]objet\s*:/;

// Stats affichées avec le même texte anglais (Bouclier d'énergie local ou global…) : les textes français d'Exiled Exchange 2
// n'en relient qu'une, l'autre serait introuvable. Groupes tirés de nos données : mods à une seule stat et une seule ligne.
const sameTextCache = new WeakMap<PatchData, Map<string, string[]>>();
function sameText(data: PatchData): Map<string, string[]> {
  let eq = sameTextCache.get(data);
  if (eq) return eq;
  const byText = new Map<string, Set<string>>();
  for (const m of data.mods.values()) {
    const stats = [...new Set(m.tiers.flatMap((t) => t.stats))];
    if (stats.length === 1 && !m.text.includes('\n')) (byText.get(m.text) ?? byText.set(m.text, new Set()).get(m.text)!).add(stats[0]!);
  }
  eq = new Map();
  for (const ids of byText.values()) for (const id of ids) eq.set(id, [...new Set([...(eq.get(id) ?? [id]), ...ids])]);
  sameTextCache.set(data, eq);
  return eq;
}

/**
 * Lit le texte d'un objet copié en jeu avec Ctrl+Alt+C (copie avancée : préfixe/suffixe, nom d'affixe, palier).
 * Chaque mod est retrouvé par ses stats (texte local → id de stat du jeu), son côté et son palier.
 * Lève une erreur claire si quelque chose n'est pas reconnu : mieux vaut rien qu'un chiffre faux.
 */
export function parseItem(text: string, data: PatchData, lang: Lang): ParsedItem {
  const lines = text.replace(/\r/g, '').split('\n').map((l) => l.trim());

  const r = lines.findIndex((l) => /^Rareté\s*:/.test(l));
  if (r < 0) throw new Error("ce texte n'est pas un objet copié en jeu (pas de ligne « Rareté »)");
  const rarity = RARITY[lines[r]!.replace(/^Rareté\s*:\s*/, '')];
  if (!rarity) throw new Error(`rareté inconnue : ${lines[r]}`);
  if (rarity === 'unique') throw new Error('objet unique : ses mods sont fixes, rien à calculer');
  // un rare non identifié n'a pas de nom : la ligne après la base est déjà le séparateur
  if (lines.includes('Non identifié') || (rarity === 'rare' && lines[r + 2] === '--------')) throw new Error('objet non identifié : ses mods sont cachés, rien à calculer');

  const ilvlLine = lines.find((l) => ILVL.test(l));
  if (!ilvlLine) throw new Error("niveau de l'objet introuvable");
  const ilvl = Number(ilvlLine.split(':')[1]);

  // Mods explicites : un en-tête « { Préfixe : « nom » (Palier : n) … } » puis ses lignes de stats.
  const parsed: { side: 'prefix' | 'suffix'; name: string; tier?: number; fractured: boolean; desecrated: boolean; crafted: boolean; lines: string[] }[] = [];
  let current: (typeof parsed)[number] | null = null;
  for (const l of lines.slice(r)) {
    const h = MOD_HEADER.exec(l);
    // « Préfixe profané » : chaîne ItemDisplayVeiledPrefix du jeu (Exiled Exchange 2) ; un mod caché fausserait les places libres
    if (/^\{?\s*(Préfixe|Suffixe) profané\s*\}?$/.test(l)) throw new Error("mod profané pas encore révélé : révèle-le, puis recopie l'objet");
    if (l.endsWith(' (desecrated)')) throw new Error(`mod profané pas encore pris en charge : « ${l} »`);
    if (h) parsed.push((current = { side: h[2] === 'Préfixe' ? 'prefix' : 'suffix', name: h[3]!, tier: h[4] ? Number(h[4]) : undefined, fractured: h[1]!.includes('Fissuré'), desecrated: h[1]!.includes('Profané'), crafted: h[1]!.includes('Artisanat'), lines: [] }));
    // préfixe/suffixe d'une autre forme (profané, fissuré…) : l'ignorer fausserait les places libres
    else if (l.startsWith('{') && /Préfixe|Suffixe/.test(l)) throw new Error(`mod pas encore pris en charge : « ${l} »`);
    else if (l.startsWith('{') || l.startsWith('--------') || l === '') current = null; // implicites, enchantements…
    else if (current && !l.startsWith('(')) { // « (…) » = texte d'aide du jeu
      if (FRACTURED.test(l)) current.fractured = true;
      current.lines.push(l.replace(FRACTURED, ''));
    }
  }
  // « Objet fissuré » (ItemPopupFracturedItem) sans mod marqué : on ne saurait pas lequel aucune orbe ne retire.
  if (lines.includes('Objet fissuré') && !parsed.some((p) => p.fractured)) throw new Error("objet fissuré, mais la copie n'indique pas quel mod l'est");
  if (rarity !== 'normal' && parsed.length === 0) throw new Error('aucun mod lu : copie avec Ctrl+Alt+C (copie avancée), pas Ctrl+C');

  // Base : 2e ligne du nom pour un rare ; pour un magique, le nom moins les noms d'affixes.
  let local = rarity === 'rare' ? lines[r + 2]! : lines[r + 1]!;
  if (rarity === 'magic') for (const p of parsed) local = local.replace(p.name, '');
  local = local.replace(/\s+/g, ' ').trim();
  // « … supérieures » (qualité), « Exceptionnel … » : ITEM_SUPERIOR et ITEM_EXCEPTIONAL d'Exiled Exchange 2
  const baseName = lang.bases[local] ?? lang.bases[local.replace(/ supérieure?s?$/, '').replace(/^Exceptionnel(?:le)?s? /, '')];
  if (!baseName) throw new Error(`base inconnue : « ${local} »`);
  const cls = data.classes.find((c) => c.bases.includes(baseName));
  if (!cls) throw new Error(`base hors des données de crafting : ${baseName}`);

  const warnings: string[] = [];
  const levels: Record<string, number> = {};
  const paliers: Record<string, number> = {};
  const modLines: string[] = [];
  const gameLines: Record<string, string> = {};
  const statsOf = (m: Mod) => new Set(m.tiers.flatMap((t) => t.stats));
  const modIds = parsed.map((p) => {
    // Valeurs lues (« 20(18-22) », ou « 15 » pour une valeur fixe) et leur plage. Si le texte n'est pas reconnu avec tous les
    // nombres remplacés, seuls ceux qui ont une plage sont des valeurs (« conserver 40% de Gloire » : 40 fait partie du texte).
    const read: { text: string; range: number[] }[] = [];
    // « + » gardé en milieu de texte par 8 textes d'EE2 (« ont +# Charges d'utilisation »)
    const stat = (t: string) => lang.stats[t] ?? data.leagueStats?.[t];
    const whole = (l: string) => stat(l.replace(VALUE, '#')) ?? stat(l.replace(VALUE, (v) => (v.startsWith('+') ? '+#' : '#')));
    // une phrase du jeu peut tenir sur deux lignes (« …de chances de gagner une » / « Infusion élémentaire supplémentaire… »)
    const phrases: string[] = [];
    for (let i = 0; i < p.lines.length; i++) {
      const two = `${p.lines[i]}\n${p.lines[i + 1]}`;
      phrases.push(i + 1 < p.lines.length && !whole(p.lines[i]!) && whole(two) ? (i++, two) : p.lines[i]!);
    }
    const ids = phrases.map((l) => {
      let values = [...l.matchAll(VALUE)];
      let found = whole(l);
      if (!found) {
        values = values.filter((v) => v[1] !== undefined);
        found = stat(l.replace(VALUE, (v, low) => (low === undefined ? v : '#')));
      }
      if (!found) throw new Error(`ligne de stat non reconnue : « ${l} »`);
      read.push(...values.map((v) => ({ text: v[0].replace(/^\+/, ''), range: v[1] ? [Number(v[1]), Number(v[2])] : [Number(v[0]), Number(v[0])] })));
      return [...new Set(found.flatMap((id) => sameText(data).get(id) ?? [id]))];
    });
    // Valeurs du jeu rangées dans l'ordre des plages d'un palier de nos données, ou undefined si les plages diffèrent.
    // Le jeu n'affiche pas toujours les lignes dans l'ordre de nos données (« du Foyer » : Mana avant Rayonnement lumineux).
    // shortcut: deux lignes de même plage (Vie et Mana 19-189) peuvent échanger leurs valeurs ; le palier reste juste.
    const match = (m: Mod, tier: Tier | undefined) => {
      if (!tier) return undefined;
      // palier sans plage (mods profanés « +1 to Level of all Skills ») : la valeur est écrite dans le texte anglais
      if (!tier.ranges.length) return read.map((v) => v.text).join() === (m.text.match(/\d+(?:\.\d+)?/g) ?? []).join() ? [] : undefined;
      // « Charge un Carreau supplémentaire » : la valeur 1 est dans la phrase
      if (!read.length && tier.ranges.length === 1 && tier.ranges[0]![0]! <= 1 && tier.ranges[0]![1]! >= 1) return ['1'];
      const left = [...read];
      const vals = tier.ranges.map(([a, b]) => {
        // nos données gardent « reduced » en négatif (-25 à -23), le jeu l'affiche en positif (« 24(23-25)% de Réduction »)
        const k = left.findIndex(({ range: [x, y] }) => (x === a && y === b) || (x === -b! && y === -a!));
        return k < 0 ? undefined : left.splice(k, 1)[0]!.text;
      });
      // valeur fixe que le texte du mod ne montre pas (« Rareté des Monstres d'Expédition » des tablettes : 15-25, et 20 caché)
      const hidden = vals.length > (m.text.match(/#/g)?.length ?? 0) ? vals.filter((v, k) => v === undefined && tier.ranges[k]![0] === tier.ranges[k]![1]).length : 0;
      return !left.length && read.length === vals.length - hidden && vals.filter((v) => v === undefined).length === hidden ? (vals.filter((v) => v !== undefined) as string[]) : undefined;
    };
    // Sans palier (mod propre à une essence : « of the Essence », sans « Tier », dans les exemples d'EE2) : le palier aux plages du jeu.
    const tierOf = (m: Mod) => (p.tier ? m.tiers[m.tiers.length - p.tier] : m.tiers.length === 1 ? m.tiers[0] : m.tiers.find((t) => match(m, t)));
    const own = (sources: Mod['source'][]) => [...data.mods.values()].filter((m) => m.id.startsWith(`${cls.id}/`) && m.type === p.side && sources.includes(m.source));
    // Mods ordinaires : la liste de la classe, pas l'id (ceux des bâtons d'un élément portent l'id « Staves/ »).
    const normal = cls.pools.normal[p.side === 'prefix' ? 'prefixes' : 'suffixes'].map((id) => data.mods.get(id)!);
    // Profané : un mod normal, un mod profané de la classe, ou un mod permis par une rune (hors des tirages des orbes).
    const candidates = !p.tier ? own(['essence', 'perfect_essence'])
      : p.desecrated ? [...new Set([...normal, ...own(['normal', 'desecrated'])])]
      : normal;
    // le mod du bon côté qui porte toutes ces stats ; à égalité, celui qui en porte le moins (mod simple > hybride)
    const carrying = (ms: Mod[]) => ms.filter((m) => ids.every((alts) => alts.some((i) => statsOf(m).has(i)))).sort((a, b) => statsOf(a).size - statsOf(b).size);
    let sized = carrying(candidates);
    if (!sized.length && p.tier) sized = carrying(own(['normal'])); // mod d'une rune sertie, posé par une orbe (R18)
    // mod « de Sang » (Fiole de sang, ligue de la 1.0) : hors des tirages, essayé en dernier
    if (!sized.length) sized = carrying(own(['conquerors']));
    if (sized.length === 0) throw new Error(`mod introuvable dans ${cls.id} : « ${p.name} »`);
    let fits = sized.filter((m) => statsOf(m).size === statsOf(sized[0]!).size);
    // Encore à égalité (même texte, ex. mod profané et mod normal) : celui dont ce palier a les plages affichées par le jeu.
    if (fits.length > 1) fits = fits.filter((m) => match(m, tierOf(m)));
    // Variantes identiques (même texte, côté, famille et plages : deux seigneurs pour un même mod profané) : mêmes chances.
    if (fits.length > 1 && fits.every((m) => m.text === fits[0]!.text && m.family === fits[0]!.family)) fits = fits.slice(0, 1);
    if (fits.length !== 1) throw new Error(`mod ambigu « ${p.name} » : ${sized.filter((m) => statsOf(m).size === statsOf(sized[0]!).size).map((m) => m.id).join(' ou ')}`);
    const mod = fits[0]!;

    const tier = tierOf(mod);
    if (!tier) throw new Error(`palier ${p.tier ?? '(aucun lu)'} inexistant pour ${mod.id} (${mod.tiers.length} paliers dans nos données)`);
    const vals = match(mod, tier);
    if (!vals) warnings.push(`« ${p.name} » palier ${p.tier ?? '(aucun lu)'} : le jeu affiche ${JSON.stringify(read.map((v) => v.range))}, nos données ${JSON.stringify(tier.ranges)}`);
    levels[mod.id] = tier.ilvl;
    gameLines[mod.id] = p.lines.join(' / ');
    if (p.tier) paliers[mod.id] = p.tier;
    // Valeurs du jeu, sinon le bas du palier de nos données (Craft of Exile en déduit le palier).
    // shortcut: le texte anglais vient de nos données ; un mod affiché « réduit » au lieu d'« augmenté » peut être mal relu par CoE.
    const shown = vals ?? tier.ranges.map(([a, b]) => `${a}(${a}-${b})`);
    // Mod fissuré : marque « (fractured) » sur chaque ligne, reconnue par Craft of Exile (vérifié le 11/11/2026).
    const text = modText(mod, shown).split('\n').map((l) => (p.fractured ? `${l} (fractured)` : l)).join('\n');
    modLines.push(`{ ${p.desecrated ? 'Desecrated ' : ''}${p.side === 'prefix' ? 'Prefix' : 'Suffix'} Modifier "${p.tier ? tier.name : 'of the Essence'}"${p.tier ? ` (Tier: ${p.tier})` : ''} }`, text);
    return mod.id;
  });

  const kinds = lines.filter((l) => l.endsWith(' (rune)')).flatMap((l) => lang.stats[l.slice(0, -' (rune)'.length)] ?? []).map((id) => RUNE_TAGS[id]).filter(Boolean);
  const extra = [...data.mods.values()].filter((m) => kinds.some((k) => m.id.startsWith(`${cls.id}/Rune_${k}_`))).map((m) => m.id);
  const corrupted = lines.includes('Corrompu');
  const locked = LOCKS.find((w) => lines.includes(w));
  // Format vérifié dans Craft of Exile le 11/11/2026 : « Item Class » requis pour un magique, une ligne de nom pour un rare.
  const english = [
    `Item Class: ${cls.class}`, `Rarity: ${rarity[0]!.toUpperCase()}${rarity.slice(1)}`, ...(rarity === 'rare' ? ['Imported Item'] : []), baseName,
    '--------', `Item Level: ${ilvl}`, ...(modLines.length ? ['--------', ...modLines] : []), ...(corrupted ? ['--------', 'Corrupted'] : []),
    ...(parsed.some((p) => p.fractured) ? ['--------', 'Fractured Item'] : []),
  ].join('\n');
  const fractured = modIds.filter((_, k) => parsed[k]!.fractured);
  const desecrated = modIds.filter((_, k) => parsed[k]!.desecrated);
  const crafted = modIds.filter((_, k) => parsed[k]!.crafted);
  return { classId: cls.id, ilvl, rarity, corrupted, locked, ...(extra.length ? { extra } : {}), modIds, fractured, desecrated, ...(crafted.length ? { crafted } : {}), levels, paliers, baseName, warnings, english, shown: gameLines };
}

/** Pile d'un objet monétaire (orbe, essence, omen…) : name en français, en : nom anglais (celui de poe.ninja). */
export interface Stack { name: string; en: string; count: number }

/** Lit une pile d'objets monétaires, ou null si ce n'en est pas une (équipement, gemme, nom inconnu). */
export function parseStack(text: string, lang: Lang): Stack | null {
  const lines = text.replace(/\r/g, '').split('\n').map((l) => l.trim());
  const r = lines.findIndex((l) => /^Rareté\s*:/.test(l));
  // « Rareté: Objet monétaire », « Taille de l'ensemble: 2 448/40 » : textes français d'Exiled Exchange 2 (INCERTITUDES P2)
  if (r < 0 || RARITY[lines[r]!.replace(/^Rareté\s*:\s*/, '')]) return null;
  const name = lines[r + 1] ?? '';
  const en = lang.bases[name];
  if (!en) return null;
  const size = lines.find((l) => /^Taille de l['’]ensemble\s*:/.test(l));
  return { name, en, count: Number(size?.split(':')[1]!.split('/')[0]!.replace(/\D/g, '')) || 1 };
}

/** Valeur lue en jeu avec sa plage ; step : plus petit écart affiché (1, ou 0.1 pour « 8.5(6.1-9) »). */
export interface Rolled { v: number; min: number; max: number; step: number }
export interface UniqueItem {
  name: string; baseName: string; ilvl: number; corrupted: boolean; locked?: string;
  mods: { implicit: boolean; line: string; values: Rolled[] }[]; // lignes telles qu'en jeu ; values : celles qui ont une plage
}

/** Lit un objet unique (copie avancée), ou null si ce n'est pas un unique. Ses mods sont fixes : gardés tels quels, avec leurs plages. */
export function parseUnique(text: string, lang: Lang): UniqueItem | null {
  const lines = text.replace(/\r/g, '').split('\n').map((l) => l.trim());
  const r = lines.findIndex((l) => /^Rareté\s*:/.test(l));
  if (r < 0 || RARITY[lines[r]!.replace(/^Rareté\s*:\s*/, '')] !== 'unique') return null;
  if (lines[r + 2] === '--------') throw new Error('unique non identifié : identifie-le, puis recopie-le');
  const baseName = lang.bases[lines[r + 2]!];
  if (!baseName) throw new Error(`base inconnue : « ${lines[r + 2]} »`);
  const ilvlLine = lines.find((l) => ILVL.test(l));
  if (!ilvlLine) throw new Error("niveau de l'objet introuvable");
  const decimals = (s: string) => s.split('.')[1]?.length ?? 0;
  const mods: UniqueItem['mods'] = [];
  let implicit: boolean | null = null;
  for (const l of lines.slice(r)) {
    // « { Modificateur Implicite — Charme } », « { Modificateur d'Objet unique — Vie } » (Chasseur de têtes réel, 11/11/2026)
    const h = /^\{\s*Modificateur (Implicite|d['’]Objet unique)/.exec(l);
    if (h) implicit = h[1] === 'Implicite';
    else if (l.startsWith('{') || l.startsWith('--------')) implicit = null;
    else if (implicit !== null && l && !l.startsWith('(')) {
      const values = [...l.matchAll(VALUE)].filter((m) => m[1] !== undefined).map((m) => {
        const v = /^[+-]?\d+(?:\.\d+)?/.exec(m[0])![0];
        return { v: Number(v), min: Number(m[1]), max: Number(m[2]), step: 10 ** -Math.max(decimals(v), decimals(m[1]!), decimals(m[2]!)) };
      });
      mods.push({ implicit, line: l, values });
    }
  }
  if (!mods.some((m) => !m.implicit)) throw new Error('aucun mod lu : copie avec Ctrl+Alt+C (copie avancée), pas Ctrl+C');
  return { name: lines[r + 1]!, baseName, ilvl: Number(ilvlLine.split(':')[1]), corrupted: lines.includes('Corrompu'), locked: LOCKS.find((w) => lines.includes(w)), mods };
}
