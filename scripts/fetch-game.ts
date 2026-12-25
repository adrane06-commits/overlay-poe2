// Écrit data/patches/<patch>/game.json : tout ce que l'onglet « Chercher » trouve et ce que l'onglet « Théorie » combine.
// Usage : node scripts/fetch-game.ts [patch]   (après fetch-data.ts)
// Sources figées : fichiers du jeu exportés par RePoE (textes anglais et français) ; Path of Building 2 (MIT) pour les lignes des uniques
// et la liste des gemmes et passifs réellement en jeu (RePoE exporte aussi ce qui n'est pas sorti).
import { readFile, writeFile } from 'node:fs/promises';
import { plain, readRoles, skillThemes, weaponsIn, slotOf } from '../src/engine/synergy.ts';
import { readCosts, readEffects, readGuard } from '../src/engine/effects.ts';
import { isArmour, isAttackWeapon, itemStats, type Defence, type Piece, type WeaponBase } from '../src/engine/itemstats.ts';
import type { GameEntry } from '../src/engine/types.ts';

const REPOE_COMMIT = 'a81cb43314612d1f577f0ad08f413cc8a6f92f64'; // repoe-fork/poe2, 24/12/2026 (« Export 1.0.1.2.2 »)
const POB_COMMIT = 'cce19dded62c037ef570ebbcb7080dc18adb83cb'; // PathOfBuildingCommunity/PathOfBuilding-PoE2, 24/12/2026
const EE2_COMMIT = '153d8ecf23a97d9e053d5af62962456b66f603e9'; // Kvan7/Exiled-Exchange-2 : gemmes du site d'échange
const patch = process.argv[2] ?? '1.0.0';
const dir = new URL(`../data/patches/${patch}/`, import.meta.url);

async function get(url: string): Promise<string> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} : HTTP ${res.status}`);
  return res.text();
}
const pob = (f: string) => get(`https://raw.githubusercontent.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/${POB_COMMIT}/${f}`);
const both = async (f: string): Promise<[any, any]> => Promise.all(['', 'French/'].map(async (l) => JSON.parse(await get(`https://raw.githubusercontent.com/repoe-fork/poe2/${REPOE_COMMIT}/data/${l}${f}`)))) as any;

const [[gems, gemsFr], [skills, skillsFr], [tree, treeFr], [mods, modsFr], [bases, basesFr], [augments, augmentsFr], [uniques, uniquesFr], [words, wordsFr], [classes, classesFr], [asc, ascFr], [sd, sdFr], [psd, psdFr], handlers, pobGems, pobTree, ee2] = await Promise.all([
  both('skill_gems.json'), both('skills.json'), both('passive_skill_trees/Default.json'), both('mods.json'), both('base_items.json'), both('augments.json'), both('uniques.json'), both('keywords.json'),
  both('item_classes.json'), both('ascendancies.json'), both('stat_translations/stat_descriptions.json'), both('stat_translations/passive_skill_stat_descriptions.json'),
  both('stat_value_handlers.json').then((x) => x[0]), pob('src/Data/Gems.lua'), pob('src/TreeData/1_0/tree.json').then(JSON.parse),
  get(`https://raw.githubusercontent.com/Kvan7/Exiled-Exchange-2/${EE2_COMMIT}/renderer/public/data/en/items.ndjson`),
]);
const entries: GameEntry[] = [];
const clean = (t: string) => t.replace(/\r/g, '').replace(/\u00a0/g, ' ').replace(/ {2,}/g, ' ').replace(/@(?=[+-]?\d)/g, ' : ').trim(); // « par bond@20% » : colonne d'un tableau du jeu
const DNT = /\bDNT\b|UNUSED|^\s*$/;
const className = (c: string) => plain(classesFr[c]?.name || classes[c]?.name || c);

