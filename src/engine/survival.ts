// Survie du build importé : ce qui cloche, puis des solutions que la classe peut prendre, avec leur coût et l'avant / après.
// On part des totaux écrits par Path of Building dans le code du build, et on ne calcule que l'écart, avec ses formules :
// dégâts subis = dégâts × (1 − résistance) × (1 − Armure / (Armure + 10 × dégâts)), réduction arrondie au %, 90 % au plus
// (PathOfBuilding-PoE2, src/Modules/CalcDefence.lua, armourReductionF et applyDmgTakenConversion). Rien n'est affiché comme sûr tant que la
// même formule ne redonne pas le « coup maximal » que Path of Building a écrit pour ce type de dégâts (check).
// Conception : docs/superpowers/specs/2026-12-25-problemes-et-solutions-design.md
import { frLine, type Build, type BuildItem, type Stage } from './build.ts';
import type { Effect } from './effects.ts';
import type { Owned } from './mybuild.ts';
import type { Lang } from './parseItem.ts';
import type { GameEntry } from './types.ts';

export const TYPES = ['Fire', 'Cold', 'Lightning', 'Chaos'] as const;
export type Type = (typeof TYPES)[number];
export const TYPE_FR: Record<Type | 'Physical', string> = { Fire: 'feu', Cold: 'froid', Lightning: 'foudre', Chaos: 'chaos', Physical: 'physique' };

/** Le personnage : raw = résistance avant plafond, max = plafond, part = part de l'Armure (en %) qui protège aussi de ce type. */
export interface Person { life: number; es: number; armour: number; evasion: number; raw: Record<Type, number>; max: Record<Type, number>; part: Record<Type, number>; regen: number; rage: number }
const each = <T>(f: (t: Type) => T) => Object.fromEntries(TYPES.map((t) => [t, f(t)])) as Record<Type, T>;
export const resist = (p: Person, t: Type) => Math.min(p.raw[t], p.max[t]);
/** pen : résistance que l'ennemi ignore ; whole : réduction arrondie, comme pour les dégâts que l'on s'inflige. */
export function taken(p: Person, t: Type, dmg: number, pen = 0, whole = true): number {
  const a = p.armour * p.part[t] / 100, cut = a > 0 ? Math.min(90, a / (a + 10 * dmg) * 100) : 0, r = resist(p, t);
  return dmg * (1 - (r > 0 ? Math.max(r - pen, 0) : r) / 100) * (1 - (whole ? Math.round(cut) : cut) / 100);
}
/** Le plus gros coup de ce type que l'on encaisse depuis la Vie pleine. */
export function maxHit(p: Person, t: Type, pen: number): number {
  let lo = 0, hi = 1e6;
  const pool = p.life + p.es / (t === 'Chaos' ? 2 : 1); // le chaos retire deux fois plus de Bouclier d'énergie (vérifié : redonne le chiffre de Path of Building)
  for (let i = 0; i < 60; i++) { const mid = (lo + hi) / 2; if (taken(p, t, mid, pen, false) > pool) hi = mid; else lo = mid; }
  return lo;
}
/** Pénétration des boss de fin de jeu, le réglage par défaut de Path of Building (Data.lua, pinnacleBossPen = 15 / 5) ; aucune pour le chaos. */
const pen = (t: Type) => (t === 'Chaos' ? 0 : 3);

