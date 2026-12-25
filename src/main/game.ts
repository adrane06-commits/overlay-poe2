// Vues des onglets Chercher et Théorie : ce que le panneau reçoit, à partir de game.json (src/engine/synergy.ts).
import { THEMES, bestIdea, buildIndex, isStyle, makeSearch, partners, plain, type Link } from '../engine/synergy.ts';
import { advice, flows, lost, ownedOf, pickAdvice, type Advice } from '../engine/mybuild.ts';
import { compareStats, DEFENCES, isArmour, isAttackWeapon, showDiff, withQuality } from '../engine/itemstats.ts';
import { copiedStats, type Copied } from '../engine/copied.ts';
import { frLine, type Build, type Stage } from '../engine/build.ts';
import type { Lang } from '../engine/parseItem.ts';
import { slotOf } from '../engine/synergy.ts';
import { CLASSES, makeAsk, type Asked } from '../engine/question.ts';
import { explain, hits, nice, planned, ranked, solutions, total, type DamageSolution, type EngineLoad, type EnginePart, type EngineStep, type Goal } from '../engine/damage.ts';
import { survival, type Topic } from '../engine/survival.ts';
import type { BuildData, GameData, GameEntry, Tree } from '../engine/types.ts';

export interface Hit { i: number; name: string; sub: string; kind: string; why?: Why }
export interface Hits { total: number; list: Hit[] }
export interface Card { i: number; name: string; en: string; sub: string; kind: string; lines: { text: string; english: boolean }[]; terms: { name: string; text: string }[]; advised: Hit[]; linked: boolean }
/** Pourquoi : « from » donne le thème, « to » en profite, avec la ligne du jeu de chaque côté (vide : c'est le type même de la compétence). */
export interface Why { theme: string; from: string; fromText: string; to: string; toText: string }
/** need : ce qu'une pièce demande (points, arme) ; missing : thèmes dont la compétence profite et que rien ne donne dans l'idée. */
export interface IdeaView { themes: string[]; missing?: string[]; pieces: (Hit & { need?: string; text: string[]; reasons: Why[]; instead?: Loss[] })[] }
/** Lignes d'arme qui changent les dégâts sans être dans les dégâts affichés sur l'arme. */
export const EXTRA = /Rajoute|avec les Attaques|avec cette Arme (?:ont|Rajoutent)|Attaques? Améliorées? inflige|(?:Augmentation|Perte|Davantage) de(?:s| la)? ?Dégâts(?! Physiques$)|au Niveau de toutes les Aptitudes|N'inflige pas/i;
/** Objet à enlever pour faire la place : ses lignes, l'écart des chiffres comparables (sign : perte, incertain, gain ; note : pourquoi il est incomplet), les compétences du build qu'il donne, et les thèmes dont il était la seule source dans le build. */
export interface Loss { name: string; lines: string[]; only: { theme: string; want: string[] }[]; grants: string[]; diff: { text: string; sign: -1 | 0 | 1 }[]; note?: string }
/** Idées pour le build suivi. skill : rang dans skills ; around : les mieux reliées de chaque sorte ; flows : ce que le build donne et utilise ; unknown : gemmes non reconnues. */
export interface BuildIdea { name: string; stage: string; skills: string[]; skill: number; idea: IdeaView; around: Hit[]; flows: { theme: string; give: string[]; want: string[] }[]; unknown: string[] }
/** Objet copié face à celui (ou ceux : deux bagues) du build suivi, au même emplacement. */
export interface Versus { build: string; stage: string; against: (Pick<Loss, 'name' | 'diff' | 'note'> & { rest: string[] })[]; rest: string[] } // rest : lignes que les chiffres ne comptent pas
/** Un problème du build et ses solutions, prêts à afficher. change : « 180 → 126 de Vie » ; i : fiche à ouvrir. */
export interface ProblemView { id: string; title: string; detail: string; sure: boolean; none?: string; solutions: { kind: string; i?: number; text: string; cost: string; change?: string; loses: string[]; test?: string; lines: string[]; instead: Pick<Loss, 'name' | 'diff' | 'note'>[] }[] }
export interface SurvivalView { name: string; stage: string; /** null : ce build n'a pas les totaux de Path of Building. */ problems: ProblemView[] | null }
/** Dégâts du build suivi, compétence par compétence. i : fiche de la compétence ; warn : pourquoi le chiffre peut étonner. */
export interface DamageView { key: string; name: string; stage: string; skills: { group: number; i?: number; name: string; dps: string; detail: string }[]; main: number; level: number; boss: string; warn: string[] }
/** left : sortes de solutions encore en calcul (0 : fini). */
/** head : les coups encaissés aujourd'hui, ou le plan du début à la fin. */
export interface BoostView { key: string; group: number; goal: Goal; head: string; list: DamageSolution[]; left: number }
export interface IdeaOpt { start?: number; theme?: string; cls?: string; ascendancy?: string; seed: number }
export interface BuildAsk { skill?: number; theme?: string; seed: number }

