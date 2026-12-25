// Onglet Théorie, à partir du build importé : ce que ses pièces donnent et utilisent, et ce qui irait avec.
// Mêmes règles que synergy.ts (deux textes du jeu par lien, force non calculée), avec en plus ce que le build porte vraiment :
// l'arme, l'ascendance, les passifs déjà pris, les soutiens acceptés par la compétence choisie.
import { itemPhrases, frLine, type Build, type BuildGem, type Stage } from './build.ts';
import { readEffects } from './effects.ts';
import { isArmour, isAttackWeapon, itemStats, uncounted } from './itemstats.ts';
import type { Lang } from './parseItem.ts';
import { compatible, fits, isSkill, isStyle, linksIf, random, readRoles, slotOf, supports, type Index, type Link } from './synergy.ts';
import type { BuildData, GameEntry, Role } from './types.ts';

/** ix : les fiches du jeu, puis les objets du build ; skills : groupes de gemmes reconnus ; unknown : gemmes absentes des fiches ; grants : objet → compétences du build qu'il donne. */
export interface Owned { ix: Index; skills: { gem: number; supports: number[] }[]; items: number[]; passives: number[]; /** Passifs que cette classe n'a pas. */ other: Set<GameEntry>; worn: Set<string>; main: number; ascendancy?: string; unknown: string[]; grants: Map<number, number[]>;
  /** Passif de l'arbre (identifiant) → sa fiche, pour cette classe. */ at: Map<string, number> }

export function ownedOf(ix: Index, build: Build, stage: Stage, bd: BuildData, lang: Lang): Owned {
  const entries = [...ix.data.entries], all = ix.data.entries;
  const gems = new Map<string, number>(), unknown: string[] = [];
  all.forEach((e, i) => { if (e.kind === 'gem' || e.kind === 'support') for (const n of [e.en, e.name]) { const k = `${e.kind}|${n}`; if (!gems.has(k)) gems.set(k, i); } });
  const gem = (g: BuildGem) => {
    const kind = g.support ? 'support' : 'gem', i = gems.get(`${kind}|${(g.id && bd.gems[g.id]?.en) || g.name}`) ?? gems.get(`${kind}|${g.name}`);
    if (i === undefined) unknown.push(g.name);
    return i;
  };
  const some = (i: number | undefined): i is number => i !== undefined;
  const skills = [...stage.skills, ...(stage.granted ?? [])].flatMap((s) => { const i = gem(s.gem); return some(i) && isSkill(all[i]!) ? [{ gem: i, supports: s.supports.map(gem).filter(some) }] : []; });
  const main = Math.max(0, stage.skills.some((s) => s.gem.name === build.mainSkill)
    ? skills.findIndex((s) => all[s.gem]!.name === build.mainSkill)
    : skills.reduce((best, s, k) => (s.supports.length > (skills[best]?.supports.length ?? -1) ? k : best), 0));
  // objets : leurs vraies lignes, pas celles de la fiche (un unique a plusieurs versions)
  const bases = all.filter((e) => e.kind === 'base'), worn = new Set<string>(), grants = new Map<number, number[]>();
  const items = stage.items.map((item) => {
    const known = item.rarity === 'unique' ? all.find((e) => e.kind === 'unique' && e.en === item.name) : undefined;
    // objet magique : la base est dans le nom (« Vibrant Dousing Charm of the Medic »)
    const base = bases.filter((b) => (item.base ? b.en === item.base : item.name.includes(b.en))).sort((a, b) => b.en.length - a.en.length)[0];
    const cls = known?.cls ?? base?.cls ?? '';
    if (cls) worn.add(cls);
    // « Bonded » : lignes de rune qui ne servent qu'à une ascendance ; « optional » : mods souhaités, pas portés
    const lines = itemPhrases(item, lang).filter((l) => l.kind !== 'optional' && !/^Bonded:/.test(l.en)).map((l) => l.en.replace(/\n/g, ' '));
    const def = base?.def ?? (known && (!item.base || base) ? known.def : undefined); // deux bases du même nom : celle de l'unique
    const arm = base?.arm ?? (known && (!item.base || base) ? known.arm : undefined);
    const piece = base?.piece ?? (known && (!item.base || base) ? known.piece : undefined);
    // sans les runes : elles se remettent sur le nouvel objet
    const mods = itemPhrases(item, lang).filter((l) => l.kind === 'implicit' || l.kind === 'mod').map((l) => l.en), opt = { weapon: slotOf(cls) === 'Arme', base: def, arm, piece };
    const stats = itemStats(mods, opt), idle = uncounted(mods, opt), rest = mods.filter((_, i) => idle[i]).map((l) => frLine(l, lang) ?? l);
    const own = isArmour(cls) || isAttackWeapon(cls) ? (def || arm ? { quality: item.quality ?? 0 } : { noDef: true as const }) : {};
    const name = item.rarity === 'unique' ? known?.name ?? lang.uniques?.[item.name] ?? item.name : base && (item.name === item.base || !item.base) ? base.name : item.name;
    entries.push({ kind: item.rarity === 'unique' ? 'unique' : 'base', name, en: item.name, sub: item.slot, cls, ...(cls ? { slot: slotOf(cls) } : {}), lines: lines.map((l) => frLine(l, lang) ?? l), roles: readRoles(lines), stats, rest, ...own, effects: readEffects(item.exact ?? lines) });
    const given = item.implicits.concat(item.mods, item.runes).flatMap((l) => l.match(/^Grants Skill: (?:Level \S+ )?(.+)$/)?.[1] ?? []);
    const used = skills.map((s) => s.gem).filter((g) => given.includes(all[g]!.en));
    if (used.length) grants.set(entries.length - 1, used);
    return entries.length - 1;
  });
  const ids = new Set(stage.passives.map((p) => p.id));
  // Classes qui partagent un départ de l'arbre : au même point, le passif n'est pas le même selon la classe.
  const house = build.ascendancyId, cls = build.className || house?.replace(/\d.*$/, '');
  const mine = (e: GameEntry) => !e.only || e.only === cls || e.only === house;
  const replaced = new Set(all.flatMap((e) => (e.only && mine(e) ? e.ids ?? [] : [])));
  const here = (e: GameEntry) => mine(e) && (e.only ? e.ids ?? [] : [...(e.id ? [e.id] : []), ...(e.ids ?? [])].filter((x) => !replaced.has(x)));
  const passives = all.flatMap((e, i) => { const at = here(e); return at && at.some((x) => ids.has(x)) ? [i] : []; });
  const other = new Set(all.filter((e) => { const at = here(e); return (e.kind === 'passive' || e.kind === 'small') && !(at && at.length); }));
  const at = new Map(all.flatMap((e, i) => (e.kind === 'passive' || e.kind === 'small' ? (here(e) || []).map((x): [string, number] => [x, i]) : [])));
  // l'ascendance vient des passifs pris ; sinon de celle du build
  const ascendancy = passives.map((i) => all[i]!.ascendancy).find(Boolean) ?? build.ascendancyId;
  return { ix: { ...ix, data: { ...ix.data, entries } }, skills, items, passives, other, worn, main, ...(ascendancy ? { ascendancy } : {}), unknown, grants, at };
}