/** Paires (anglais, français) → lignes affichées, et rôles lus sur l'anglais. Une ligne sans français reste en anglais, signalée. */
type Pair = [string, string | undefined];
function text(pairs: Pair[]) {
  const seen = new Set<string>(), kept: Pair[] = [];
  for (const [e, f] of pairs) {
    const en = clean(e), key = plain(en);
    if (!en || seen.has(key) || /^\[?DNT/.test(en)) continue; // « DNT » : texte de travail, pas affiché en jeu
    seen.add(key);
    kept.push([en, f && clean(f)]);
  }
  const english = kept.flatMap(([e, f], i) => (!f || (f === e && /[a-z]{4}/.test(plain(e))) ? [i] : []));
  const plainEn = kept.map(([e]) => plain(e));
  return { lines: kept.map(([e, f]) => f || e), plainEn, ...(english.length ? { english } : {}) };
}
const runeLine = new Map<string, string[]>(); // rune : ligne anglaise → armes qui la portent
const runeOn = new Map<string, string[]>(); // et toutes les classes d'objets où elle agit
const plainOf: string[][] = [];
const guards = new Map<string, NonNullable<ReturnType<typeof readGuard>>>(); // compétence → barrière, pour le passif qui la donne
const add = (e: Omit<GameEntry, 'lines'> & { pairs: Pair[] }, roles: boolean) => {
  const { pairs, ...rest } = e, { plainEn, ...t } = text(pairs);
  const r = roles ? readRoles(plainEn).map((x) => { const weapons = rest.kind === 'rune' && runeLine.get(plainEn[x.line]!); const on = rest.kind === 'rune' && runeOn.get(plainEn[x.line]!); return { ...x, ...(weapons ? { weapons } : {}), ...(on ? { on } : {}) }; }) : [];
  plainOf.push(plainEn);
  // rune : « Gloves: +2% … » ; la ligne se lit sans le nom de l'emplacement, gardé dans « on »
  const kept = /^(passive|small|rune|unique)$/.test(rest.kind) ? readEffects(plainEn.map((l) => (rest.kind === 'rune' ? l.replace(/^[^:+\d]+: /, '') : l))).flatMap((x) => { const on = runeOn.get(plainEn[x.line]!); return rest.kind !== 'rune' ? [x] : on ? [{ ...x, on }] : []; }) : [];
  const cost = /^(gem|support)$/.test(rest.kind) ? readCosts(plainEn) : [], guard = rest.kind === 'gem' ? readGuard(plainEn) : rest.kind === 'passive' ? guards.get(plainEn.map((l) => l.match(/^Grants Skill: (.+)$/)?.[1]).find(Boolean) ?? '') : undefined;
  if (guard && rest.kind === 'gem') guards.set(rest.en, guard);
  t.lines = t.lines.map((l) => l.replace(/\{\d\}/g, '#')); // nombre que les fichiers ne donnent pas (« Tuez {0} monstres »)
  entries.push({ ...rest, name: clean(rest.name).replace(/\s*:\s*\{0\}$/, ''), en: clean(rest.en), ...t, ...(cost.length ? { costs: cost } : {}), ...(guard ? { guard } : {}), ...(kept.length ? { effects: kept } : {}), ...(r.length || rest.roles ? { roles: [...(rest.roles ?? []), ...r] } : {}) });
};

// ---- Gemmes : compétences, esprit, soutiens. Niveau 20 pour les valeurs.
const last = (k: string) => k.split('/').pop()!.toLowerCase();
// gameId : l'identifiant du jeu, que Path of Building change parfois (« SkillGemNightfallShieldThrow » → « SkillGemGlacialClash »)
const real = new Set([...pobGems.matchAll(/(?:^\s*\[|gameId = )"(Metadata\/[^"]+)"/gm)].map((m) => last(m[1]!)));
const sold = new Set(ee2.split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((x) => x.namespace === 'GEM').map((x) => x.refName));
const skillLines = (id: string): Pair[] => {
  const s = skills[id], f = skillsFr[id], out: Pair[] = [];
  s.stat_sets?.forEach((set: any, i: number) => {
    const fs = f.stat_sets[i], level = Object.keys(set.per_level ?? {}).map(Number).filter((n) => n <= 20).sort((a, b) => b - a)[0];
    for (const [x, y] of [[set.static, fs.static], [set.per_level?.[level!], fs.per_level?.[level!]]]) for (const [k, v] of Object.entries((x?.stat_text ?? {}) as Record<string, string>)) out.push([v, y?.stat_text?.[k]]);
  });
  return out;
};
const rank = new Map<string, number>();
const gemKeys = Object.keys(gems).filter((k) => !DNT.test(gems[k].base_item.display_name) && (real.has(last(k)) || sold.has(gems[k].base_item.display_name)) && gems[k].grants_skills.length);
const asks = (g: any) => ([['strength', 'r'], ['dexterity', 'g'], ['intelligence', 'b']] as const).filter(([k]) => g.requirement_weights?.[k]).map(([, c]) => c).join('');
const twins = new Set<string>();
for (const k of gemKeys) {
  const g = gems[k], f = gemsFr[k], main = skills[g.grants_skills[0]], a = main.active_skill, isSupport = g.gem_type === 'support';
  const en = g.base_item.display_name, granted = !sold.has(en);
  const pairs: Pair[] = [
    ...(a ? [[a.description ?? '', skillsFr[g.grants_skills[0]].active_skill.description] as Pair] : []),
    ...(isSupport && g.support_text ? [[g.support_text, f.support_text] as Pair] : []),
    ...g.grants_skills.flatMap(skillLines),
  ];
  const twin = `${en}|${pairs.map((p) => p[0]).join('|')}`;
  if (twins.has(twin)) continue; // la même gemme sous deux identifiants
  twins.add(twin);
  const types: string[] = isSupport ? [] : [...new Set<string>([...(a?.types ?? []), ...g.tags.map((t: string) => ({ fire: 'Fire', cold: 'Cold', lightning: 'Lightning', chaos: 'Chaos', physical: 'Physical' })[t]).filter(Boolean)])];
  const more = isSupport ? [] : g.grants_skills.slice(1).map((x: string) => skills[x].active_skill?.types).filter(Boolean);
  const sup = g.grants_skills.map((x: string) => skills[x].support_gem).find(Boolean);
  rank.set(k, entries.length);
  add({
    kind: isSupport ? 'support' : 'gem', name: f.base_item.display_name || en, en, ...(isSupport ? (/^[rgb]$/.test(g.color ?? '') ? { color: g.color } : {}) : asks(g) ? { color: asks(g) } : {}),
    sub: isSupport ? 'Gemme de soutien' : `${granted ? 'Compétence donnée par un objet ou une ascendance' : g.gem_type === 'spirit' ? "Gemme d'esprit" : 'Gemme de compétence'}${types.includes('Attack') ? ' · attaque' : types.includes('Spell') ? ' · sort' : ''}`,
    pairs,
    ...(granted ? { granted: true as const } : {}),
    ...(isSupport ? { family: en.replace(/ (?:I{1,3}|IV|V)$/, ''), ...(sup?.allowed_types ? { allow: sup.allowed_types } : {}), ...(sup?.excluded_types ? { exclude: sup.excluded_types } : {}) }
      : { types, ...(more.length ? { more } : {}), ...(a?.weapon_restrictions?.length ? { weapons: a.weapon_restrictions } : {}), roles: skillThemes(types).map((theme) => ({ theme, dir: 'give' as const, line: -1 })) }),
  }, true);
}
for (const [k, i] of rank) {
  const adv = (gems[k].recommended_supports ?? []).map((s: string) => rank.get(s)).filter((x: number | undefined) => x !== undefined);
  if (adv.length && entries[i]!.kind === 'gem') entries[i]!.advised = [...new Set<number>(adv)];
}

// ---- Textes de stats du jeu : « id de stat + valeur » → phrase, comme le jeu.
const trans = [...psd.map((e: any, i: number) => [e, psdFr[i]]), ...sd.map((e: any, i: number) => [e, sdFr[i]])] as [any, any][];
const byStat = new Map<string, [any, any]>();
for (const t of trans) for (const id of t[0].ids) if (!byStat.has(id)) byStat.set(id, t);
const inRange = (c: any, v: number) => { const ok = (c.min === null || v >= c.min) && (c.max === null || v <= c.max); return c.negated ? !ok : ok; };
function handle(v: number, names: string[]) {
  let digits: number | null = null;
  for (const n of names) {
    const h = handlers[n];
    if (n === 'negate') v = -v;
    else if (h?.type === 'int') { v = v * (h.multiplier ?? 1) / (h.divisor ?? 1) + (h.addend ?? 0); digits = h.precision; }
  }
  return String(Number(v.toFixed(digits ?? 2)));
}
function say(variants: any[] | null | undefined, values: number[]) {
  const v = variants?.find((x) => x.condition.every((c: any, i: number) => inRange(c, values[i] ?? 0)));
  return v?.string.replace(/\{(\d+)(?::[^}]*)?\}/g, (_m: string, n: string) => {
    const t = handle(values[Number(n)] ?? 0, v.index_handlers[Number(n)] ?? []);
    return (v.format[Number(n)] === '+#' && !t.startsWith('-') ? '+' : '') + t;
  }) as string | undefined;
}
function statPairs(stats: Record<string, number>): Pair[] {
  const done = new Set<any>(), out: Pair[] = [];
  for (const id of Object.keys(stats)) {
    const t = byStat.get(id);
    if (!t || done.has(t)) continue;
    done.add(t);
    const values = t[0].ids.map((x: string) => stats[x] ?? 0), en = say(t[0].English, values);
    if (en && values.some(Boolean)) out.push([en, say(t[1].French, values)]);
  }
  return out;
}

// ---- Uniques : lignes de Path of Building (version actuelle), retrouvées dans les textes du jeu pour le français.
const NUM = String.raw`[+-]?(?:\(-?[\d.]+--?[\d.]+\)|\d+(?:\.\d+)?)`;
const shape = (t: string) => t.replace(new RegExp(NUM, 'g'), '#').replace(/\s+/g, ' ').trim().toLowerCase();
const byShape = new Map<string, { en: string; fr?: string }>();
for (const [e, f] of trans) (e.English ?? []).forEach((v: any, n: number) => {
  const holes = (t: string) => [...t.matchAll(/\{(\d+)/g)].map((m) => m[1]).sort().join();
  const fr = f.French?.find((x: any) => JSON.stringify(x.condition) === JSON.stringify(v.condition)) ?? (f.French?.length === e.English.length && holes(f.French[n].string) === holes(v.string) ? f.French[n] : undefined);
  // les trous deviennent des nombres repérables, pour les retrouver dans le texte français
  const fill = (s: string) => s.replace(/\{(\d+)(?::[^}]*)?\}/g, (_m, n) => `{${n}}`);
  const s = shape(plain(fill(v.string)).replace(/[+-]?\{\d+\}/g, '1'));
  if (!byShape.has(s) || (!byShape.get(s)!.fr && fr)) byShape.set(s, { en: fill(v.string), ...(fr ? { fr: fill(fr.string) } : {}) });
});
function gameLine(line: string): Pair | null {
  const t = byShape.get(shape(line));
  if (!t) return null;
  const nums = line.match(new RegExp(NUM, 'g')) ?? [], values: Record<string, string> = {};
  let i = 0;
  for (const m of plain(t.en).matchAll(/([+-]?)\{(\d+)\}|[+-]?\d+(?:\.\d+)?/g)) { const v = nums[i++]; if (m[2] !== undefined && v) values[m[2]] = m[1] ? v.replace(/^[+-]/, '') : v; }
  const put = (s: string) => s.replace(/\{(\d+)\}/g, (_m, n) => values[n] ?? '#');
  return [put(t.en), t.fr && put(t.fr)];
}
// ---- Passifs : notables, clés de voûte, ascendances (les petits points ne portent qu'un nom générique). Ceux de l'arbre de PoB seulement.
const inTree = new Map<string, any>(Object.values(pobTree.nodes as Record<string, any>).map((n) => [n.stringId ?? '', n]));
let checked = 0, smallChecked = 0, smallWrong = 0;
const wrong: string[] = [];
const small = new Map<string, Omit<GameEntry, 'lines'> & { pairs: Pair[]; ids: string[] }>(); // même nom, même texte : une seule fiche, ajoutée à la fin
for (const [k, p] of Object.entries<any>(tree.passives)) {
  const node = inTree.get(p.id), house = p.ascendancy && asc[p.ascendancy];
  if (!node || DNT.test(p.name) || (house && DNT.test(house.name))) continue;
  const pairs = statPairs(p.stats ?? {});
  if (p.granted_skill && gems[p.granted_skill]) pairs.push([`Grants Skill: ${gems[p.granted_skill].base_item.display_name}`, `Donne la compétence ${gemsFr[p.granted_skill].base_item.display_name}`]);
  const split = (t: string[]) => t.flatMap((x) => plain(x).split('\n')).map((x) => x.replace(/^\s*•\s*/, '').replace(/\s+/g, ' ').trim()).filter(Boolean);
  const norm = (t: string[]) => split(t).sort().join('|');
  const pobLines = Object.values(node.stats ?? {}) as string[], pobText = norm(pobLines);
  // stat sans phrase dans RePoE (moins de 5 % des passifs) : la ligne de Path of Building, si le jeu a la même phrase
  const own = split(pairs.map((x) => x[0]));
  if (split(pobLines).length > own.length) for (const l of pobLines) { const t = split([l]).join(' ').toLowerCase(), hit = !own.join(' ').toLowerCase().includes(t) && gameLine(l); if (hit) pairs.push(hit); }
  if (!p.is_notable && !p.is_keystone) {
    if (!pairs.length) continue; // attribut au choix, emplacement de joyau, départ
    const key = [p.name, p.ascendancy, ...pairs.map((x) => x[0])].join('|'), old = small.get(key);
    if (old) old.ids.push(p.id);
    else small.set(key, { kind: 'small', name: treeFr.passives[k].name || p.name, en: p.name, sub: house ? `Ascendance ${ascFr[p.ascendancy].name}` : 'Petit passif', pairs, ids: [p.id], ...(house ? { ascendancy: p.ascendancy } : {}) });
    smallChecked++;
    if (norm(pairs.map((x) => x[0])) !== pobText) wrong.push(`petit : ${p.name} : « ${norm(pairs.map((x) => x[0]))} » / PoB « ${pobText} »`), smallWrong++;
    continue;
  }
  checked++;
  if (norm(pairs.map((x) => x[0])) !== pobText) wrong.push(`${p.name} : « ${norm(pairs.map((x) => x[0]))} » / PoB « ${pobText} »`);
  const weapons = weaponsIn(pairs.map((x) => plain(x[0])).join('\n'));
  add({
    kind: 'passive', name: treeFr.passives[k].name || p.name, en: p.name,
    sub: house ? `Ascendance ${ascFr[p.ascendancy].name}` : p.is_keystone ? 'Clé de voûte' : 'Passif notable',
    pairs, id: p.id, ...(house ? { ascendancy: p.ascendancy } : {}), ...(weapons.length ? { weapons } : {}),
  }, true);
}
// Passif à choix (« Fils du chaos ») : le jeu exporte le passif sans texte ; ses options viennent de Path of Building, dans la langue du
// jeu quand la même phrase existe. Montrées, mais hors des rôles : une seule est prise, Théorie ne peut pas compter dessus.
const gemByName = new Map(gemKeys.map((k) => [gems[k].base_item.display_name as string, gemsFr[k].base_item.display_name as string]));
let options = 0;
entries.forEach((e, i) => {
  if (e.kind !== 'passive' || !e.id) return;
  const show = (en: string, fr: string | undefined) => { if (!fr) (e.english ??= []).push(e.lines.length); e.lines.push(fr ?? en); plainOf[i]!.push(en); };
  const node = inTree.get(e.id), list = node?.options, same = (t: string) => plain(t).replace(/\W+/g, ' ').trim().toLowerCase(), own = new Set(plainOf[i]!.flatMap((l) => l.split('\n')).map(same));
  if (Array.isArray(list)) for (const o of list as { name: string; stats: string[] }[]) {
    // sans les lignes que le passif dit déjà lui-même
    const lines = o.stats.reduce<string[]>((a, l) => (/^[a-z]/.test(l) && a.length ? [...a.slice(0, -1), `${a.at(-1)} ${l}`] : [...a, l]), []).filter((l) => !own.has(same(l))); // une phrase sur deux lignes : recollée
    if (!lines.length && o.stats.length) continue;
    const whole = lines.length > 1 ? gameLine(lines.join('\n')) : null;
    const said = whole?.[1] ? [whole] : lines.map((l): Pair => { const skill = l.match(/^Grants Skill: (.+)$/)?.[1]; return skill ? [l, gemByName.get(skill) && `Donne la compétence ${gemByName.get(skill)}`] : gameLine(l)?.[1] ? gameLine(l)! : [l, undefined]; });
    const what = (k: 0 | 1) => `Au choix, ${o.name}${said.length ? ` : ${said.map((x) => x[k] ?? x[0]).join(' ; ')}` : ' (effet absent des fichiers du jeu)'}`;
    show(what(0), said.every((x) => x[1]) ? what(1) : undefined);
    if (said.some((x) => x[1])) e.lines[e.lines.length - 1] = what(1);
    options++;
  }
  // choix entre plusieurs passifs de l'arbre (« Cherche-voie »)
  if (node?.isMultipleChoice) {
    const next = (node.connections ?? []).flatMap((c: any) => Object.entries<any>(tree.passives).filter(([, x]) => x.hash === c.id && x.is_multiple_choice_option).map(([k]) => treeFr.passives[k].name));
    if (next.length) show('', `Au choix : ${next.join(' ou ')}`);
  }
  const p = Object.values<any>(tree.passives).find((x) => x.id === e.id);
  if (p?.weapon_set_points) show('', `${p.weapon_set_points} points de passif deviennent des points d'Ensemble d'armes`);
  if (p?.skill_points) show('', `Donne ${p.skill_points} point${p.skill_points > 1 ? 's' : ''} de passif`);
});
console.log(`passifs à choix : ${options} options ; ${entries.filter((e) => e.kind === 'passive' && !e.lines.length).length} passifs sans texte`);
console.log(`petits passifs : ${small.size} fiches pour ${smallChecked} points, ${smallChecked - smallWrong} textes identiques à Path of Building`);
console.log(`passifs : ${checked - wrong.length + smallWrong} textes identiques à Path of Building sur ${checked}`);
if (process.env.VOIR) console.log(wrong.join('\n'));

/** Défenses d'une base d'armure ; rien si plusieurs bases en jeu portent ce nom avec des valeurs différentes. */
const defence = (b: any) => ['armour', 'evasion', 'energy_shield', 'ward'].map((k) => b.properties[k]?.max ?? 0) as Defence;
const defs = new Map<string, Map<string, Defence>>();
for (const b of Object.values<any>(bases)) if (isArmour(b.item_class) && b.release_state === 'released') {
  if (/^(TowerShield|Targe|CrestShield|Buckler)$/.test(b.item_class) && !b.properties.block) { console.log(`bouclier sans blocage dans RePoE, pas comparé : ${b.name}`); continue; }
  const d = defence(b);
  defs.set(b.name, (defs.get(b.name) ?? new Map<string, Defence>()).set(d.join(), d));
}
// Blocage et malus de vitesse de la base ; même prudence si deux bases en jeu partagent un nom.
const pieceIn = (b: any): Piece | undefined => { const block = b.properties.block, slow = b.properties.movement_speed; return isArmour(b.item_class) && (block || slow) ? { ...(block ? { block } : {}), ...(slow ? { slow: slow / 100 } : {}) } : undefined; };
const pieceOf = (name: string) => { const all = Object.values<any>(bases).filter((b) => b.name === name && isArmour(b.item_class) && b.release_state === 'released').map(pieceIn); return new Set(all.map((x) => JSON.stringify(x))).size === 1 ? all[0] : undefined; };
const defOf = (name: string): Defence | undefined => { const d = defs.get(name); return d?.size === 1 ? [...d.values()][0] : undefined; };
/** Armes : dégâts par sorte d'après Path of Building (RePoE met tout en physique, même la part de feu d'un « Molten Hammer »), durée d'attaque
 * de RePoE (Path of Building l'arrondit). Rien si deux bases en jeu du même nom diffèrent. */
const ARMS = ['axe', 'bow', 'claw', 'crossbow', 'dagger', 'flail', 'mace', 'quarterstaff', 'spear', 'sword', 'talisman'];
/** Sources contredites par le jeu : 48-72 affiché en jeu le 23/12/2026, 36-54 dans RePoE et Path of Building. */
const DOUBTFUL = new Set(['Flared Mace']);
const armById = new Map<string, WeaponBase>(), armByName = new Map<string, Map<string, WeaponBase>>();
for (const lua of await Promise.all(ARMS.map((f) => pob(`src/Data/Bases/${f}.lua`)))) for (const [, id, block] of lua.matchAll(/itemBases\["([^"]+)"\] = \{([\s\S]*?)\n\}/g)) {
  const w = block!.match(/\n\tweapon = \{([^}]*)\}/)?.[1], b = bases[id!];
  if (!w || !b?.properties.attack_time || b.release_state !== 'released' || DOUBTFUL.has(b.name)) continue;
  const g = (k: string) => Number(w.match(new RegExp(`\\b${k} = ([\\d.]+)`))?.[1] ?? 0);
  const dmg = Object.fromEntries((['Physical', 'Fire', 'Cold', 'Lightning', 'Chaos'] as const).filter((k) => g(`${k}Max`)).map((k) => [k, [g(`${k}Min`), g(`${k}Max`)]])) as WeaponBase['dmg'];
  const a: WeaponBase = { ms: b.properties.attack_time, crit: g('CritChanceBase'), dmg };
  armById.set(id!, a);
  armByName.set(b.name, (armByName.get(b.name) ?? new Map<string, WeaponBase>()).set(JSON.stringify(a), a));
}
const armOf = (name: string): WeaponBase | undefined => { const d = armByName.get(name); return d?.size === 1 ? [...d.values()][0] : undefined; };
console.log(`armes : ${armById.size} bases ; sans valeur sûre : ${[...armByName].filter(([, d]) => d.size > 1).map(([n]) => n).join(', ')}, ${[...DOUBTFUL].join(', ')}`);
const uniqueInfo = new Map(Object.keys(uniques).map((k) => [uniques[k].name, { cls: uniques[k].item_class, fr: uniquesFr[k].name }]));
const baseNames = new Set(Object.values<any>(bases).map((b) => b.name));
const FIXED: Record<string, string> = { Corrupted: 'Corrompu', Mirrored: 'Reflété' };
const FILES = ['amulet', 'belt', 'body', 'boots', 'bow', 'buckler', 'crestshield', 'crossbow', 'dagger', 'flask', 'focus', 'gloves', 'helmet', 'jewel', 'mace', 'quarterstaff', 'quiver', 'ring', 'sceptre', 'spear', 'staff', 'sword', 'talisman', 'targe', 'towershield', 'wand'];
let found = 0, lost = 0;
const lostLines: string[] = [], uniqueSeen = new Set<string>();
for (const lua of await Promise.all(FILES.map((f) => pob(`src/Data/Uniques/${f}.lua`)))) for (const [, block] of lua.matchAll(/\[\[\r?\n([\s\S]*?)\r?\n\]\]/g)) {
  const [en, ...rest] = block!.split(/\r?\n/), info = uniqueInfo.get(en!);
  if (!info || uniqueSeen.has(en!)) continue;
  uniqueSeen.add(en!);
  // versions et variantes : la dernière « Version » est l'actuelle ; une variante « Pre … » est un ancien objet
  const count: Record<string, string[]> = { version: [], variant: [] };
  for (const l of rest) { const m = l.match(/^(Version|Variant): (.*)$/); if (m) count[m[1]!.toLowerCase()]!.push(m[2]!); }
  const alive = (kind: string, ids: string[]) => ids.some((n) => kind === 'version' ? Number(n) === count.version!.length : !/\bPre \d/.test(count.variant![Number(n) - 1] ?? ''));
  const body: string[] = [], fixed: string[] = []; // fixed : lignes de tous les exemplaires, quelle que soit la variante
  const variants = count.variant!.map((_v, i) => String(i + 1)).filter((n) => alive('variant', [n]));
  let base = ''; // sur sa propre ligne, parfois propre à une version
  for (const l of rest) {
    if (/^(?:Version|Variant|League|Source|Implicits|LevelReq|Limited to|Sockets|Radius|Selected|Has Alt|Base Type Id|Crafted|Allow|Requires|Item Level|Quality)\b[^:]*:/.test(l) || /^Requires /.test(l)) continue;
    if ([...l.matchAll(/\{(version|variant):([\d,]+)\}/g)].some((m) => !alive(m[1]!, m[2]!.split(',')))) continue;
    const t = l.replace(/\{[^}]*\}/g, '').trim();
    if (baseNames.has(t)) base ||= t;
    else if (t) {
      body.push(t);
      const only = l.match(/\{variant:([\d,]+)\}/)?.[1]?.split(',');
      if (!only || variants.every((n) => only.includes(n))) fixed.push(t);
    }
  }
  const pairs: Pair[] = [];
  for (let i = 0; i < body.length;) {
    let hit: Pair | null = null, n = Math.min(5, body.length - i);
    for (; n > 0 && !(hit = gameLine(body.slice(i, i + n).join(' '))); n--);
    if (!hit && FIXED[body[i]!]) { hit = [body[i]!, FIXED[body[i]!]]; n = 1; }
    if (!hit) {
      const m = body[i]!.match(/^Grants Skill: (?:Level \S+ )?(.*)$/), g = m && Object.keys(gems).find((k) => gems[k].base_item.display_name === m[1]);
      if (m) hit = [body[i]!, g ? `Donne la compétence ${gemsFr[g].base_item.display_name}` : undefined];
      else { lost++; lostLines.push(`${en} : ${body[i]}`); hit = [body[i]!, undefined]; }
      n = 1;
    } else found += n;
    pairs.push(hit);
    i += n;
  }
  if (pairs.length > 30) pairs.splice(12, Infinity, [`… and ${pairs.length - 12} other possible lines`, `… et ${pairs.length - 12} autres lignes possibles`]);
  // la classe vient de la base : RePoE range les uniques sous « Mace » ou « Shield », sans dire à une ou deux mains
  const typeId = rest.map((l) => l.match(/^Base Type Id: (\S+)/)?.[1]).find((k) => k && bases[k]?.name === base); // tranche entre deux bases du même nom
  const keys = Object.keys(bases).filter((k) => bases[k].name === base), baseKey = typeId ?? keys.find((k) => bases[k].release_state === 'released') ?? keys[0], cls: string = baseKey ? bases[baseKey].item_class : info.cls;
  const def = isArmour(cls) ? (typeId ? defence(bases[typeId]) : defOf(base)) : undefined, arm = isAttackWeapon(cls) ? (typeId ? armById.get(typeId) : armOf(base)) : undefined;
  const piece = isArmour(cls) ? (typeId ? pieceIn(bases[typeId]) : pieceOf(base)) : undefined;
  const stats = itemStats(fixed, { weapon: slotOf(cls) === 'Arme', base: def, arm, piece });
  if (!baseKey) console.log(`base inconnue : ${en} (${base})`);
  add({
    kind: 'unique', name: info.fr || en!, en: en!, sub: `Unique · ${baseKey ? basesFr[baseKey].name : base} · ${className(cls)}`, pairs, slot: slotOf(cls), cls,
    ...(slotOf(cls) === 'Arme' ? { weapons: [cls] } : {}), ...(Object.keys(stats).length ? { stats } : {}), ...(fixed.length < body.length ? { varies: true as const } : {}), ...(isArmour(cls) ? (def ? { def, ...(piece ? { piece } : {}) } : { noDef: true as const }) : isAttackWeapon(cls) ? (arm ? { arm } : { noDef: true as const }) : {}),
  }, true);
}
console.log(`uniques : ${uniqueSeen.size}, ${found} lignes retrouvées dans les textes du jeu, ${lost} gardées en anglais ; sans texte : ${[...uniqueInfo.keys()].filter((n) => !uniqueSeen.has(n)).length}`);
if (process.env.VOIR) console.log(lostLines.join('\n'));

