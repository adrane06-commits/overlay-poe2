// Suivi de build : lecture d'un code Path of Building (PoE2), le format que les sites de build partagent (poe.ninja, Maxroll,
// pobb.in, poe2db, Mobalytics…). Le code est du XML compressé (zlib) puis encodé en base64 « - _ » (PoB2, ImportTab.lua).
// Conception : docs/superpowers/specs/2026-11-24-suivi-de-build-design.md.
import { inflateSync } from 'node:zlib';
import { enNorm, fillRanges, type Lang } from './parseItem.ts';
import type { BaseClass, BuildData, Icon, Icons, PatchData } from './types.ts';

/** id : gemme du jeu connue de nos données (exportable vers le planificateur) ; name : français, sinon anglais (translated: false). */
export interface BuildGem { id?: string; name: string; translated: boolean; support: boolean }
export interface BuildSkill { gem: BuildGem; supports: BuildGem[] }
/**
 * Lignes anglaises, sans les marques « {…} » de PoB ; runes : lignes de rune ou d'enchantement ; optional : lignes
 * « Optional » d'un fichier .build de site (mods souhaités mais pas visés).
 */
export interface BuildItem { slot: string; rarity: 'normal' | 'magic' | 'rare' | 'unique'; name: string; base?: string; implicits: string[]; mods: string[]; optional: string[]; runes: string[] }
/** Une étape du build (un « loadout » de PoB) ; unknownPassives : passifs absents de nos données (arbre plus récent). */
export interface Stage { title: string; passives: { id: string; weaponSet: 0 | 1 | 2 }[]; unknownPassives: number; skills: BuildSkill[]; items: BuildItem[] }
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

/** Objet tel que PoB l'écrit (texte anglais, comme une copie en jeu, avec ses marques « {rune} », « {crafted} »…). */
export function parsePobItem(text: string, slot: string): BuildItem {
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  const r = lines[0]?.match(/^Rarity:\s*(\w+)/i)?.[1]?.toLowerCase();
  const rarity = r === 'magic' || r === 'rare' || r === 'unique' ? r : r === 'relic' ? 'unique' : 'normal';
  const name = lines[1] ?? '';
  const named = rarity === 'rare' || rarity === 'unique'; // nom, puis base ; magique ou normal : une seule ligne
  const base = named ? lines[2] : rarity === 'normal' ? name : undefined; // magique : base mêlée aux affixes du nom
  const item: BuildItem = { slot, rarity, name, base, implicits: [], mods: [], optional: [], runes: [] };
  const start = lines.findIndex((l) => /^Implicits:\s*\d+$/.test(l));
  if (start < 0) return item;
  const implicitCount = Number(lines[start]!.match(/\d+/)![0]);
  lines.slice(start + 1).forEach((line, k) => {
    if (/^(Corrupted|Mirrored)$/.test(line)) return;
    const marks = line.match(/^(?:\{[^}]*\})+/)?.[0] ?? '';
    const clean = line.slice(marks.length);
    // les runes et enchantements comptent parmi les « Implicits » de PoB : à part, ce ne sont pas des mods de craft
    if (/\{(rune|enchant)\}/.test(marks)) item.runes.push(clean);
    else (k < implicitCount ? item.implicits : item.mods).push(clean);
  });
  return item;
}

// Une valeur : un nombre, ou une plage « (39-61) » (lignes des fichiers .build des sites).
const VALUE = /\((\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)\)|\d+(?:\.\d+)?/g;
/** Clé d'une ligne de mod : son texte anglais avec « # » à la place de chaque valeur, comme les textes de nos données. */
const lineKey = (line: string) => enNorm(line.replace(VALUE, '#'));

/** Ligne de mod anglaise en français, avec ses valeurs (« 13 de Vie maximale », « 39–61 d'Esprit ») ; null si le texte est inconnu. */
export function frLine(line: string, lang: Lang): string | null {
  const fr = lang.en?.[lineKey(line)];
  if (!fr) return null;
  return fillRanges(fr, [...line.matchAll(VALUE)].map((m) => (m[1] ? [Number(m[1]), Number(m[2])] : [Number(m[0]), Number(m[0])])));
}