/** Version des données du moteur de Path of Building (data/moteur). */
const PATCH_NAME = '1.0';
/** Dégâts que Path of Building compte à part, sans gemme. */
const OWN_SKILLS: Record<string, string> = { Thorns: 'Épines' };

export function makeGame(data: GameData, tree: Tree) {
  const near = new Map<string, string[]>();
  for (const [a, b] of tree.links) for (const [x, y] of [[a, b], [b, a]] as const) near.set(x, [...(near.get(x) ?? []), y]);
  /** Points à prendre depuis le départ de la classe, passif par passif (sans les ascendances). */
  const walks = new Map<string, Map<string, number>>();
  const walk = (cls: string) => {
    let far = walks.get(cls);
    if (!far) {
      walks.set(cls, far = new Map((tree.starts[cls] ?? []).map((id) => [id, 1])));
      const todo = [...far.keys()];
      for (let id = todo.shift(); id; id = todo.shift()) for (const to of near.get(id) ?? []) if (!far.has(to) && !to.startsWith('Ascendancy')) { far.set(to, far.get(id)! + 1); todo.push(to); }
    }
    return far;
  };
  let arms: Map<string, string> | undefined;
  const armNames = () => (arms ??= new Map(all.flatMap((e): [string, string][] => (e.kind === 'base' && e.cls ? [[e.cls, e.sub.split(' · ')[0]!.trim()]] : []))));
  let asker: ReturnType<typeof makeAsk> | undefined;
  const search = makeSearch(data), ix = buildIndex(data), all = data.entries;
  const hit = (i: number): Hit => { const e = all[i]!; return { i, name: plain(e.name), sub: e.sub, kind: e.kind }; };
  const say = (i: number, l: number, from = all) => (l < 0 ? '' : plain(from[i]!.lines[l]!).replace(/\s+/g, ' '));
  const why = (l: Link, from = all): Why => ({ theme: THEMES[l.theme]!.fr, from: plain(from[l.from]!.name), fromText: say(l.from, l.fromLine, from), to: plain(from[l.to]!.name), toText: say(l.to, l.toLine, from) });
  const strongest = (links: Link[]) => [...links].sort((a, b) => ix.weight[b.theme]! - ix.weight[a.theme]!);
  /** Passer d'un objet du build à un unique : l'écart, chiffre par chiffre. */
  const swap = (from: GameEntry, to: GameEntry): Pick<Loss, 'diff' | 'note'> => {
    if ([from.en, to.en].includes("Kalandra's Touch")) return { diff: [], note: 'copie l’autre bague : pas de comparaison' };
    // même qualité des deux côtés : celle de l'objet porté (elle se remet sur le nouvel objet)
    const blind = (isArmour(to.cls) || isAttackWeapon(to.cls)) && !!(from.noDef || to.noDef), at = (e: GameEntry) => (isArmour(e.cls) || isAttackWeapon(e.cls) ? withQuality(e.stats ?? {}, from.quality ?? 0) : e.stats ?? {});
    const base: string[] = [...DEFENCES, 'block', 'slow', 'dps', 'pdps', 'edps', 'cdps', 'aps', 'crit'], a = at(from), b = at(to);
    // une seule sorte de dégâts des deux côtés : le total suffit
    const kinds = ['pdps', 'edps', 'cdps'].filter((k) => a[k] || b[k]);
    const diff = compareStats(a, b).filter((d) => !(blind && base.includes(d.key)) && !(kinds.length === 1 && d.key === kinds[0])).map((d) => ({ text: showDiff(d.key, d.diff), sign: d.diff[0] >= 0 ? 1 as const : d.diff[1] <= 0 ? -1 as const : 0 as const }));
    const arms = isAttackWeapon(to.cls);
    // ce que le jeu n'inclut pas dans les dégâts affichés sur l'arme : le dire, sinon l'écart trompe
    const extra = arms ? [from, to].flatMap((e) => { const l = e.lines.map(plain).filter((t) => EXTRA.test(t)).slice(0, 5); return l.length ? [`Non compté sur ${plain(e.name)} : ${l.map((t) => `« ${t} »`).join(', ')}`] : []; }) : [];
    const notes = [...(arms && from.cls !== to.cls ? ['ce n’est pas la même sorte d’arme'] : []), ...extra, ...(blind ? [isAttackWeapon(to.cls) ? 'valeurs de la base pas sûres : dégâts non comparés' : 'base non reconnue : Armure, Évasion, Bouclier d’énergie, blocage et poids non comparés'] : []), ...(to.varies ? ['cet unique existe en plusieurs variantes : leurs lignes propres ne sont pas comptées'] : [])];
    return { diff, ...(notes.length ? { note: notes.join(' ; ') } : {}) };
  };
  return {
    search(query: string, kind: string): Hits {
      const found = search(query, kind || undefined);
      return { total: found.length, list: found.slice(0, 40).map(hit) };
    },
    card(i: number): Card | null {
      const e = all[i];
      if (!e) return null;
      const keys = [...new Set(e.lines.flatMap((l) => [...l.matchAll(/\[([^\]|]+)/g)].map((m) => m[1]!)))];
      return {
        ...hit(i), en: e.en, lines: e.lines.map((l, k) => ({ text: plain(l), english: !!e.english?.includes(k) })),
        terms: keys.filter((k) => data.terms[k]).map((k) => ({ name: data.terms[k]![0], text: data.terms[k]![1] })),
        advised: (e.advised ?? []).map(hit), linked: !!e.roles?.length,
      };
    },
    /** Nom anglais ou français exact → rang ; un unique d'abord. */
    find(name: string): number | null {
      const same = search(name).filter((i) => all[i]!.name === name || all[i]!.en === name);
      return same.find((i) => all[i]!.kind === 'unique') ?? same[0] ?? null;
    },
    ask(q: string): Asked | null { return (asker ??= makeAsk(all))(q); },
    idea(opt: IdeaOpt): IdeaView | null {
      const { cls, ascendancy, ...rest } = opt, known = cls && CLASSES[cls] ? cls : undefined, far = known ? walk(known) : undefined;
      const points = (e: GameEntry) => far && (e.kind === 'passive' || e.kind === 'small') && !e.ascendancy ? Math.min(...[...(e.id ? [e.id] : []), ...(e.ids ?? [])].map((id) => far.get(id) ?? Infinity)) : undefined;
      const x = bestIdea(ix, { ...rest, ...(known ? {
        ok: (i) => { const e = all[i]!, n = points(e); return (!e.only || e.only === known || e.only === ascendancy) && (!e.ascendancy || (ascendancy ? e.ascendancy === ascendancy : e.ascendancy.replace(/\d.*$/, '') === known)) && (n === undefined || n <= 40) && (e.kind !== 'gem' || !e.color || [...e.color].every((c) => CLASSES[known]!.colors.includes(c))); },
        weigh: (i) => 1 / (1 + (points(all[i]!) ?? 0) / 15),
      } : {}) });
      if (!x) return null;
      const skill = all[x.pieces[0]!]!, fed = new Set(x.links.filter((l) => l.to === x.pieces[0]).map((l) => l.theme));
      const need = (e: GameEntry) => { const n = points(e); return n ? `${n} points depuis le départ (${CLASSES[known!]!.fr})` : e.kind === 'gem' && e.weapons?.length ? `une arme parmi : ${[...new Set(e.weapons.map((w) => armNames().get(w)).filter(Boolean))].join(', ')}` : undefined; };
      return {
        missing: [...new Set((skill.roles ?? []).filter((r) => r.dir === 'want' && !isStyle(r.theme) && !fed.has(r.theme)).map((r) => THEMES[r.theme]!.fr))],
        themes: x.themes.map((t) => THEMES[t]!.fr),
        pieces: x.pieces.map((p, k) => {
          const before = new Set(x.pieces.slice(0, k));
          const mine = strongest(x.links.filter((l) => (l.from === p && before.has(l.to)) || (l.to === p && before.has(l.from))));
          const asks = need(all[p]!);
          return { ...hit(p), ...(asks ? { need: asks } : {}), text: all[p]!.lines.slice(0, 1).map(plain), reasons: mine.map((l) => why(l)) };
        }),
      };
    },
    /** Ce qui met le build en danger, et comment y répondre. start : la compétence dont on parle, montrée d'abord. */
    survival(name: string, build: Build, stage: Stage, bd: BuildData, lang: Lang, opt: { topic?: Topic; start?: number }): SurvivalView {
      const o = ownedOf(ix, build, stage, bd, lang), own = o.ix.data.entries, list = survival(o, build, stage, tree.links, data.terms, lang, opt.topic);
      const wanted = opt.start === undefined ? undefined : all[opt.start]?.en, first = (id: string) => Number(!!(wanted && id.endsWith(`-${wanted}`))) + Number(!!(opt.topic && (id === opt.topic.toLowerCase() || id.endsWith(`-${opt.topic}`))));
      const show = (v: number) => (Math.round(v * 10) / 10).toLocaleString('fr-FR').replace(/\s/g, ' ');
      return {
        name, stage: stage.title,
        problems: list && [...list].sort((a, b) => first(b.id) - first(a.id)).map((p) => ({
          id: p.id, title: p.title, detail: p.detail, sure: p.sure, ...(p.none && !p.solutions.length ? { none: p.none } : {}),
          solutions: p.solutions.map((s) => ({
            kind: s.kind, ...(s.entry !== undefined ? { i: s.entry } : {}), text: plain(s.text), cost: plain(s.cost), loses: s.loses.map(plain), lines: (s.lines ?? []).map(plain), ...(s.test ? { test: s.test } : {}),
            ...(s.before !== undefined && s.after !== undefined ? { change: `${show(s.before)} → ${show(s.after)} ${p.unit}` } : {}),
            instead: (s.instead ?? []).map((x) => ({ name: plain(own[x]!.name), ...swap(own[x]!, all[s.entry!]!) })),
          })),
        })),
      };
    },
    damage(key: string, name: string, stage: Stage, load: EngineLoad): DamageView {
      const BOSS: Record<string, string> = { None: 'un ennemi ordinaire', Boss: 'un boss ordinaire', Pinnacle: 'un boss de fin de jeu', Uber: 'un boss de fin de jeu renforcé' }, warn: string[] = [];
      const main = load.groups.find((g) => g.group === load.main), both = stage.numbers?.CombinedDPS ? [stage.numbers.CombinedDPS, main?.dps ?? 0] : [stage.numbers?.TotalDPS ?? 0, main?.hit.TotalDPS ?? 0];
      const written = both[0]!;
      if (written && main && Math.abs(both[1]! / written - 1) > 0.01) warn.push(`Le code de ton build annonce ${nice(written)} : il vient d’une autre version de Path of Building. Le chiffre ici est recalculé avec les données ${PATCH_NAME}.`);
      if (stage.tree && stage.tree !== PATCH_NAME) warn.push(`Arbre de la version ${stage.tree} : des passifs ont pu changer depuis.`);
      return {
        key, name, stage: stage.title, main: main?.group ?? load.groups[0]?.group ?? 0, level: load.level, boss: BOSS[load.boss ?? 'None'] ?? 'un ennemi ordinaire', warn,
        skills: load.groups.map((g) => { const at = (en?: string) => all.findIndex((e) => e.kind === 'gem' && e.en === en), i = at(g.name) >= 0 ? at(g.name) : at(g.gem); return { group: g.group, ...(i < 0 ? {} : { i }), name: i < 0 ? OWN_SKILLS[g.name] ?? g.name : plain(all[i]!.name), dps: nice(g.dps), detail: explain(g) }; }),
      };
    },
    /** ownedOf donne les fiches des passifs de cette classe ; les numéros de l'arbre passent par bd.passives. */
    boost(build: Build, stage: Stage, bd: BuildData, lang: Lang, parts: EnginePart[], steps?: EngineStep[]): Pick<BoostView, 'head' | 'list'> {
      const o = ownedOf(ix, build, stage, bd, lang), find = (id: string) => o.at.get(bd.passives[id] ?? ''), fr = (l: string) => { const t = plain(frLine(l, lang) ?? l); return l.startsWith('+') && !t.startsWith('+') ? `+${t}` : t; };
      if (steps) return { head: total(steps), list: planned(steps, all, find, plain) };
      return { head: parts[0]?.goal === 'survive' ? hits(parts[0].was) : '', list: ranked(parts.flatMap((p) => solutions(p, all, find, plain, fr))) };
    },
    buildIdea(name: string, build: Build, stage: Stage, bd: BuildData, lang: Lang, opt: BuildAsk): BuildIdea | null {
      const o = ownedOf(ix, build, stage, bd, lang), own = o.ix.data.entries;
      if (!o.skills.length) return null;
      const skill = opt.skill !== undefined && o.skills[opt.skill] ? opt.skill : o.main, gem = o.skills[skill]!.gem;
      const list = advice(o, skill, opt.theme || undefined), names = (l: number[]) => l.map((i) => plain(own[i]!.name));
      // un lien par thème d'abord : cinq objets qui donnent la même chose ne disent rien de plus
      const reasons = (a: Advice) => { const l = strongest(a.links), first = l.filter((x, k) => l.findIndex((y) => y.theme === x.theme) === k); return [...first, ...l.filter((x) => !first.includes(x))].slice(0, 6).map((x) => why(x, own)); };
      const picked = pickAdvice(o, list, opt.seed), count: Record<string, number> = {};
      const themes = [...new Set(picked.flatMap((a) => a.links.map((l) => l.theme)))].sort((a, b) => ix.weight[b]! - ix.weight[a]!).map((t) => THEMES[t]!.fr);
      return {
        name, stage: stage.title, skills: names(o.skills.map((s) => s.gem)), skill, unknown: o.unknown,
        idea: { themes, pieces: [{ ...hit(gem), text: all[gem]!.lines.slice(0, 1).map(plain), reasons: [] }, ...picked.map((a) => ({ ...hit(a.entry), text: [], reasons: reasons(a), ...(a.instead.length ? { instead: a.instead.map((x) => ({ ...swap(own[x]!, all[a.entry]!), name: plain(own[x]!.name), grants: names(o.grants.get(x) ?? []), lines: own[x]!.lines.map(plain), only: lost(o, skill, x).map((f) => ({ theme: THEMES[f.theme]!.fr, want: names(f.want) })) })) } : {}) }))] },
        around: list.filter((a) => { const e = all[a.entry]!, k = e.ascendancy ? 'ascendancy' : e.kind; return (count[k] = (count[k] ?? 0) + 1) <= 8; }).map((a) => ({ ...hit(a.entry), why: reasons(a)[0]! })),
        flows: flows(o, skill).map((f) => ({ theme: THEMES[f.theme]!.fr, give: names(f.give), want: names(f.want) })),
      };
    },
    versus(name: string, build: Build, stage: Stage, bd: BuildData, lang: Lang, c: Copied): Versus | null {
      // un fichier .build décrit des objets souhaités, sans leurs vraies valeurs
      const base = all.find((e) => e.kind === 'base' && e.en === c.baseName), cls = base?.cls ?? '';
      if (build.source !== 'pob' || !cls || /Jewel|Flask/.test(cls)) return null;
      const known = c.unique ? all.find((e) => e.kind === 'unique' && (e.name === c.name || e.en === c.name)) : undefined;
      const def = base?.def ?? known?.def, arm = base?.arm ?? known?.arm, piece = base?.piece ?? known?.piece, slot = slotOf(cls);
      const { stats, sure, rest } = copiedStats(c, { weapon: slot === 'Arme', base: def, arm, piece });
      const me: GameEntry = { kind: 'base', name: c.name, en: known?.en ?? c.name, sub: '', cls, lines: c.mods.map((m) => m.fr), stats, ...((def || arm) && sure ? {} : { noDef: true as const }) };
      const o = ownedOf(ix, build, stage, bd, lang), own = o.ix.data.entries;
      const same = o.items.map((i) => own[i]!).filter((e) => (slot === 'Arme' ? e.cls === cls : e.slot === slot));
      return same.length ? { build: name, stage: stage.title, rest, against: same.map((e) => ({ name: plain(e.name), ...swap(e, me), rest: (e.rest ?? []).map(plain) })) } : null;
    },
    /** Les 8 meilleures de chaque sorte, sans les compétences données par un objet. */
    partners(i: number): Hit[] {
      const count: Record<string, number> = {};
      return partners(ix, i).filter(({ entry }) => {
        const e = all[entry]!;
        if (e.granted || (count[e.kind] ?? 0) >= 8) return false;
        count[e.kind] = (count[e.kind] ?? 0) + 1;
        return true;
      }).map((p) => ({ ...hit(p.entry), why: why(strongest(p.links)[0]!) }));
    },
  };
}