/** Ce que le joueur demande : un type de dégâts, ou la récupération de Vie. */
export type Topic = Type | 'Physical' | 'recover';
/** before → after : ce que mesure le problème, plus petit = mieux sauf bigger ; test : ce qui reste à essayer en jeu. */
/** Runes que le jeu refuse sur un objet corrompu ou sanctifié (CanSocketInCorruptedSanctified = faux dans ses fichiers, relu dans data/moteur/pob/src/Data/ModRunes.lua). */
export const NOT_ON_CORRUPTED = new Set(['Raven-Touched Shard', "Aldur's Legacy", "Astrid's Creativity", 'Betrayal of Aldur', 'Breath of Aldur', "Cadigan's Epiphany", 'Ire of Aldur', "Katla's Gloom", "Kolr's Hunt", "Medved's Tending", 'Passion of Aldur', "Serle's Triumph", "Thrud's Might", "Uhtred's Sidereus", "Vorana's Carnage"]);
export interface Solution { kind: 'play' | 'passive' | 'rune' | 'unique'; entry?: number; text: string; cost: string; points?: number; before?: number; after?: number; loses: string[]; test?: string; /** Lignes du jeu qui prouvent l'effet. */ lines?: string[]; instead?: number[] }
export interface Problem { id: string; title: string; detail: string; unit: string; bigger?: true; sure: boolean; solutions: Solution[]; /** Pas de solution calculable : pourquoi. */ none?: string }

const sum = (l: Effect[], key: string) => l.filter((e) => e.key === key).reduce((n, e) => n + e.v, 0);
const nb = (n: number) => String(Math.round(n * 10) / 10).replace('.', ',');
const whole = (n: number) => Math.round(n).toLocaleString('fr-FR').replace(/\s/g, ' ');