// ---- Runes, noyaux d'âme, idoles : un effet par famille d'objets.
const RUNE_WEAPON: Record<string, string[]> = { 'Wand or Staff': ['Wand', 'Staff'], 'Caster Weapon': ['Wand', 'Staff'], Bow: ['Bow'], Crossbow: ['Crossbow'], Spear: ['Spear'], Quarterstaff: ['Warstaff'], Dagger: ['Dagger'], Talisman: ['Talisman'], Wand: ['Wand'], Staff: ['Staff'], Sceptre: ['Sceptre'], 'One Hand Mace': ['One Hand Mace'], 'Two Hand Mace': ['Two Hand Mace'], 'One Hand Sword': ['One Hand Sword'], 'Two Hand Sword': ['Two Hand Sword'], 'Crossbow Bow or Spear': ['Crossbow', 'Bow', 'Spear'], 'One Hand Mace or Quarterstaff': ['One Hand Mace', 'Warstaff'], 'Maces or Talisman': ['One Hand Mace', 'Two Hand Mace', 'Talisman'], 'Quarterstaff or Spear': ['Warstaff', 'Spear'], Sword: ['One Hand Sword', 'Two Hand Sword'], Trap: ['TrapTool'] };

const MARTIAL = ['Bow', 'Crossbow', 'Spear', 'Warstaff', 'Dagger', 'Talisman', 'One Hand Mace', 'Two Hand Mace', 'One Hand Sword', 'Two Hand Sword', 'One Hand Axe', 'Two Hand Axe', 'Flail', 'Claw'];
const SHIELDS = ['TowerShield', 'CrestShield'], PARRY = ['Buckler', 'Targe'], ARMOUR = ['Body Armour', 'Helmet', 'Gloves', 'Boots', ...SHIELDS, ...PARRY, 'Focus'], CASTER = ['Wand', 'Staff'];
const RUNE_ON: Record<string, string[]> = {
  ...RUNE_WEAPON, 'Body Armour': ['Body Armour'], Boots: ['Boots'], Helmet: ['Helmet'], Gloves: ['Gloves'], Focus: ['Focus'], Buckler: ['Buckler'], 'Buckler or Targe': PARRY, 'Non-parrying Shields': SHIELDS, Shield: [...SHIELDS, ...PARRY],
  Armour: ARMOUR, 'Martial Weapon': MARTIAL, 'Martial Weapon Wand or Staff': [...MARTIAL, ...CASTER], 'Martial Or Caster Weapon': [...MARTIAL, ...CASTER], All: [...ARMOUR, ...MARTIAL, ...CASTER, 'Sceptre'],
};

