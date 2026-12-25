// Suivi de build : lecture d'un code Path of Building (PoE2), le format que les sites de build partagent (poe.ninja, Maxroll,
// pobb.in, poe2db, Mobalytics…). Le code est du XML compressé (zlib) puis encodé en base64 « - _ » (PoB2, ImportTab.lua).
// Conception : docs/superpowers/specs/2026-11-24-suivi-de-build-design.md.
import { inflateSync } from 'node:zlib';
import { enNorm, fillRanges, type Lang } from './parseItem.ts';
import type { BaseClass, BuildData, Icon, Icons, PatchData } from './types.ts';

/**
 * id : gemme du jeu connue de nos données (exportable vers le planificateur) ; name : français, sinon anglais (translated: false) ;
 * level, quality (%), note : ce que l'auteur a mis dans PoB, absents sinon (et pour un support laissé au niveau 1 sans qualité).
 */
export interface BuildGem { id?: string; name: string; translated: boolean; support: boolean; level?: number; quality?: number; note?: string }
export interface BuildSkill { gem: BuildGem; supports: BuildGem[] }
/**
 * Lignes anglaises, sans les marques « {…} » de PoB ; runes : lignes de rune ou d'enchantement ; optional : lignes
 * « Optional » d'un fichier .build de site (mods souhaités mais pas visés) ; mixed : implicites et runes sont mêlés aux mods ;
 * note : mot de l'auteur sur cet emplacement.
 */
export interface BuildItem { slot: string; rarity: 'normal' | 'magic' | 'rare' | 'unique'; name: string; base?: string; implicits: string[]; mods: string[]; optional: string[]; runes: string[]; quality?: number; mixed?: true; note?: string; /** Lignes (sans « Bonded ») avec la valeur exacte de l'auteur, quand PoB écrit une fourchette et sa position ({range:0.3}). */ exact?: string[]; /** Runes posées (noms anglais). */ sockets?: string[]; /** Châsses vides. */ free?: number; corrupted?: true }
export type Attribute = 'Force' | 'Dextérité' | 'Intelligence';
/** Une étape du build (un « loadout » de PoB) ; attribute : choix de l'auteur sur un passif d'attribut ; unknownPassives : passifs absents de nos données (arbre d'une autre version) ; tree : version de l'arbre dans PoB (« 0.5 »). */
export interface Stage { title: string; passives: { id: string; weaponSet: 0 | 1 | 2 | 3; attribute?: Attribute; note?: string }[]; unknownPassives: number; tree?: string; skills: BuildSkill[]; items: BuildItem[];
  /** Compétences qu'un objet donne (Foulée infernale), avec les soutiens que l'auteur y a mis : pas des gemmes à prendre. */
  granted?: BuildSkill[];
  /** Totaux écrits par Path of Building dans le code (Life, Armour, FireResist…), pour l'arbre et les jeux actifs seulement. */
  numbers?: Record<string, number>;
  /** Jeux de Path of Building de cette étape : n° de l'arbre, puis ids des gemmes et des objets (pour son moteur, src/main/damage.ts). */
  sets?: { spec: number; skills?: number; items?: number; config?: number } }
/** source : code PoB, ou fichier .build d'un site (author, link ; level 0 : pas de niveau de personnage). */
export interface Build {
  source: 'pob' | 'file'; className: string; ascendancy: string; ascendancyId?: string; level: number; mainSkill: string; notes: string;
  author?: string; link?: string; stages: Stage[];
}

/** Élément XML : nom, attributs, texte (morceaux de texte bout à bout) et enfants. */
export interface El { name: string; attrs: Record<string, string>; text: string; children: El[] }

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const unescape = (s: string) => s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e: string) =>
  e[0] !== '#' ? ENTITIES[e] ?? m : String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1))));

/**
 * Lecteur XML minimal : le XML d'un code PoB est toujours écrit par PoB (éléments, attributs entre guillemets doubles,
 * 5 entités). Pas de bibliothèque : la plus courante en tirait 7 autres pour ce seul usage.
 */