export function survival(o: Owned, build: Build, stage: Stage, links: [string, string][], terms: Record<string, [string, string]>, lang: Lang, asked?: Topic): Problem[] | null {
  const n = stage.numbers, all = o.ix.data.entries;
  if (!n?.Life) return null;
  const supports = o.skills.flatMap((s) => s.supports).map((i) => all[i]!), count = (c: string) => supports.filter((e) => e.color === c).length;
  const live = (l: Effect[] | undefined, cls?: string) => (l ?? []).filter((e) => (!e.need || count(e.need.color) >= e.need.n) && (!e.on || (!!cls && e.on.includes(cls))));
  const worn = o.items.map((i, k) => ({ i, item: stage.items[k]!, e: all[i]! })).filter((x) => !/Swap/.test(x.item.slot));
  // Titan, « Hulking Form » : les petits passifs hors ascendance et hors récompenses de quête comptent moitié plus, sans les décimales (Path of Building, CalcSetup.lua)
  const more = stage.passives.some((p) => { const i = o.at.get(p.id); return i !== undefined && all[i]!.en === 'Hulking Form'; }) ? 1.5 : 1;
  const effectsAt = (id: string): Effect[] | undefined => {
    const i = o.at.get(id), e = i === undefined ? undefined : all[i]!;
    return more > 1 && e?.kind === 'small' && !/^(Ascendancy|QuestFlag)/.test(id) ? e.effects?.map((x) => ({ ...x, v: Number.isInteger(x.v) ? Math.trunc(x.v * more) : x.v * more })) : e?.effects;
  };
  const owned = [...worn.flatMap((x) => live(x.e.effects)), ...stage.passives.filter((p) => p.weaponSet !== 2).flatMap((p) => live(effectsAt(p.id)))];
  const me: Person = {
    life: n.Life, es: n.EnergyShield ?? 0, armour: n.Armour ?? 0, evasion: n.Evasion ?? 0, regen: n.LifeRegenRecovery ?? 0, rage: 30 + sum(owned, 'rage'),
    raw: each((t) => (n[`${t}Resist`] ?? 0) + (n[`${t}ResistOverCap`] ?? 0)), max: each((t) => 75 + sum(owned, `max${t}`)), part: each((t) => sum(owned, `armourTo${t}`)),
  };
  // la formule doit redonner le coup maximal écrit par Path of Building, à 0,5 % près
  const check = each((t) => { const said = n[`${t}MaximumHitTaken`]; return !!said && Math.abs(maxHit(me, t, pen(t)) - said) <= Math.max(2, said * 0.005); });
  const change = (p: Person, add: Effect[], sub: Effect[] = []): Person => {
    const d = (k: string) => sum(add, k) - sum(sub, k), less = 1 - sum(add, 'lessArmour') / 100;
    return { ...p, armour: p.armour * less, evasion: p.evasion * less, regen: p.regen + d('regen') + d('regenPct') * p.life / 100, rage: p.rage + d('rage'), raw: each((t) => p.raw[t] + d(t.toLowerCase())), max: each((t) => Math.min(90, p.max[t] + d(`max${t}`))), part: each((t) => p.part[t] + d(`armourTo${t}`)) };
  };

  // ---- Arbre : les points à prendre jusqu'à un passif, en partant de ceux du build.
  const near = new Map<string, string[]>();
  for (const [a, b] of links) { near.set(a, [...(near.get(a) ?? []), b]); near.set(b, [...(near.get(b) ?? []), a]); }
  const mine = new Set(stage.passives.map((p) => p.id)), house = (id: string) => id.match(/^Ascendancy([A-Za-z]+\d+b?)/)?.[1];
  const entryOf = (id: string) => { const i = o.at.get(id); return i === undefined ? undefined : all[i]!; };
  /** À nombre de points égal, le chemin qui apporte le plus de ce que l'on cherche. */
  const reach = (useful: (e: Effect[]) => number) => {
    const best = new Map<string, { cost: number; from?: string }>(), todo: string[] = [];
    for (const id of mine) { best.set(id, { cost: 0 }); todo.push(id); }
    // départ de l'ascendance : jamais compté dans les passifs du build
    for (const id of near.keys()) if (o.ascendancy && new RegExp(`^Ascendancy${o.ascendancy}Start$`).test(id)) { best.set(id, { cost: 0 }); todo.push(id); }
    while (todo.length) {
      const id = todo.shift()!, at = best.get(id)!;
      for (const to of near.get(id) ?? []) {
        const h = house(to);
        if (mine.has(to) || (h && h !== o.ascendancy) || (!!h !== !!house(id) && at.cost > 0)) continue;
        const cost = at.cost + 1 - Math.min(0.01, useful(live(effectsAt(to))) * 1e-4);
        if (cost > 9 || cost >= (best.get(to)?.cost ?? Infinity) - 1e-9) continue;
        best.set(to, { cost, from: id }); todo.push(to);
      }
    }
    const path = (id: string): string[] => { const out: string[] = []; for (let x: string | undefined = id; x && !mine.has(x) && best.get(x)?.from; x = best.get(x)!.from) out.unshift(x); return out; };
    return { ids: [...best.keys()].filter((id) => !mine.has(id) && best.get(id)!.from), path };
  };
  const ascPoints = stage.passives.filter((p) => house(p.id) && !/Start$/.test(p.id)).length;
  const cost = (path: string[]) => {
    const asc = !!house(path.at(-1)!), k = path.length;
    return asc ? `${k} point${k > 1 ? 's' : ''} d'ascendance (tu en as déjà ${ascPoints} sur 8)` : `${k} point${k > 1 ? 's' : ''} de passif`;
  };

  /** Les meilleures solutions pour un chiffre du personnage : passifs proches, runes, puis uniques qui touchent la même chose (sans chiffre). */
  const solve = (measure: (p: Person) => number, useful: (l: Effect[]) => number, bigger = false, keep = 5, armoured = false): Solution[] => {
    const before = measure(me), gain = (after: number) => (bigger ? after - before : before - after), out: Solution[] = [];
    const tree = reach(useful);
    for (const id of tree.ids) {
      const e = entryOf(id);
      if (!e || !(useful(live(e.effects)) > 0) || e.guard) continue;
      const path = tree.path(id), after = measure(change(me, path.flatMap((x) => live(effectsAt(x))))), on = path.slice(0, -1).map(entryOf).filter((x): x is GameEntry => !!x?.effects && useful(live(x.effects)) > 0);
      if (gain(after) <= 1e-6) continue;
      const i = o.at.get(id)!;
      out.push({ kind: 'passive', entry: i, text: `Prends « ${e.name} »${on.length ? `, avec ${on.length} petit${on.length > 1 ? 's' : ''} passif${on.length > 1 ? 's' : ''} utile${on.length > 1 ? 's' : ''} sur le chemin` : ''}`, cost: cost(path), points: path.length, before, after, loses: [], lines: proof(e, useful) });
    }
    // une rune prend la place d'une rune posée : ce que l'ancienne donnait est retiré
    for (const { item, e } of worn) if ((item.sockets?.length || item.free) && e.cls) for (const [k, r] of all.entries()) {
      if (r.kind !== 'rune' || !(useful(live(r.effects, e.cls)) > 0) || (Number(r.sub.match(/niveau (\d+)/)?.[1]) || 0) > build.level || (item.corrupted && NOT_ON_CORRUPTED.has(r.en))) continue;
      const tries = item.free ? [{ s: '', old: undefined, after: measure(change(me, live(r.effects, e.cls))) }] : [...new Set(item.sockets)].filter((s) => s !== r.en).map((s) => { const old = all.find((x) => x.kind === 'rune' && x.en === s); return { s, old, after: measure(change(me, live(r.effects, e.cls), live(old?.effects, e.cls))) }; });
      const best = tries.sort((a, b) => gain(b.after) - gain(a.after))[0];
      if (!best || !(gain(best.after) > 1e-6)) continue;
      const loses = item.free ? [] : runeLines(item, best.old), less = armoured && !item.free && item.runes.some((l) => /increased .*Armour/.test(l)); // l'Armure perdue avec l'ancienne rune n'est pas dans le calcul
      const test = less ? 'Tu perds aussi de l’Armure, qui protège de ces dégâts : le résultat n’est pas calculé.' : '';
      out.push({ kind: 'rune', entry: k, text: `Pose ${r.name} sur ${e.name}`, cost: item.free ? 'dans une châsse vide' : `à la place de ${best.old?.name ?? best.s}`, ...(less ? {} : { before, after: best.after }), loses, lines: proof(r, useful, e.cls), ...(test ? { test } : {}) });
    }
    // une seule rune par nom et par gain ; un passif plus loin que rien n'améliore ne sert à rien
    const rate = (s: Solution) => (s.after === undefined ? 0 : gain(s.after) / (s.points ?? 1.5)), sorted = out.sort((a, b) => rate(b) - rate(a) || (a.points ?? 0) - (b.points ?? 0)), seen = new Set<string>();
    const picked = sorted.filter((s) => { const key = s.kind === 'rune' ? `r${all[s.entry!]!.effects!.map((x) => x.key).join()}` : all[s.entry!]!.name; return !seen.has(key) && !!seen.add(key); }).slice(0, keep);
    const names = new Set(o.items.map((i) => all[i]!.en));
    const uniques = all.flatMap((e, i): Solution[] => {
      if (e.kind !== 'unique' || names.has(e.en) || !(useful(live(e.effects).filter((x) => /^(max|armourTo|regenPct)/.test(x.key))) > 0)) return [];
      const instead = worn.filter((x) => (e.slot === 'Arme' ? x.e.cls === e.cls : x.e.slot === e.slot && (e.slot !== 'Main gauche' || x.e.cls === e.cls))).map((x) => x.i);
      return instead.length ? [{ kind: 'unique', entry: i, text: `Porte ${e.name}`, cost: 'change d’objet', loses: [], lines: proof(e, useful), instead }] : [];
    });
    return [...picked, ...uniques.slice(0, 2)];
  };
  const bare = (l: string) => l.replace(/\[([^\]|]+)(?:\|([^\]]+))?\]/g, (_, k: string, t?: string) => t ?? k).replace(/[+\d.,% ]/g, '');
  /** Lignes de l'objet que donnait cette rune (deux runes pareilles ne font qu'une ligne). */
  const runeLines = (item: BuildItem, old?: GameEntry) => {
    const fr = item.runes.filter((l) => !/^Bonded:/.test(l)).map((l) => frLine(l, lang) ?? l), of = fr.filter((l) => old?.lines.some((x) => bare(x).endsWith(bare(l)))), same = item.sockets!.filter((x) => x === old?.en).length;
    return (of.length || !old ? (of.length ? of : fr) : [`ce que donnait ${old.name}`]).map((l) => (same > 1 ? `une rune sur ${same} de : ${l}` : l));
  };
  const proof = (e: GameEntry, useful: (l: Effect[]) => number, cls?: string) => [...new Set(live(e.effects, cls).filter((x) => useful([x]) > 0).map((x) => e.lines[x.line]!))];
  const defends = (t: Type) => (l: Effect[]) => Math.max(0, resist(me, t) < me.max[t] || sum(l, `max${t}`) > 0 ? sum(l, t.toLowerCase()) : 0) + 5 * Math.max(0, sum(l, `max${t}`)) + Math.max(0, sum(l, `armourTo${t}`)) / 2;
  /** Égide magique : barrière qui prend les dégâts élémentaires des Touches. */
  const shields = (then: (p: Person) => string): Solution[] => reach(() => 0).ids.flatMap((id): Solution[] => {
    const e = entryOf(id);
    if (!e?.guard) return [];
    const path = reach(() => 0).path(id), p = change(me, path.flatMap((x) => live(effectsAt(x)))), size = Math.min(e.guard.max, (p.armour + p.evasion) * e.guard.pct / 100);
    return [{ kind: 'passive', entry: o.at.get(id)!, text: `Prends « ${e.name} » : une barrière d'environ ${whole(size)} encaisse les dégâts élémentaires des Touches à ta place, puis revient après ${nb(e.guard.seconds)} s`, cost: cost(path), points: path.length, loses: [`Armure : ${whole(me.armour)} → ${whole(p.armour)}`], test: then(p) }];
  });

  const out: Problem[] = [], unsure = (t: Type) => (check[t] ? '' : ' Path of Building ne donne pas le même coup maximal que ce calcul : chiffres non vérifiés.');
  // ---- 1. Ce que le build s'inflige lui-même
  for (const g of new Set(o.skills.flatMap((s) => [s.gem, ...s.supports]))) for (const c of all[g]!.costs ?? []) {
    const e = all[g]!;
    if (c.kind === 'hit') {
      const said = terms[c.stack ?? '']?.[1] ?? '', top = Number(said.match(/Maximum (\d+)/)?.[1] ?? 1), secs = Number(said.match(/(\d+) secondes/)?.[1] ?? 0), t = c.type!, name = terms[c.stack ?? '']?.[0] ?? c.stack!;
      const hit = (p: Person, k = top) => taken(p, t, c.v * k), at = Array.from({ length: top }, (_, k) => Math.round(hit(me, k + 1)));
      const wait: Solution[] = top > 1 && secs ? [{ kind: 'play', text: `Attends ${secs} s entre deux utilisations : le cumul retombe et tu ne perds que ${at[0]} de Vie`, cost: 'rien, mais moins de dégâts', before: at.at(-1)!, after: at[0]!, loses: [] }] : [];
      out.push({
        id: `hit-${e.en}`, title: `${e.name} te coûte ${at.at(-1)} de Vie par utilisation`, unit: 'de Vie', sure: check[t],
        detail: `${at.join(' / ')} de Vie à ${at.map((_, k) => k + 1).join(' / ')} cumul${top > 1 ? 's' : ''} de ${name}, soit ${nb(at.at(-1)! / me.life * 100)} % de ta Vie au maximum. Tu régénères ${nb(me.regen)} de Vie par seconde.${unsure(t)}`,
        solutions: [...solve((p) => Math.round(hit(p)), defends(t), false, 4, true), ...shields((p) => `Le jeu doit compter ces dégâts comme une Touche. Barrière vide, tu perdrais ${Math.round(hit(p))} au lieu de ${at.at(-1)}.`), ...wait],
      });
    }
    if (c.kind === 'rage') {
      const drain = (p: Person) => c.v * p.rage * p.life / 100, d = drain(me);
      if (d <= me.regen) continue;
      out.push({
        id: `rage-${e.en}`, title: `${e.name} te retire plus de Vie que tu n'en régénères`, unit: 'de Vie par seconde', sure: true,
        detail: `Rage pleine (${me.rage}), ${e.name} retire ${nb(d)} de Vie par seconde tant que tu ne perds pas de Rage ; tu en régénères ${nb(me.regen)}.`,
        solutions: [...solve((p) => Math.max(0, drain(p) - p.regen), (l) => Math.max(0, sum(l, 'regenPct') + sum(l, 'regen') / me.life * 100), false, 4), { kind: 'play', text: `Éteins ${e.name} quand tu ne frappes pas`, cost: 'tu perds son bonus de Rage', before: d - me.regen, after: 0, loses: [] }],
      });
    }
    if (c.kind === 'use') out.push({ id: `use-${e.en}`, title: `${e.name} retire ${nb(c.v)} % de ta Vie à chaque utilisation`, detail: `Environ ${whole(me.life * c.v / 100)} de Vie. Tu en régénères ${nb(me.regen)} par seconde.`, unit: 'de Vie', sure: true, solutions: [], none: 'Ce coût est un pourcentage : ni résistance ni Armure ne le réduisent.' });
  }
  // ---- 2. Résistances sous le plafond
  for (const t of ['Fire', 'Cold', 'Lightning'] as const) if (me.raw[t] < me.max[t]) out.push({
    id: `res-${t}`, title: `Résistance ${t === 'Fire' ? 'au feu' : t === 'Cold' ? 'au froid' : 'à la foudre'} : ${nb(me.raw[t])} % sur ${me.max[t]} %`, unit: '%', bigger: true, sure: true,
    detail: `Il te manque ${nb(me.max[t] - me.raw[t])} % : tu prends ${nb(((100 - me.raw[t]) / (100 - me.max[t]) - 1) * 100)} % de dégâts de plus qu'au plafond.`,
    solutions: solve((p) => resist(p, t), (l) => Math.max(0, sum(l, t.toLowerCase())), true, 4),
  });
  // ---- 3. Le type de dégâts qui tue le plus vite
  const list = (['Physical', ...TYPES] as const).map((t) => ({ t, v: n[`${t}MaximumHitTaken`] ?? 0 })).filter((x) => x.v > 0).sort((a, b) => a.v - b.v), weakest = list[0];
  const wanted = list.find((x) => x.t === asked && x !== weakest);
  for (const low of list.length > 1 ? [weakest!, ...(wanted ? [wanted] : [])] : []) {
    const t = low.t, others = list.filter((x) => x !== low).map((x) => `${TYPE_FR[x.t]} ${whole(x.v)}`).join(', ');
    out.push({
      id: `weak-${t}`, title: `${low === weakest ? 'Ton point faible : les' : 'Les'} dégâts ${t === 'Chaos' ? 'de chaos' : t === 'Physical' ? 'physiques' : `de ${TYPE_FR[t]}`}`, unit: 'encaissés', bigger: true, sure: t === 'Physical' || check[t],
      detail: `Un seul coup de ${whole(low.v)} te tue, Vie pleine (${others}).${t === 'Physical' ? '' : unsure(t)}`,
      ...(t === 'Physical' ? { solutions: [], none: 'Il faut plus de Vie ou d’Armure : cet effet n’est pas encore calculé ici.' } : { solutions: solve((p) => Math.round(maxHit(p, t, pen(t))), defends(t), true, 5, me.part[t] > 0) }),
    });
  }
  // ---- 4. Rien ne rend la Vie en frappant
  if (!n.LifeLeechGainRate && !n.LifeLeechGainPerHit && (asked === 'recover' || me.regen < me.life * 0.03)) {
    const tree = reach(() => 0), found = tree.ids.flatMap((id) => { const e = entryOf(id), k = e?.roles?.find((r) => r.theme === 'leech' && r.dir === 'give' && /Vie/.test(e.lines[r.line] ?? ''))?.line; return e && k !== undefined ? [{ e, i: o.at.get(id)!, line: e.lines[k]!, path: tree.path(id) }] : []; }).sort((a, b) => a.path.length - b.path.length);
    // runes de Drain sur l'arme tenue, la plus forte que ce niveau permet
    const runes = worn.flatMap(({ item, e }): Solution[] => {
      if (!e.cls || !(item.sockets?.length || item.free) || [...item.mods, ...item.implicits].includes('No Physical Damage')) return [];
      const fit = all.flatMap((r, i) => { const k = r.kind === 'rune' && !(item.corrupted && NOT_ON_CORRUPTED.has(r.en)) && !((Number(r.sub.match(/niveau (\d+)/)?.[1]) || 0) > build.level) ? r.roles?.find((x) => x.theme === 'leech' && x.dir === 'give' && x.on?.includes(e.cls!) && /Vie/.test(r.lines[x.line] ?? '')) : undefined; return k ? [{ r, i, line: r.lines[k.line]!, v: Number(r.lines[k.line]!.match(/([\d.]+)%/)?.[1]) || 0 }] : []; }).sort((a, b) => b.v - a.v)[0];
      if (!fit) return [];
      const old = item.free ? undefined : all.find((x) => x.kind === 'rune' && x.en === item.sockets!.at(-1));
      return [{ kind: 'rune', entry: fit.i, text: `Pose ${fit.r.name} sur ${e.name}`, cost: item.free ? 'dans une châsse vide' : `à la place de ${old?.name ?? item.sockets!.at(-1)}`, loses: item.free ? [] : runeLines(item, old), lines: [fit.line], test: `Vie rendue non calculée : elle dépend des dégâts physiques de cette arme.` }];
    });
    out.push({
      id: 'recover', title: 'Frapper ne te rend pas de Vie', unit: '', sure: true, detail: `Drain de Vie : 0. Il ne reste que ta régénération : ${nb(me.regen)} de Vie par seconde, soit ${nb(me.regen / me.life * 100)} % de ta Vie.`,
      solutions: [...runes, ...found.filter((x, k) => found.findIndex((y) => y.e === x.e) === k).slice(0, 4).map((x): Solution => ({ kind: 'passive', entry: x.i, text: `Prends « ${x.e.name} »`, cost: cost(x.path), points: x.path.length, loses: [], lines: [x.line], test: 'Vie rendue non calculée : elle dépend de tes dégâts.' }))],
      none: 'Aucun passif de Drain de Vie à 9 points ou moins de ton arbre, et aucune châsse libre ou occupée sur une arme à dégâts physiques. Il reste les objets : cherche « Drain » dans l’onglet Chercher.',
    });
  }
  // le plus efficace d'abord ; puis ce qui n'est pas chiffré ; un changement d'objet en dernier
  for (const p of out) p.solutions.sort((a, b) => Number(a.kind === 'unique') - Number(b.kind === 'unique') || Number(a.after === undefined) - Number(b.after === undefined) || (p.bigger ? (b.after ?? 0) - (a.after ?? 0) : (a.after ?? 0) - (b.after ?? 0)));
  // d'abord ce que le build s'inflige, puis ce qui le tue le plus vite
  const order = ['hit', 'rage', 'weak', 'use', 'res', 'recover'];
  return out.sort((a, b) => order.indexOf(a.id.split('-')[0]!) - order.indexOf(b.id.split('-')[0]!));
}