const target = (t: string | string[] | null, c: string) => [t ?? c].flat().map(plain).join(', ');
for (const [k, a] of Object.entries<any>(augments)) {
  const f = augmentsFr[k], b = bases[k];
  if (!b || DNT.test(b.name) || b.release_state !== 'released') continue;
  const cats = Object.keys(a.categories), only = cats.every((c) => RUNE_WEAPON[c]);
  runeLine.clear(); runeOn.clear();
  for (const c of cats) {
    if (!RUNE_ON[c]) throw new Error(`famille d'objets inconnue : ${c}`);
    for (const t of a.categories[c].stat_text ?? []) { const l = plain(clean(t)); runeOn.set(l, [...new Set([...(runeOn.get(l) ?? []), ...RUNE_ON[c]])]); }
  }
  for (const c of cats) if (RUNE_WEAPON[c]) for (const t of a.categories[c].stat_text ?? []) runeLine.set(plain(clean(t)), RUNE_WEAPON[c]!);
  add({
    kind: 'rune', name: basesFr[k].name || b.name, en: b.name, sub: `${plain(f.type_name)}${a.required_level ? ` · niveau ${a.required_level}` : ''}`,
    pairs: cats.flatMap((c) => (a.categories[c].stat_text ?? []).map((t: string, i: number): Pair => [t, f.categories[c]?.stat_text?.[i] && `${target(f.categories[c].target, c)} : ${f.categories[c].stat_text[i]}`])),
    ...(only && cats.length ? { weapons: [...new Set(cats.flatMap((c) => RUNE_WEAPON[c]!))] } : {}),
  }, true);
}