const split = (list?: string) => (list ?? '').split(',').filter(Boolean);
const title = (e: El) => e.attrs.title || 'Default';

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
    return { id: info ? g.attrs.gemId : undefined, name: fr || g.attrs.nameSpec || info?.en || '?', translated: !!fr, support: info?.type === 'support' };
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
  const skillsOf = (set?: El) => kids(set, 'Skill').filter((s) => s.attrs.enabled !== 'false' && !s.attrs.source).flatMap(skill);
  const itemsOf = (set?: El) => kids(set, 'Slot').flatMap((s) => {
    const text = s.attrs.itemId && s.attrs.itemId !== '0' ? itemText.get(s.attrs.itemId) : undefined;
    return text ? [parsePobItem(text, s.attrs.name ?? '')] : [];
  });

  // Étapes : chaque arbre, avec le jeu de gemmes et le jeu d'objets de même titre (règle des « loadouts » de PoB2, Build.lua
  // SyncLoadouts) ; un jeu unique va avec tous les arbres ; sans jeu du même titre, le jeu actif de PoB. Aucun arbre n'est perdu.
  // shortcut: liens {id} des titres PoB non gérés (le jeu actif les remplace), à faire si un build réel en utilise.
  const pick = (sets: El[], t: string) => (sets.length === 1 ? sets[0] : sets.find((s) => title(s) === t));
  const pairs = specs.map((spec) => ({
    spec,
    skills: pick(skillSets, title(spec)) ?? byId(skillSets, skillsEl?.attrs.activeSkillSet),
    items: pick(itemSets, title(spec)) ?? byId(itemSets, itemsEl?.attrs.activeItemSet),
  }));
  const stages = pairs.map(({ spec, skills, items }): Stage => {
    const weaponSet = new Map<string, 1 | 2>();
    for (const w of spec.children) {
      const n = w.name.match(/^WeaponSet([12])$/)?.[1];
      if (n) for (const h of split(w.attrs.nodes)) weaponSet.set(h, Number(n) as 1 | 2);
    }
    const hashes = split(spec.attrs.nodes);
    const passives = hashes.filter((h) => bd.passives[h]).map((h): Stage['passives'][number] => ({ id: bd.passives[h]!, weaponSet: weaponSet.get(h) ?? 0 }));
    // Un seul arbre sans titre : le build tel quel, nommé pareil dans le panneau et dans le planificateur du jeu.
    const t = pairs.length === 1 && title(spec) === 'Default' ? 'Build complet' : title(spec);
    return { title: t, passives, unknownPassives: hashes.length - passives.length, skills: skillsOf(skills), items: itemsOf(items) };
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
    notes: kid(root, 'Notes')?.text.trim() ?? '',
    stages,
  };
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
  if (!cls) return [];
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
export function itemLines(item: BuildItem, lang: Lang): ItemLine[] {
  const line = (kind: ItemLine['kind']) => (text: string): ItemLine => {
    const fr = frLine(text, lang);
    return { text: fr ?? text, kind, translated: fr !== null };
  };
  return [...item.implicits.map(line('implicit')), ...item.mods.map(line('mod')), ...item.optional.map(line('optional')), ...item.runes.map(line('rune'))];
}

/**
 * Emplacement de PoB → emplacement du planificateur du jeu. Copie de PoB2 src/Data/InventorySlots.lua
 * (commit 601768bd105869618c3d6581b883e5d7aeec91b2, licence MIT ; fichier généré depuis les données du jeu, © GGG).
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
  'Weapon 1 Swap': { id: 'Weapon2', slot_x: 0 },
  'Weapon 2 Swap': { id: 'Offhand2', slot_x: 0 },
  'Trinket': { id: 'Trinket1', slot_x: 0 },
  'Ring 3': { id: 'Ring3', slot_x: 0 },
  'Weapon3': { id: 'Weapon3', slot_x: 0 },
  'Offhand3': { id: 'Offhand3', slot_x: 0 },
  'Body Armour': { id: 'BodyArmour1', slot_x: 0 },
};

/** Contenu d'un fichier .build du planificateur du jeu (doc GGG « Build Planner (PoE2 only) », version 1 expérimentale). */
export interface BuildFile {
  name: string;
  ascendancy?: string;
  passives: { id: string; weapon_set: number }[];
  skills: { id: string; support_skills?: string[] }[];
  inventory_slots: { inventory_id: string; slot_x: number; additional_text: string }[];
}

/**
 * Une étape du build en fichier .build, comme PoB2 l'exporte (BuildExportPoE2.lua, BuildTable) : un fichier par étape, sans
 * level_interval ; seulement les gemmes connues du jeu ; chaque objet décrit en texte (nom, base, mods) sur son emplacement.
 */
export function toBuildFile(b: Build, stage: Stage, name: string, lang: Lang): BuildFile {
  return {
    name,
    ...(b.ascendancyId ? { ascendancy: b.ascendancyId } : {}),
    passives: stage.passives.map((p) => ({ id: p.id, weapon_set: p.weaponSet })),
    skills: stage.skills.flatMap((s) => {
      if (!s.gem.id) return [];
      const supports = s.supports.flatMap((g) => (g.id ? [g.id] : []));
      return [supports.length ? { id: s.gem.id, support_skills: supports } : { id: s.gem.id }];
    }),
    inventory_slots: stage.items.flatMap((i) => {
      const slot = INVENTORY_SLOTS[i.slot];
      if (!slot) return [];
      const head = [i.name, i.base !== i.name ? i.base : undefined].filter((x): x is string => !!x);
      return [{ inventory_id: slot.id, slot_x: slot.slot_x, additional_text: [...head, ...itemLines(i, lang).map((l) => l.text)].join('\n') }];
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
function fileItem(x: Raw): BuildItem {
  const lines = stripMarkup(str(x.additional_text) ?? '').split('\n').map((l) => l.trim()).filter(Boolean);
  const base = (lines[0] ?? '').replace(/\s*\([^()]*\bBase\)$/, '') || undefined; // « Kamasan Tiara (Int Base) »
  const unique = str(x.unique_name);
  const item: BuildItem = { slot: slotName(str(x.inventory_id) ?? '', Number(x.slot_x) || 0), rarity: 'normal', name: unique || base || '', base, implicits: [], mods: [], optional: [], runes: [] };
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
  const gem = (id: string): BuildGem => {
    const info = bd.gems[id];
    const fr = info && lang.gems?.[info.en];
    return { id: info ? id : undefined, name: fr || (info?.en ?? id.split('/').pop()!).replace(/:\s*\{0\}$/, ''), translated: !!fr, support: info?.type === 'support' };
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
        gem: gem(idOf(s)),
        supports: arr((s as Raw | null)?.support_skills).filter((u) => at(u, from)).map((u) => gem(idOf(u))),
      })),
      items: slots.filter((x) => at(x, from) && typeof x === 'object' && x).map((x) => fileItem(x as Raw)),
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