const WEAPON = (c: string) => slotOf(c) === 'Arme';
/** Cette ligne compte-t-elle, dans ce build, pour la compétence choisie ? */
function rule(o: Owned, skill: GameEntry) {
  const played = o.skills.map((s) => o.ix.data.entries[s.gem]!), weapons = [...o.worn].filter(WEAPON);
  return (r: Role, me: GameEntry, other: GameEntry) => {
    if (r.weapons && weapons.length && !r.weapons.some((w) => o.worn.has(w))) return false;
    if (r.on && !r.on.some((c) => o.worn.has(c))) return false;
    if (isSkill(me) || me.kind === 'support') return true;
    if (r.dir === 'give') return played.some((s) => fits(r, s)); // ce qu'une autre compétence du build déclenche sert aussi
    return fits(r, isStyle(r.theme) && isSkill(other) ? other : skill);
  };
}
// les soutiens des autres compétences aussi : ce qu'ils posent sur l'ennemi ou sur toi sert à tout le build
const pieces = (o: Owned, k: number) => { const s = o.skills[k]; return [...new Set([...(s ? [s.gem, ...s.supports] : []), ...o.skills.filter((x) => x !== s).flatMap((x) => [x.gem, ...x.supports]), ...o.items, ...o.passives])]; };

/** Un thème dans le build : les pièces qui le donnent ou le renforcent, et celles qui en profitent. */
export interface Flow { theme: string; give: number[]; want: number[] }
export function flows(o: Owned, k: number): Flow[] {
  const skill = o.ix.data.entries[o.skills[k]!.gem]!, ok = rule(o, skill), out = new Map<string, Flow>();
  for (const i of pieces(o, k)) for (const r of o.ix.data.entries[i]!.roles ?? []) {
    if (isStyle(r.theme) || !ok(r, o.ix.data.entries[i]!, skill)) continue;
    const f = out.get(r.theme) ?? { theme: r.theme, give: [], want: [] };
    if (!f[r.dir].includes(i)) f[r.dir].push(i);
    out.set(r.theme, f);
  }
  return [...out.values()].sort((a, b) => b.give.length * b.want.length - a.give.length * a.want.length || o.ix.weight[b.theme]! - o.ix.weight[a.theme]!);
}

/** Ce que le build perd sans cet objet : les thèmes dont il est la seule source, et ce qui s'en servait. */
export function lost(o: Owned, k: number, item: number): Flow[] {
  return flows(o, k).map((f) => ({ ...f, want: f.want.filter((w) => w !== item) })).filter((f) => f.give.length === 1 && f.give[0] === item && f.want.length);
}