// ---- Monnaies, essences, présages, incubateurs : leur effet écrit par le jeu.
const nameSeen = new Set<string>();
for (const [k, b] of Object.entries<any>(bases)) {
  if (!['StackableCurrency', 'Omen', 'Incubator', 'IncubatorStackable', 'MapFragment', 'TowerAugmentation', 'PinnacleKeyStackable'].includes(b.item_class) || b.release_state !== 'released' || DNT.test(b.name) || !b.properties.description || DNT.test(b.properties.description) || nameSeen.has(b.name)) continue;
  nameSeen.add(b.name);
  add({ kind: 'currency', name: basesFr[k].name || b.name, en: b.name, sub: className(b.item_class), pairs: [[b.properties.description, basesFr[k].properties.description]] }, false);
}

// ---- Bases d'équipement : implicites et valeurs. Mods : une fiche par texte, avec ses paliers et les objets qui peuvent le porter.
const GEAR = /^(?:Body Armour|Helmet|Gloves|Boots|TowerShield|Buckler|Targe|CrestShield|Focus|One Hand Mace|Two Hand Mace|Warstaff|Crossbow|Two Hand Sword|One Hand Sword|Spear|Bow|Talisman|Ring|Amulet|Belt|Dagger|TrapTool|Wand|Staff|Sceptre|Quiver|Jewel|UtilityFlask|LifeFlask|ManaFlask)$/;
const craft = new Set<string>((JSON.parse(await readFile(new URL('base_items.json', dir), 'utf8')).items as { bases: string[] }[]).flatMap((c) => c.bases));
const tagSets = new Map<string, { cls: string; tags: string[] }>();
for (const [k, b] of Object.entries<any>(bases)) {
  if (!GEAR.test(b.item_class) || b.release_state !== 'released' || DNT.test(b.name)) continue;
  if (craft.has(b.name)) tagSets.set(`${b.item_class}|${b.tags.join()}`, { cls: b.item_class, tags: b.tags });
  if (nameSeen.has(b.name)) continue;
  nameSeen.add(b.name);
  const p = b.properties, val: [string, any][] = [['Armure', p.armour?.max], ["Bouclier d'énergie", p.energy_shield?.max], ['Évasion', p.evasion?.max], ['Sauvegarde runique', p.ward?.max], ['Blocage', p.block && `${p.block} %`],
    ['Dégâts physiques', p.physical_damage_max && `${p.physical_damage_min}-${p.physical_damage_max}`], ['Coup critique', p.critical_strike_chance && `${p.critical_strike_chance / 100} %`], ['Attaques par seconde', p.attack_time && (1000 / p.attack_time).toFixed(2)]];
  const shown = val.filter(([, v]) => v).map(([n, v]) => `${n} : ${v}`).join(' · ');
  add({ kind: 'base', name: basesFr[k].name || b.name, en: b.name, sub: `${className(b.item_class)} · niveau ${b.drop_level}`, cls: b.item_class, ...(isArmour(b.item_class) && defOf(b.name) ? { def: defOf(b.name), ...(pieceOf(b.name) ? { piece: pieceOf(b.name) } : {}) } : {}), ...(isAttackWeapon(b.item_class) && armOf(b.name) ? { arm: armOf(b.name) } : {}),
    pairs: [...(shown ? [[`= ${shown}`, shown] as Pair] : []), ...b.implicits.filter((m: string) => mods[m]?.text).map((m: string): Pair => [mods[m].text, modsFr[m]?.text])] }, false);
}
const range = (t: string) => t.replace(/[+-]?\(-?[\d.]+--?[\d.]+\)|\d+(?:\.\d+)?/g, '#');
const family = new Map<string, { type: string; tiers: { ilvl: number; en: string; fr: string; name: string }[]; cls: Set<string>; how: string }>();
for (const [k, m] of Object.entries<any>(mods)) {
  if (!['item', 'desecrated', 'misc', 'flask'].includes(m.domain) || !['prefix', 'suffix', 'corrupted'].includes(m.generation_type) || !m.text || DNT.test(m.text)) continue;
  const cls = [...tagSets.values()].filter((b) => (b.cls === 'Jewel') === (m.domain === 'misc') && (m.spawn_weights.find((w: any) => b.tags.includes(w.tag))?.weight ?? 0) > 0).map((b) => className(b.cls));
  if (!cls.length) continue;
  const how = m.generation_type === 'corrupted' ? 'Corruption' : m.domain === 'desecrated' ? 'Profané' : m.generation_type === 'prefix' ? 'Préfixe' : 'Suffixe';
  const key = `${how}|${range(plain(m.text))}`, f = family.get(key) ?? { type: how, tiers: [], cls: new Set<string>(), how };
  f.tiers.push({ ilvl: m.required_level, en: m.text, fr: modsFr[k].text, name: modsFr[k].name || m.name });
  cls.forEach((c) => f.cls.add(c));
  family.set(key, f);
}
for (const f of family.values()) {
  const tiers = [...new Map(f.tiers.map((t) => [plain(t.en), t])).values()].sort((a, b) => a.ilvl - b.ilvl), best = tiers.at(-1)!;
  add({
    kind: 'mod', name: range(plain(best.fr)).replace(/\n/g, ' / '), en: range(plain(best.en)).replace(/\n/g, ' / '), sub: `${f.how} · ${[...f.cls].sort().join(', ')}`,
    pairs: tiers.length > 1 ? [[`Lv ${tiers[0]!.ilvl}: ${tiers[0]!.en}`, `Niveau ${tiers[0]!.ilvl} : ${tiers[0]!.fr}`], [`Lv ${best.ilvl}: ${best.en}`, `Niveau ${best.ilvl} : ${best.fr}`]] : [[`Lv ${best.ilvl}: ${best.en}`, `Niveau ${best.ilvl} : ${best.fr}`]],
  }, false);
}