export function parseXml(xml: string): El {
  const top: El = { name: '', attrs: {}, text: '', children: [] };
  const stack = [top];
  const token = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[([\s\S]*?)\]\]>|<(\/?)([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*"[^"]*")*)\s*(\/?)>|([^<]+)/g;
  for (const [, cdata, close, name, attrs, empty, text] of xml.matchAll(token)) {
    const cur = stack[stack.length - 1]!;
    if (cdata !== undefined) cur.text += cdata;
    else if (text !== undefined) cur.text += unescape(text);
    else if (!name) continue; // commentaire ou déclaration
    else if (close) {
      if (cur.name !== name) throw new Error(`XML mal formé : </${name}>`);
      stack.pop();
    } else {
      const el: El = { name, attrs: Object.fromEntries([...attrs!.matchAll(/([\w:.-]+)\s*=\s*"([^"]*)"/g)].map(([, k, v]) => [k!, unescape(v!)])), text: '', children: [] };
      cur.children.push(el);
      if (!empty) stack.push(el);
    }
  }
  if (stack.length !== 1 || top.children.length !== 1) throw new Error('XML mal formé');
  return top.children[0]!;
}

const kids = (e: El | undefined, name: string) => e?.children.filter((c) => c.name === name) ?? [];
const kid = (e: El | undefined, name: string) => e?.children.find((c) => c.name === name);

/** XML d'un code PoB (copié tel quel sur un site), ou une erreur à montrer au joueur. */
export function decodePob(code: string): string {
  let xml: string;
  try {
    // Plafond : un code PoB fait moins de 1 Mo une fois décompressé ; sans lui, un texte copié de 2 Mo peut en donner 1,5 Go.
    xml = inflateSync(Buffer.from(code.trim().replace(/-/g, '+').replace(/_/g, '/'), 'base64'), { maxOutputLength: 20_000_000 }).toString('utf8');
  } catch {
    throw new Error('Code Path of Building illisible');
  }
  const root = xml.match(/^\s*(?:<\?[\s\S]*?\?>\s*)?<([\w:.-]+)/)?.[1];
  if (root === 'PathOfBuilding') throw new Error('Build de Path of Exile 1 : seul PoE2 est lu');
  if (root !== 'PathOfBuilding2') throw new Error('Code Path of Building illisible');
  return xml;
}

/** Texte sans les codes couleur de PoB (« ^7 », « ^xFF0000 »). */
const plain = (s: string) => s.replace(/\^(?:x[0-9a-f]{6}|\d)/gi, '');

/**
 * Combien de fois une ligne d'objet compte : 0 si elle appartient à une variante, une version, un groupe ou une base que
 * l'auteur n'a pas choisis (règle de PoB2, Item.lua CheckModLineVariant et GetModLineVariantCount, commit cce19dde).
 * `head` : lignes avant les mods, où PoB écrit les choix.
 */
function lineCounter(head: string[]): (marks: string) => number {
  const val = (key: string) => head.find((l) => l.startsWith(`${key}: `))?.slice(key.length + 2);
  const count = (key: string) => head.filter((l) => l.startsWith(`${key}: `)).length;
  const version = val('Selected Version'), base = val('Selected Base Variant');
  const groups = new Map(head.flatMap((l) => { const m = l.match(/^Selected Variant Group: (\d+)=(\d+)$/); return m ? [[m[1]!, m[2]!] as const] : []; }));
  // sans choix écrit, PoB prend la dernière variante
  const chosen = [val('Selected Variant') ?? String(count('Variant')),
    ...['', ' Two', ' Three', ' Four', ' Five'].flatMap((n) => (val(`Has Alt Variant${n}`) ? [val(`Selected Alt Variant${n}`) ?? ''] : []))];
  const twice = val('Allow Duplicate Variants') === 'true';
  return (marks) => {
    const ids = (key: string) => marks.match(new RegExp(`\\{${key}:([^}]*)\\}`))?.[1]!.split(',');
    const v = ids('variant'), ver = ids('version'), g = ids('group'), b = ids('base');
    if (/\{disabled\}/.test(marks) || (ver && !ver.includes(version ?? '')) || (b && !b.includes(base ?? ''))) return 0;
    if (g) return v && g.some((x) => v.includes(groups.get(x) ?? '')) ? 1 : 0;
    if (!v) return 1;
    const n = chosen.filter((c) => v.includes(c)).length;
    return twice ? n : Math.min(n, 1);
  };
}

/** Objet tel que PoB l'écrit (texte anglais, comme une copie en jeu, avec ses marques « {rune} », « {crafted} »…). */
export function parsePobItem(text: string, slot: string): BuildItem {
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  const r = lines[0]?.match(/^Rarity:\s*(\w+)/i)?.[1]?.toLowerCase();
  const rarity = r === 'magic' || r === 'rare' || r === 'unique' ? r : r === 'relic' ? 'unique' : 'normal';
  const name = plain(lines[1] ?? '');
  const named = rarity === 'rare' || rarity === 'unique'; // nom, puis base ; magique ou normal : une seule ligne
  const base = named ? lines[2] : rarity === 'normal' ? name : undefined; // magique : base mêlée aux affixes du nom
  const item: BuildItem = { slot, rarity, name, base, implicits: [], mods: [], optional: [], runes: [] };
  const start = lines.findIndex((l) => /^Implicits:\s*\d+$/.test(l));
  if (start < 0) return item;
  const quality = lines.slice(0, start).map((l) => l.match(/^Quality:\s*\+?(\d+)/)?.[1]).find(Boolean);
  if (Number(quality)) item.quality = Number(quality);
  const sockets = lines.slice(0, start).flatMap((l) => l.match(/^Rune: (.+)$/)?.[1] ?? []).filter((r) => r !== 'None'), holes = lines.slice(0, start).map((l) => l.match(/^Sockets: ([S ]+)$/)?.[1]?.replace(/ /g, '').length).find(Boolean) ?? 0;
  if (sockets.length) item.sockets = sockets;
  if (holes > sockets.length) item.free = holes - sockets.length;
  if (lines.some((l) => /^(Twice )?Corrupted$/.test(l))) item.corrupted = true;
  const implicitCount = Number(lines[start]!.match(/\d+/)![0]);
  const times = lineCounter(lines.slice(0, start)), exact: string[] = [];
  lines.slice(start + 1).forEach((line, k) => {
    if (/^((Twice )?Corrupted|Mirrored|Sanctified|Historic)$/.test(line)) return;
    const marks = line.match(/^(?:\{[^}]*\})+/)?.[0] ?? '';
    const clean = line.slice(marks.length);
    // les runes et enchantements comptent parmi les « Implicits » de PoB : à part, ce ne sont pas des mods de craft
    const list = /\{(rune|enchant)\}/.test(marks) ? item.runes : k < implicitCount ? item.implicits : item.mods;
    const at = marks.match(/\{range:([\d.]+)\}/)?.[1], whole = at === undefined ? clean : clean.replace(/\((-?[\d.]+)-(-?[\d.]+)\)/g, (_, a: string, b: string) => { const v = Number(a) + Number(at) * (Number(b) - Number(a)); return String(/\./.test(a + b) ? Math.round(v * 100) / 100 : Math.round(v)); });
    for (let n = times(marks); n > 0; n--) { list.push(clean); if (!/^Bonded:/.test(clean)) exact.push(whole); }
  });
  if (exact.length) item.exact = exact;
  return item;
}

// Une valeur : un nombre, ou une plage « (39-61) » (lignes des fichiers .build des sites).
const VALUE = /\((\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)\)|\d+(?:\.\d+)?/g;
/** Clé d'une ligne de mod : son texte anglais avec « # » à la place de chaque valeur, comme les textes de nos données. */
const lineKey = (line: string) => enNorm(line.replace(VALUE, '#'));

/** Ligne de mod anglaise en français, avec ses valeurs (« 13 de Vie maximale », « 39–61 d'Esprit ») ; null si le texte est inconnu. */
export function frLine(line: string, lang: Lang): string | null {
  // « Bonded: » : mod d'une rune réservé au Chaman ; le mot français affiché en jeu n'est pas connu, il reste en anglais
  const bonded = line.match(/^Bonded: (.+)$/s);
  if (bonded) { const rest = frLine(bonded[1]!, lang); return rest && `Bonded : ${rest}`; }
  const fr = lang.en?.[lineKey(line)] ?? lowerTexts(lang).get(lineKey(line).toLowerCase());
  if (!fr) {
    // compétence donnée à un niveau que nos textes n'ont pas : même phrase que les autres, avec le nom français de la gemme
    const skill = line.match(/^Grants Skill: Level (\S+) (.+)$/), name = skill && lang.gems?.[skill[2]!];
    if (name) return `Octroie l'Aptitude: Niveau ${skill[1]} ${name}`;
    const rest = line.startsWith('-') ? frLine(line.slice(1), lang) : null; // « -(20-5)% to all Elemental Resistances »
    return rest && /^\d/.test(rest) ? `-${rest}` : null;
  }
  let values = [...line.matchAll(VALUE)].map((m) => (m[1] ? [Number(m[1]), Number(m[2])] : [Number(m[0]), Number(m[0])]));
  // Nombre écrit en clair dans le texte français (« tous les 4 d'Esprit ») : il doit être celui de la ligne, au même rang ; sinon
  // on afficherait une fausse valeur : l'anglais. Un 1 peut manquer (« Has 1 Socket » : « Possède une Châsse »).
  const slots = fr.match(/#|\d+(?:[.,]\d+)?/g) ?? [], isOne = ([a, b]: number[]) => a === 1 && b === 1;
  if (values.length > (fr.match(/#/g)?.length ?? 0)) {
    if (slots.length < values.length) values = values.filter((v) => !isOne(v));
    if (slots.length !== values.length || slots.some((s, k) => s !== '#' && values[k]!.some((v) => v !== Number(s.replace(',', '.'))))) return null;
    values = values.filter((_, k) => slots[k] === '#');
  }
  const text = fillRanges(fr, values);
  return text.includes('#') && !line.includes('#') ? null : text; // valeurs pas toutes placées : l'anglais, plutôt qu'un « # »
}

/** Textes anglais en minuscules : PoB écrit « a Charge » là où nos données ont « a charge ». */
const lowered = new WeakMap<Lang, Map<string, string>>();
function lowerTexts(lang: Lang): Map<string, string> {
  let m = lowered.get(lang);
  if (!m) lowered.set(lang, (m = new Map(Object.entries(lang.en ?? {}).map(([k, v]) => [k.toLowerCase(), v]))));
  return m;
}

const split = (list?: string) => (list ?? '').split(',').filter(Boolean);
const title = (e: El) => plain(e.attrs.title ?? '').trim() || 'Default';
/** Liens « {1,2} » d'un titre (« Campagne {1} ») : PoB2 relie ainsi un arbre, des gemmes et des objets. */
const linksOf = (e: El) => title(e).match(/\{([a-z0-9,]+)\}/i)?.[1]!.split(',').filter(Boolean) ?? [];
const nameOf = (e: El) => title(e).replace(/\{[a-z0-9,]+\}/i, '').trim() || 'Default';

/** Mot de l'auteur sur une gemme, un passif ou un emplacement, sans les codes couleur ; {} : aucun. */
const noteOf = (text?: string): { note?: string } => { const note = plain(text ?? '').trim(); return note ? { note } : {}; };
/** Niveau et qualité d'une gemme (textes de PoB). Comme PoB2, rien pour un support de niveau 1 sans qualité : sa valeur par défaut. */
function gemInfo(level: string | undefined, quality: string | undefined, support: boolean): { level?: number; quality?: number } {
  const l = Number(level) || 0, q = Number(quality) || 0;
  return l <= 0 || (support && l === 1 && q <= 0) ? {} : { level: l, ...(q > 0 ? { quality: q } : {}) };
}
/** « Niveau 18, qualité 20 % » ; vide si l'auteur n'en dit rien. */
export const gemLevelText = (g: BuildGem) => (g.level ? `Niveau ${g.level}${g.quality ? `, qualité ${g.quality} %` : ''}` : '');

/** Le build complet : étapes, passifs (ids du jeu), gemmes et objets. */
export function parseBuild(xml: string, bd: BuildData, lang: Lang): Build {
  const root = parseXml(xml);
  const b = kid(root, 'Build');
  const tree = kid(root, 'Tree');
  const skillsEl = kid(root, 'Skills');
  const itemsEl = kid(root, 'Items');
  const specs = kids(tree, 'Spec');
  // Ancien format sans jeux : les compétences ou les emplacements sont directement sous Skills / Items.
  const skillSets = kids(skillsEl, 'SkillSet').length ? kids(skillsEl, 'SkillSet') : skillsEl ? [skillsEl] : [];
  const itemSets = kids(itemsEl, 'ItemSet').length ? kids(itemsEl, 'ItemSet') : itemsEl ? [itemsEl] : [];
  const itemText = new Map(kids(itemsEl, 'Item').map((i) => [i.attrs.id, i.text]));
  const byId = (sets: El[], id?: string) => sets.find((s) => s.attrs.id === id) ?? sets[0];

  const gem = (g: El): BuildGem => {
    const info = bd.gems[g.attrs.gemId ?? ''];
    const fr = info && lang.gems?.[info.en];
    return { id: info ? g.attrs.gemId : undefined, name: fr || g.attrs.nameSpec || info?.en || '?', translated: !!fr, support: info?.type === 'support', ...gemInfo(g.attrs.level, g.attrs.quality, info?.type === 'support'), ...noteOf(g.attrs.note) };
  };
  // Un groupe de gemmes : la gemme active choisie dans PoB (mainActiveSkill) porte les supports ; une autre gemme active
  // du même groupe (Blasphème + une malédiction) est montrée à part, sans supports.
  const skill = (s: El): BuildSkill[] => {
    const gems = kids(s, 'Gem').filter((g) => g.attrs.enabled !== 'false').map(gem);
    const actives = gems.filter((g) => !g.support);
    const main = actives[Number(s.attrs.mainActiveSkill) - 1] ?? actives[0];
    if (!main) return [];
    return actives.map((g) => ({ gem: g, supports: g === main ? gems.filter((x) => x.support) : [] }));
  };
  // Sans les compétences qu'un objet ou PoB ajoute lui-même (attribut source : « Item:6:… », « Explode ») : pas de gemme à prendre.
  const skillsOf = (set?: El) => kids(set, 'Skill').filter((s) => s.attrs.enabled !== 'false' && !s.attrs.source && s.attrs.removed !== 'true').flatMap(skill);
  const grantedOf = (set?: El) => kids(set, 'Skill').filter((s) => s.attrs.enabled !== 'false' && s.attrs.source?.startsWith('Item:') && s.attrs.removed !== 'true').flatMap(skill).filter((s) => s.gem.id);
  const itemsOf = (set?: El) => kids(set, 'Slot').flatMap((s) => {
    const text = s.attrs.itemId && s.attrs.itemId !== '0' ? itemText.get(s.attrs.itemId) : undefined;
    return text ? [{ ...parsePobItem(text, s.attrs.name ?? ''), ...noteOf(s.attrs.note) }] : [];
  });
  // Joyaux : posés dans l'arbre (« Sockets »), pas dans le jeu d'objets ; ceux d'un emplacement pas pris ne servent pas.
  const jewelsOf = (spec: El, hashes: string[]) => kids(kid(spec, 'Sockets'), 'Socket').filter((s) => hashes.includes(s.attrs.nodeId ?? ''))
    .flatMap((s) => itemText.get(s.attrs.itemId) ?? []).map((text, k) => parsePobItem(text, `Jewel ${k + 1}`));

  // Étapes : chaque arbre, avec le jeu de gemmes et le jeu d'objets de même titre (règle des « loadouts » de PoB2, Build.lua
  // SyncLoadouts) ; un jeu unique va avec tous les arbres ; sans jeu du même titre, le jeu actif de PoB. Aucun arbre n'est perdu.
  // Arbre à liens (« Cartes {2,3} ») : une étape par lien, avec les jeux qui portent le même lien.
  const pick = (sets: El[], spec: El, link?: string) => (sets.length === 1 ? sets[0]
    : sets.find((s) => (link ? linksOf(s).includes(link) : title(s) === title(spec))));
  const pairs = specs.flatMap((spec) => (linksOf(spec).length ? linksOf(spec) : [undefined]).map((link) => ({
    spec, link,
    skills: pick(skillSets, spec, link) ?? byId(skillSets, skillsEl?.attrs.activeSkillSet),
    items: pick(itemSets, spec, link) ?? byId(itemSets, itemsEl?.attrs.activeItemSet),
  })));
  const configEl = kid(root, 'Config'), configSets = kids(configEl, 'ConfigSet');
  const taken = new Set<string>();
  const stages = pairs.map(({ spec, link, skills, items }): Stage => {
    const weaponSet = new Map<string, 1 | 2 | 3>();
    for (const w of spec.children) {
      const n = w.name.match(/^WeaponSet([123])$/)?.[1];
      if (n) for (const h of split(w.attrs.nodes)) weaponSet.set(h, Number(n) as 1 | 2 | 3);
    }
    const hashes = split(spec.attrs.nodes);
    const choice = kid(kid(spec, 'Overrides'), 'AttributeOverride')?.attrs;
    const attribute = new Map<string, Attribute>([
      ...split(choice?.strNodes).map((h) => [h, 'Force'] as const), ...split(choice?.dexNodes).map((h) => [h, 'Dextérité'] as const),
      ...split(choice?.intNodes).map((h) => [h, 'Intelligence'] as const),
    ]);
    const notes = new Map(kids(kid(spec, 'Notes'), 'Note').map((n) => [n.attrs.nodeId, n.text || n.attrs.text]));
    const passives = hashes.filter((h) => bd.passives[h]).map((h): Stage['passives'][number] => {
      const a = attribute.get(h);
      return { id: bd.passives[h]!, weaponSet: weaponSet.get(h) ?? 0, ...(a ? { attribute: a } : {}), ...noteOf(notes.get(h)) };
    });
    // Un seul arbre sans titre : le build tel quel, nommé pareil dans le panneau et dans le planificateur du jeu.
    const own = nameOf(spec);
    const t = pairs.length === 1 && own === 'Default' ? 'Build complet' : link && pairs.filter((p) => nameOf(p.spec) === own).length > 1 ? `${own} {${link}}` : own;
    // Deux étapes au même titre : « (2) », pareil dans le panneau et dans le nom du fichier.
    let unique = t;
    for (let i = 2; taken.has(unique.toLowerCase()); i++) unique = `${t} (${i})`;
    taken.add(unique.toLowerCase());
    const live = specs.length === 1 || spec === specs[Number(tree?.attrs.activeSpec) - 1], active = live && skills === byId(skillSets, skillsEl?.attrs.activeSkillSet) && items === byId(itemSets, itemsEl?.attrs.activeItemSet);
    const numbers = active ? Object.fromEntries(kids(b, 'PlayerStat').flatMap((s) => (Number.isFinite(Number(s.attrs.value)) ? [[s.attrs.stat ?? '', Number(s.attrs.value)]] : []))) : {};
    const granted = grantedOf(skills), config = pick(configSets, spec, link) ?? byId(configSets, configEl?.attrs.activeConfigSet);
    return { title: unique, passives, unknownPassives: hashes.length - passives.length, ...(spec.attrs.treeVersion ? { tree: spec.attrs.treeVersion.replace('_', '.') } : {}), skills: skillsOf(skills), items: [...itemsOf(items), ...jewelsOf(spec, hashes)], ...(granted.length ? { granted } : {}), ...(numbers.Life ? { numbers } : {}),
      sets: { spec: specs.indexOf(spec) + 1, ...(Number(skills?.attrs.id) ? { skills: Number(skills!.attrs.id) } : {}), ...(Number(items?.attrs.id) ? { items: Number(items!.attrs.id) } : {}), ...(Number(config?.attrs.id) ? { config: Number(config!.attrs.id) } : {}) } };
  });

  // Compétence principale : le groupe n° mainSocketGroup (à partir de 1) du jeu de gemmes actif de PoB.
  const mainGroup = kids(byId(skillSets, skillsEl?.attrs.activeSkillSet), 'Skill')[Number(b?.attrs.mainSocketGroup) - 1];
  const ascendancy = b?.attrs.ascendClassName && b.attrs.ascendClassName !== 'None' ? b.attrs.ascendClassName : '';
  const internal = specs[0]?.attrs.ascendancyInternalId;
  return {
    source: 'pob',
    className: b?.attrs.className ?? '',
    ascendancy,
    ascendancyId: internal && internal !== 'nil' ? internal : bd.ascendancies[ascendancy],
    level: Number(b?.attrs.level) || 1,
    mainSkill: (mainGroup && skill(mainGroup)[0]?.gem.name) ?? '',
    notes: plain(kid(root, 'Notes')?.text ?? '').trim(),
    stages,
  };
}

/** « 11 Force, 2 Dextérité » : attributs à prendre sur l'arbre de cette étape ; vide si l'auteur n'en dit rien. */
export function attributeCounts(stage: Stage): string {
  return (['Force', 'Dextérité', 'Intelligence'] as const).flatMap((a) => {
    const n = stage.passives.filter((p) => p.attribute === a).length;
    return n ? [`${n} ${a}`] : [];
  }).join(', ');
}

/** « Titan Séisme (pobb.in) », puis « … (2) », « … (3) » si ce nom est déjà pris : un code PoB n'a ni nom ni auteur. */
export function buildName(b: Build, site: string, taken: string[]): string {
  const base = `${[b.ascendancy || b.className, b.mainSkill].filter(Boolean).join(' ')} (${site})`;
  let name = base;
  for (let i = 2; taken.includes(name); i++) name = `${base} (${i})`;
  return name;
}

/** Classe de craft d'un objet du build, par sa base (anglaise) ; aucune pour un objet magique (base mêlée au nom). */
export function classOfItem(item: BuildItem, data: PatchData): BaseClass | undefined {
  return item.base ? data.classes.find((c) => c.bases.includes(item.base!)) : undefined;
}

/**
 * Mods de craft (tirés au hasard ou profanés) de la classe de l'objet que le build porte : toutes leurs lignes y sont.
 * Un mod hybride (« #% increased Armour / +# to maximum Life ») est écarté quand des mods simples couvrent déjà ses lignes :
 * sinon il demanderait un préfixe de plus, que le build ne vise pas.
 */
export function buildModIds(item: BuildItem, data: PatchData): string[] {
  const cls = classOfItem(item, data);
  if (!cls || item.mixed) return [];
  const lines = new Set(item.mods.map(lineKey));
  const { normal, desecrated } = cls.pools;
  const ids = [...normal.prefixes, ...normal.suffixes, ...(desecrated?.prefixes ?? []), ...(desecrated?.suffixes ?? [])];
  const textOf = (id: string) => data.mods.get(id)!.text.split('\n').map(enNorm);
  const found = [...new Set(ids)].filter((id) => textOf(id).every((t) => lines.has(t)));
  const single = new Set(found.map(textOf).filter((t) => t.length === 1).map((t) => t[0]!));
  return found.filter((id) => textOf(id).length === 1 || !textOf(id).every((t) => single.has(t)));
}

/** Ligne d'objet à afficher : en français si le texte est connu, sinon l'anglais (translated: false). */
export interface ItemLine { text: string; kind: 'implicit' | 'mod' | 'optional' | 'rune'; translated: boolean }
/** Phrases anglaises de l'objet, telles que le jeu les écrit (parfois sur deux lignes). */
export function itemPhrases(item: BuildItem, lang: Lang): { en: string; kind: ItemLine['kind'] }[] {
  // une phrase du jeu peut tenir sur deux lignes (« Passives in Radius of X can be Allocated / without being connected… »)
  const phrases = (lines: string[]) => lines.flatMap((l, i) => {
    const two = (k: number) => k >= 0 && k + 1 < lines.length && !frLine(lines[k]!, lang) && !!frLine(`${lines[k]}\n${lines[k + 1]}`, lang);
    return two(i) ? [`${l}\n${lines[i + 1]}`] : two(i - 1) ? [] : [l];
  });
  const all = (kind: ItemLine['kind'], lines: string[]) => phrases(lines).map((en) => ({ en, kind }));
  return [...all('implicit', item.implicits), ...all('mod', item.mods), ...all('optional', item.optional), ...all('rune', item.runes)];
}
export function itemLines(item: BuildItem, lang: Lang): ItemLine[] {
  return itemPhrases(item, lang).map(({ en, kind }) => {
    const fr = frLine(en, lang);
    return { text: fr ?? en, kind, translated: fr !== null };
  });
}

/**
 * Emplacement de PoB → emplacement du planificateur du jeu. Copie de PoB2 src/Data/InventorySlots.lua
 * (commit cce19dded62c037ef570ebbcb7080dc18adb83cb, licence MIT ; fichier généré depuis les données du jeu, © GGG).
 */
export const INVENTORY_SLOTS: Record<string, { id: string; slot_x: number }> = {
  'Weapon 1': { id: 'Weapon1', slot_x: 0 },
  'Weapon 2': { id: 'Offhand1', slot_x: 0 },
  'Helmet': { id: 'Helm1', slot_x: 0 },
  'Amulet': { id: 'Amulet1', slot_x: 0 },
  'Ring 1': { id: 'Ring1', slot_x: 0 },
  'Ring 2': { id: 'Ring2', slot_x: 0 },
  'Gloves': { id: 'Gloves1', slot_x: 0 },
  'Boots': { id: 'Boots1', slot_x: 0 },
  'Belt': { id: 'Belt1', slot_x: 0 },
  'Flask 1': { id: 'Flask1', slot_x: 0 },
  'Flask 2': { id: 'Flask1', slot_x: 1 },
  'Charm 1': { id: 'Flask1', slot_x: 2 },
  'Charm 2': { id: 'Flask1', slot_x: 3 },
  'Charm 3': { id: 'Flask1', slot_x: 4 },
  'Charm 4': { id: 'Flask1', slot_x: 5 },
  'Charm 5': { id: 'Flask1', slot_x: 6 },
  'Charm 6': { id: 'Flask1', slot_x: 7 },
  'Weapon 1 Swap': { id: 'Weapon2', slot_x: 0 },
  'Weapon 2 Swap': { id: 'Offhand2', slot_x: 0 },
  'Trinket': { id: 'Trinket1', slot_x: 0 },
  'Ring 3': { id: 'Ring3', slot_x: 0 },
  'Weapon 1 Set 3': { id: 'Weapon3', slot_x: 0 },
  'Weapon 2 Set 3': { id: 'Offhand3', slot_x: 0 },
  'Body Armour': { id: 'BodyArmour1', slot_x: 0 },
};

/** Contenu d'un fichier .build du planificateur du jeu (doc GGG « Build Planner (PoE2 only) », version 1 expérimentale). */
export interface BuildFile {
  name: string;
  ascendancy?: string;
  passives: { id: string; weapon_set: number; additional_text?: string }[];
  skills: { id: string; additional_text?: string; support_skills?: (string | { id: string; additional_text: string })[] }[];
  inventory_slots: { inventory_id: string; slot_x: number; additional_text: string }[];
}

/**
 * Une étape du build en fichier .build, comme PoB2 l'exporte (BuildExportPoE2.lua, BuildTable) : un fichier par étape, sans
 * level_interval ; seulement les gemmes connues du jeu ; chaque objet décrit en texte (nom, base, mods) sur son emplacement.
 */
export function toBuildFile(b: Build, stage: Stage, name: string, lang: Lang): BuildFile {
  // textes au survol, comme PoB2 ; lui remplace le niveau, l'attribut ou l'objet par la note de l'auteur : ici, les deux
  const hover = (...parts: (string | undefined)[]) => { const t = parts.filter(Boolean).join('\n'); return t ? { additional_text: t } : {}; };
  const skill = (g: BuildGem) => ({ id: g.id!, ...hover(gemLevelText(g), g.note) });
  return {
    name,
    ...(b.ascendancyId ? { ascendancy: b.ascendancyId } : {}),
    passives: stage.passives.map((p) => ({ id: p.id, weapon_set: p.weaponSet, ...hover(p.attribute && `Prendre : ${p.attribute}`, p.note) })),
    skills: stage.skills.flatMap((s) => {
      if (!s.gem.id) return [];
      const supports = s.supports.flatMap((g) => {
        if (!g.id) return [];
        const { id, additional_text } = skill(g);
        return [additional_text ? { id, additional_text } : id];
      });
      return [{ ...skill(s.gem), ...(supports.length ? { support_skills: supports } : {}) }];
    }),
    inventory_slots: stage.items.flatMap((i) => {
      const slot = INVENTORY_SLOTS[i.slot];
      if (!slot) return [];
      const head = [i.name, i.base !== i.name ? i.base : undefined].filter((x): x is string => !!x);
      return [{ inventory_id: slot.id, slot_x: slot.slot_x, additional_text: [...head, ...itemLines(i, lang).map((l) => l.text), ...(i.note ? [i.note] : [])].join('\n') }];
    }),
  };
}

// ——— Fichiers .build des sites (Maxroll, Mobalytics…) : docs/superpowers/specs/2026-11-24-fichiers-build-design.md ———

/** Texte d'un fichier .build sans les balises du jeu (« <b>{…} », « <rgb(…)>{…} », imbriquées), retours en « \n ». */
function stripMarkup(s: string): string {
  let t = s.replace(/\r\n?/g, '\n');
  for (let prev = ''; prev !== t;) {
    prev = t;
    t = t.replace(/<[^<>{}]*>\{([^{}]*)\}/g, '$1');
  }
  return t;
}

// Emplacement du jeu → nom d'emplacement de PoB (celui qu'affiche le panneau). Maxroll range les charmes dans Trinket1,
// places 2 à 4 ; PoB2 dans Flask1, places 2 à 4 (INCERTITUDES B1).
const SLOT_OF = new Map(Object.entries(INVENTORY_SLOTS).map(([pob, s]) => [`${s.id}:${s.slot_x}`, pob]));
const slotName = (id: string, x: number) => SLOT_OF.get(`${id}:${x}`) ?? (id === 'Trinket1' && x >= 2 ? `Charm ${x - 1}` : id);

type Raw = Record<string, unknown>;
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown) => (typeof v === 'string' ? v : undefined);
const idOf = (v: unknown) => (typeof v === 'string' ? v : str((v as Raw | null)?.id) ?? '');
/**
 * Niveaux d'un élément : `level_interval` [min, max] ; un seul nombre = à partir de ce niveau (lecture de Claude, non vérifiée :
 * la doc GGG dit seulement « array of uint or uint ») ; absent = tous niveaux.
 */
function interval(v: unknown): [number, number] | null {
  const li = typeof v === 'object' && v !== null ? (v as Raw).level_interval : undefined;
  if (typeof li === 'number') return [li, 100];
  if (Array.isArray(li) && typeof li[0] === 'number') return [li[0], typeof li[1] === 'number' ? li[1] : 100];
  return null;
}

/** Objet décrit en texte par l'auteur : base, puis « Stat Priority » avec des lignes « Required » / « Optional » numérotées. */
function fileItem(x: Raw, lang: Lang): BuildItem {
  const lines = stripMarkup(str(x.additional_text) ?? '').split('\n').map((l) => l.trim()).filter(Boolean);
  const base = (lines[0] ?? '').replace(/\s*\([^()]*\bBase\)$/, '') || undefined; // « Kamasan Tiara (Int Base) »
  const unique = str(x.unique_name);
  const item: BuildItem = { slot: slotName(str(x.inventory_id) ?? '', Number(x.slot_x) || 0), rarity: 'normal', name: unique || base || '', base, implicits: [], mods: [], optional: [], runes: [] };
  // Fichier exporté par PoB2 (BuildExportPoE2.lua ItemAdditionalText) : nom, base, puis toutes les lignes sans numéro.
  if (lines.length > 1 && !lines.some((l) => /^\d+\.\s|^(Required|Optional|Stat Priority):?$/i.test(l))) {
    const named = Object.values(lang.bases).includes(lines[1]!);
    if (named) item.name = lines[0]!, item.base = lines[1]!;
    item.mods = lines.slice(named ? 2 : 1);
    item.mixed = true;
    item.rarity = unique || (named && lang.uniques?.[item.name]) ? 'unique' : 'rare';
    return item;
  }
  let list = item.mods; // sans « Required » / « Optional » (flacons) : toutes les lignes sont visées
  for (const l of lines.slice(1)) {
    if (/^Optional:?$/i.test(l)) list = item.optional;
    else if (/^Required:?$/i.test(l)) list = item.mods;
    else {
      const m = l.match(/^\d+\.\s*(.+)$/);
      if (m) list.push(m[1]!.replace(/\s*\(local\)$/i, '').trim());
    }
  }
  item.rarity = unique ? 'unique' : item.mods.length || item.optional.length ? 'rare' : 'normal';
  return item;
}

/** Fichier .build (format GGG) exporté par un site : étapes par niveau, gemmes, passifs, objets décrits par l'auteur. */
export function parseBuildFile(text: string, bd: BuildData, lang: Lang): Build & { name: string } {
  let j: Raw;
  try {
    j = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    throw new Error('Fichier .build illisible');
  }
  if (!j || typeof j !== 'object' || Array.isArray(j)) throw new Error('Fichier .build illisible');
  const passives = arr(j.passives), skills = arr(j.skills), slots = arr(j.inventory_slots);
  const known = new Set(Object.values(bd.passives));
  const gem = (v: unknown): BuildGem => {
    const id = idOf(v), info = bd.gems[id];
    // PoB2 y écrit « Level 18, 20% Quality », ou la note de l'auteur
    const text = stripMarkup(str((v as Raw | null)?.additional_text) ?? ''), m = text.trim().match(/^Level (\d+)(?:, (\d+)% Quality)?$/);
    const fr = info && lang.gems?.[info.en];
    return { id: info ? id : undefined, name: fr || (info?.en ?? id.split('/').pop()!).replace(/:\s*\{0\}$/, ''), translated: !!fr, support: info?.type === 'support', ...(m ? gemInfo(m[1], m[2], false) : noteOf(text)) };
  };

  // Une étape par niveau de départ ; un élément y est si son intervalle contient ce niveau.
  const all = [...passives, ...skills, ...slots].map(interval);
  const known_ = all.filter((i): i is [number, number] => !!i);
  const starts = [...new Set(known_.map((i) => i[0]))].sort((a, b) => a - b);
  const end = Math.max(100, ...known_.map((i) => i[1]));
  const at = (v: unknown, level: number) => { const i = interval(v); return !i || (i[0] <= level && level <= i[1]); };
  const ranges = starts.length ? starts.map((from, k) => [from, (starts[k + 1] ?? end + 1) - 1] as const) : [[0, 100] as const];
  const stages = ranges.map(([from, to]): Stage => {
    const ids = passives.filter((p) => at(p, from)).map(idOf);
    return {
      title: !starts.length ? 'Build complet' : from === to ? `Niveau ${from}` : `Niveaux ${from} à ${to}`,
      passives: ids.filter((id) => known.has(id)).map((id) => ({ id, weaponSet: 0 as const })),
      unknownPassives: ids.filter((id) => !known.has(id)).length,
      skills: skills.filter((s) => at(s, from)).map((s) => ({
        gem: gem(s),
        supports: arr((s as Raw | null)?.support_skills).filter((u) => at(u, from)).map(gem),
      })),
      items: slots.filter((x) => at(x, from) && typeof x === 'object' && x).map((x) => fileItem(x as Raw, lang)),
    };
  });
  const ascendancyId = str(j.ascendancy);
  return {
    source: 'file', name: str(j.name) ?? '', className: '', level: 0,
    ascendancy: Object.entries(bd.ascendancies).find(([, id]) => id === ascendancyId)?.[0] ?? '', ascendancyId,
    mainSkill: stages[0]?.skills[0]?.gem.name ?? '', notes: stripMarkup(str(j.description) ?? '').trim(),
    author: str(j.author), link: str(j.link), stages,
  };
}

/**
 * Image d'un objet du build : celle de l'unique, sinon celle de sa base. Objet magique de PoB, dont la base est mêlée au nom
 * (« Runner's Padded Leggings of the Seal ») : la plus longue base qui figure dans le nom.
 */
export function iconOf(item: BuildItem, icons: Icons): Icon | undefined {
  const known = (item.rarity === 'unique' ? icons.uniques[item.name] : undefined) ?? (item.base ? icons.bases[item.base] : undefined);
  if (known || item.base) return known;
  const base = Object.keys(icons.bases).filter((b) => item.name.includes(b)).sort((a, b) => b.length - a.length)[0];
  return base ? icons.bases[base] : undefined;
}