/** instead : objets du build au même emplacement, dont il faudrait prendre la place. */
export interface Advice { entry: number; score: number; links: Link[]; instead: number[] }
/** Ce que le build n'a pas et qui se relie à lui, du plus relié au moins relié. */
export function advice(o: Owned, k: number, only?: string): Advice[] {
  const all = o.ix.data.entries, chosen = o.skills[k]!, skill = all[chosen.gem]!, mine = pieces(o, k), has = new Set(mine), core = new Set([chosen.gem, ...chosen.supports]), ok = rule(o, skill);
  const names = new Set(o.items.map((i) => all[i]!.en)), state = new Map(flows(o, k).map((f) => [f.theme, f]));
  const weapons = [...o.worn].filter(WEAPON), hand = [...o.worn].filter((c) => slotOf(c) === 'Main gauche');
  const usable = (e: GameEntry) => {
    if (e.granted || e.kind === 'small') return false;
    if (e.kind === 'support') return supports(e, skill) && !chosen.supports.some((s) => all[s]!.family === e.family);
    if (e.kind === 'passive') return !o.other.has(e) && (!e.ascendancy || e.ascendancy === o.ascendancy) && (!e.weapons || !weapons.length || e.weapons.some((w) => o.worn.has(w)));
    if (e.kind === 'rune') return (e.roles ?? []).some((r) => r.on?.some((c) => o.worn.has(c)));
    if (e.kind !== 'unique' || names.has(e.en)) return false;
    if (e.slot === 'Arme') return weapons.length ? o.worn.has(e.cls!) : compatible(skill, e);
    return e.slot !== 'Main gauche' || hand.includes(e.cls!);
  };
  const out: Advice[] = [];
  o.ix.data.entries.slice(0, all.length - o.items.length).forEach((e, i) => {
    if (has.has(i) || !e.roles?.length || !usable(e)) return;
    const links = mine.flatMap((p) => linksIf(o.ix, i, p, ok))
      // « Feu », « Zone »… : la façon de jouer de la compétence choisie, pas celle d'une autre
      .filter((l) => (!only || l.theme === only) && (!isStyle(l.theme) || l.from === chosen.gem));
    // l'objet qui donne la compétence choisie ne se remplace pas : l'idée n'aurait plus de sens
    const instead = e.kind === 'unique' ? o.items.filter((x) => all[x]!.slot === e.slot && !o.grants.get(x)?.includes(chosen.gem)) : [];
    if (!links.length || (!instead.length && o.items.some((x) => e.kind === 'unique' && all[x]!.slot === e.slot))) return;
    let score = 0;
    for (const t of new Set(links.map((l) => l.theme))) {
      const f = state.get(t), here = links.filter((l) => l.theme === t), gives = here.some((l) => l.from === i), wants = here.some((l) => l.to === i);
      // combler un manque (donné sans que rien n'en profite, ou voulu sans que rien ne le donne) vaut plus qu'une source de plus
      const gap = !isStyle(t) && ((wants && !f?.want.length) || (gives && !f?.give.length));
      // un lien avec la compétence choisie ou un de ses soutiens passe avant ce qui ne touche que le reste du build
      const near = here.some((l) => core.has(l.from) || core.has(l.to));
      score += o.ix.weight[t]! * (near ? 1.6 : 1) * (gap ? 1.5 : wants ? 1 : 0.7) * (1 + 0.1 * Math.min(4, here.length - 1));
    }
    out.push({ entry: i, score, links, instead });
  });
  // un soutien existe en plusieurs niveaux : un seul, le mieux relié, sinon le plus haut
  const level = (a: Advice) => ['I', 'II', 'III', 'IV', 'V'].indexOf(all[a.entry]!.en.split(' ').pop()!), family = new Set<string>();
  return out.sort((a, b) => b.score - a.score || level(b) - level(a) || a.entry - b.entry).filter((a) => {
    const f = all[a.entry]!.family;
    return !f || (!family.has(f) && !!family.add(f));
  });
}

const SLOTS: [(e: GameEntry) => boolean, number][] = [[(e) => e.kind === 'support', 2], [(e) => e.kind === 'unique', 1], [(e) => e.kind === 'passive' && !e.ascendancy, 1], [(e) => !!e.ascendancy, 1], [(e) => e.kind === 'rune', 1]];
/** Une proposition par place ; seed 0 : la mieux reliée, sinon au hasard parmi les 8 premières. */
export function pickAdvice(o: Owned, list: Advice[], seed: number): Advice[] {
  const rnd = random(seed), all = o.ix.data.entries, out: Advice[] = [];
  for (const [slot, n] of SLOTS) for (let k = 0; k < n; k++) {
    const best = list.filter((a) => slot(all[a.entry]!) && !out.includes(a)).slice(0, 8);
    const a = seed ? best[Math.floor(rnd() * best.length)] : best[0];
    if (a) out.push(a);
  }
  return out;
}