for (const p of small.values()) add(p, true);

// ---- Passifs remplacés selon la classe (Druid, Witch, Huntress, Shadow, Duelist partagent un départ) ou l'ascendance (Abyssal Lich).
// RePoE n'exporte que le passif de l'autre classe : texte de Path of Building, dans la langue du jeu quand il a la même phrase.
const frName = new Map(Object.entries<any>(tree.passives).map(([k, p]) => [p.name as string, treeFr.passives[k].name as string]));
const swaps = new Map<string, Omit<GameEntry, 'lines'> & { pairs: Pair[]; ids: string[] }>();
for (const n of Object.values<any>(pobTree.nodes)) if (n.options && !Array.isArray(n.options)) for (const [who, o] of Object.entries<any>(n.options)) {
  if (!o.stats?.length || !n.stringId || JSON.stringify([o.name, o.stats]) === JSON.stringify([n.name, n.stats])) continue; // même passif, autre cadre
  const house = Object.keys(asc).find((k) => asc[k].name === who), only = house ?? who;
  const key = [o.name, only, ...o.stats].join('|'), old = swaps.get(key);
  if (old) { old.ids.push(n.stringId); continue; }
  const big = !!(o.isNotable ?? n.isNotable), node = Object.values<any>(tree.passives).find((x) => x.id === n.stringId);
  if (!node) throw new Error(`passif remplacé inconnu : ${n.stringId}`);
  const pairs = (o.stats as string[]).map((l): Pair => gameLine(l) ?? [l, undefined]), weapons = weaponsIn(o.stats.join('\n'));
  swaps.set(key, {
    kind: big ? 'passive' : 'small', name: frName.get(o.name) || o.name, en: o.name, only, ids: [n.stringId], pairs,
    sub: house ? `Ascendance ${ascFr[house].name}` : `${big ? 'Passif notable' : 'Petit passif'} · ${ascFr[`${who}1`]?.character_name ?? who} seulement`,
    ...(node.ascendancy ? { ascendancy: node.ascendancy } : {}), ...(big && weapons.length ? { weapons } : {}),
  });
}
for (const p of swaps.values()) add(p, true);
console.log(`passifs propres à une classe : ${swaps.size} fiches pour ${[...swaps.values()].reduce((n, p) => n + p.ids.length, 0)} points`);

// ---- Mots-clés du jeu (« Gel », « Rage »…) : seulement ceux que les textes gardés citent.
const cited = new Set(entries.flatMap((e) => e.lines.flatMap((l) => [...l.matchAll(/\[([^\]|]+)/g)].map((m) => m[1]!))));
const terms = Object.fromEntries([...cited].filter((k) => words[k]?.definition).sort().map((k) => [k, [clean(plain(wordsFr[k].term || words[k].term)), clean(plain(wordsFr[k].definition || words[k].definition))]]));

const json = JSON.stringify({
  source: `https://github.com/repoe-fork/poe2/tree/${REPOE_COMMIT} (fichiers du jeu © GGG) ; https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/tree/${POB_COMMIT} (MIT, © 2016 David Gowor : lignes des uniques)`,
  terms, entries,
});
await writeFile(new URL('game.json', dir), json);
// Arbre : quels passifs se touchent, pour compter les points jusqu'à l'un d'eux. Sans les départs de classe, qu'on ne traverse pas.
const treeNodes = pobTree.nodes as Record<string, any>, start = (n: any) => n.classesStart || n.classStartIndex !== undefined;
const treeLinks = Object.values(treeNodes).flatMap((n) => (n.stringId && !start(n) ? (n.connections ?? []).flatMap((c: any) => { const to = treeNodes[c.id]; return to?.stringId && !start(to) ? [[n.stringId, to.stringId]] : []; }) : []));
await writeFile(new URL('tree.json', dir), JSON.stringify({ source: `https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/tree/${POB_COMMIT}/src/TreeData/1_0/tree.json (MIT)`, links: treeLinks,
  // par classe : les premiers points que l'on peut prendre
  starts: Object.fromEntries(Object.values(treeNodes).filter(start).flatMap((n) => (n.classesStart ?? []).map((c: string) => [c, Object.values(treeNodes).filter((x) => x.stringId && !start(x) && !x.ascendancyName && ((n.connections ?? []).some((y: any) => treeNodes[y.id] === x) || (x.connections ?? []).some((y: any) => treeNodes[y.id] === n))).map((x) => x.stringId)]))),
}));
console.log(`tree.json : ${treeLinks.length} liens ; départs : ${Object.values(treeNodes).filter(start).map((n) => n.name).join(', ')}`);
if (process.env.ANGLAIS) await writeFile(process.env.ANGLAIS, JSON.stringify(plainOf)); // textes anglais, pour relire les rôles
await writeFile(new URL('LICENSE-PathOfBuilding.txt', dir), await pob('LICENSE.md'));
const kinds: Record<string, number> = {};
for (const e of entries) kinds[e.kind] = (kinds[e.kind] ?? 0) + 1;
console.log(`game.json : ${entries.length} fiches`, kinds, `${Object.keys(terms).length} mots-clés, ${(json.length / 1e6).toFixed(1)} Mo ; ${entries.filter((e) => e.english?.length).length} fiches avec un texte resté en anglais`);
