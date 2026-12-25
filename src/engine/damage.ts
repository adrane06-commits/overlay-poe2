// Ce que le moteur de Path of Building répond (data/moteur/degats.lua), mis en phrases : avant → après, coût, ce que l'on perd ou gagne à côté.
import type { GameEntry } from './types.ts';

export type Stats = Record<string, number>;
/** gem : la gemme du groupe, quand name est celui d'une créature ou d'une partie de la compétence. */
export interface EngineGroup { group: number; name: string; gem?: string; dps: number; hit: Stats; minion?: true }
export interface EngineLoad { groups: EngineGroup[]; main: number; level: number; boss?: string }
/** en : nom anglais ; path : passifs à prendre ; old : rune ou soutien remplacé ; cond : ne marche que sous une condition que le calcul suppose remplie. */
/** also : un second passif d'ascendance, pris avec le premier. */
/** from, to : niveau de la gemme ; new, gone : ligne à chercher sur un rare, et celle qu'elle remplace (anglais). */
export interface EngineFind { en: string; from?: number; to?: number; new?: string[]; gone?: string[]; id?: string; also?: string; alsoEn?: string; path?: string[]; ascendancy?: true; old?: string; slot?: string; item?: string; corrupted?: true; lineage?: true; cond?: true; after: number; now: Stats }
/** damage : dégâts ; survive : plus gros coup encaissé, moyenne (géométrique) des cinq types ; plan : les deux. */
export type Goal = 'damage' | 'survive' | 'plan';
export interface EnginePart { part: 'passive' | 'gem' | 'support' | 'unique' | 'rare' | 'rune'; goal?: Goal; before: number; was: Stats; list: EngineFind[] }
/** Un pas du plan, mesuré avec les précédents en place ; plan 0 : le build tel qu'il est. */
export interface EngineStep extends Partial<Omit<EngineFind, 'after' | 'now'>> { plan: number; kind?: EnginePart['part']; now: Stats }
export interface DamageSolution { kind: string; i?: number; text: string; cost: string; change: string; gain: number; loses: string[]; wins: string[]; test?: string; lines: string[] }

export const nice = (n: number) => (Math.abs(n) >= 100 ? Math.round(n) : Math.round(n * 10) / 10).toLocaleString('fr-FR').replace(/\s/g, ' ');
const TYPE: [string, string][] = [['Physical', 'physique'], ['Fire', 'de feu'], ['Cold', 'de froid'], ['Lightning', 'de foudre'], ['Chaos', 'de chaos']];
/** Chiffres comparés : nom, clé du moteur, unité. */
const SIDE: [string, string, string][] = [
  ['Vie', 'Life', ''], ['Bouclier d’énergie', 'EnergyShield', ''], ['Armure', 'Armour', ''], ['Évasion', 'Evasion', ''], ['Esprit', 'Spirit', ''], ['Chances de bloquer', 'EffectiveBlockChance', ' %'], ['Vie régénérée', 'LifeRegenRecovery', ' par seconde'],
  ['Résistance au feu', 'FireResist', ' %'], ['Résistance au froid', 'ColdResist', ' %'], ['Résistance à la foudre', 'LightningResist', ' %'], ['Résistance au chaos', 'ChaosResist', ' %'],
  ...TYPE.map(([k, fr]): [string, string, string] => [`Plus gros coup ${fr} encaissé`, `${k}MaximumHitTaken`, '']),
];

/** Ce qui bouge à côté des dégâts, le plus fort d'abord ; les écarts de moins de 1 % ne disent rien. */
export function side(was: Stats, now: Stats, goal: Goal = 'damage'): { loses: string[]; wins: string[] } {
  const moved = [...SIDE, ...(goal === 'survive' ? [['Dégâts par seconde', 'dps', ''] as [string, string, string]] : [])].flatMap(([fr, k, unit]) => {
    const short = goal === 'damage' ? fr : fr.replace(/^Plus gros coup (.*) encaissé$/, 'Coup $1');
    const a = was[k] ?? 0, b = now[k] ?? 0, big = Math.max(Math.abs(a), Math.abs(b), 1), rate = (b - a) / big;
    // un petit total qui double (22 → 40 d'Évasion) n'aide personne
    return Math.abs(rate) >= 0.01 && (unit || Math.abs(b - a) >= 30) ? [{ rate, text: `${short} : ${nice(a)} → ${nice(b)}${unit}` }] : [];
  }).sort((a, b) => Math.abs(b.rate) - Math.abs(a.rate));
  const loses = moved.filter((m) => m.rate < 0).slice(0, 5).map((m) => m.text), wins = moved.filter((m) => m.rate > 0).slice(0, goal === 'damage' ? 3 : 6).map((m) => m.text);
  for (const [k, fr] of [['ManaCost', 'mana'], ['LifeCost', 'Vie']] as const) {
    const a = was[k] ?? 0, b = now[k] ?? 0;
    if (Math.abs(b - a) >= Math.max(1, a * 0.05)) (b > a ? loses : wins).push(`coût en ${fr} : ${nice(a)} → ${nice(b)}`);
  }
  // la marge au-dessus du plafond ne change rien aujourd'hui, mais elle manquera au prochain changement d'objet
  for (const [k, fr] of [['Fire', 'au feu'], ['Cold', 'au froid'], ['Lightning', 'à la foudre']] as const) {
    const a = was[`${k}ResistOverCap`] ?? 0, b = now[`${k}ResistOverCap`] ?? 0;
    if (a - b >= 5 && now[`${k}Resist`] === was[`${k}Resist`]) loses.push(`marge de résistance ${fr} : ${nice(a)} → ${nice(b)} %`);
  }
  for (const [req, have, fr] of [['ReqStr', 'Str', 'Force'], ['ReqDex', 'Dex', 'Dextérité'], ['ReqInt', 'Int', 'Intelligence']] as const) {
    const lack = (now[req] ?? 0) - (now[have] ?? 0);
    if (lack > 0 && lack > (was[req] ?? 0) - (was[have] ?? 0)) loses.unshift(`il te manquerait ${nice(lack)} de ${fr}`);
  }
  // un objet qui donnait l'Esprit d'une compétence : elle s'éteindrait
  const short = -(now.SpiritUnreserved ?? 0);
  if (short > 0 && short > -(was.SpiritUnreserved ?? 0)) loses.unshift(`il te manquerait ${nice(short)} d’Esprit pour tes compétences actives`);
  return { loses, wins };
}

const SLOT: Record<string, string> = { 'Weapon 1': 'ton arme', 'Weapon 2': 'ta main gauche', Helmet: 'ton casque', 'Body Armour': 'ton armure', Gloves: 'tes gants', Boots: 'tes bottes', Amulet: 'ton amulette', 'Ring 1': 'ta bague 1', 'Ring 2': 'ta bague 2', 'Ring 3': 'ta bague 3', Belt: 'ta ceinture' };
const KINDS: Record<EnginePart['part'], string[]> = { passive: ['passive', 'small'], gem: ['gem'], support: ['support'], unique: ['unique'], rare: [], rune: ['rune'] };

/** find : la fiche d'un passif par son numéro (selon la classe) ; plain : le texte du jeu sans ses marques. */
export function solutions(p: EnginePart, all: GameEntry[], find: (id: string) => number | undefined, plain: (s: string) => string, fr: (line: string) => string = (l) => l): DamageSolution[] {
  const entry = (en: string, kinds: string[]) => { const i = all.findIndex((e) => e.en === en && kinds.includes(e.kind)); return i < 0 ? undefined : i; };
  const nameOf = (en: string, kinds: string[]) => { const i = entry(en, kinds); return plain(i === undefined ? en : all[i]!.name); };
  return p.list.map((f): DamageSolution => {
    const i = p.part === 'passive' ? find(f.id!) ?? entry(f.en, KINDS.passive) : entry(f.en, KINDS[p.part]), e = i === undefined ? undefined : all[i], name = plain(e?.name ?? f.en), n = f.path?.length ?? 0, goal = p.goal ?? 'damage';
    const second = f.also ? find(f.also) ?? entry(f.alsoEn!, KINDS.passive) : undefined, pair = second === undefined ? f.alsoEn : plain(all[second]!.name);
    const { loses, wins } = side(p.was, f.now, goal), where = SLOT[f.slot ?? ''] ?? '', worn = f.item ? nameOf(f.item, ['unique', 'base']) : '';
    const old = f.old && f.old !== 'None' ? f.old : '', oldIndex = old ? entry(old, KINDS[p.part]) : undefined;
    if (p.part === 'support' && old) loses.push(`l’effet de ${nameOf(old, KINDS.support)}`); // il peut servir à autre chose que ces chiffres
    const quote = (l: string[]) => l.map((x) => `« ${fr(x)} »`).join(' et ');
    const test = [
      f.cond ? 'Ce soutien demande une condition, t’enlève un effet ou change ta façon de jouer : le chiffre suppose la condition toujours remplie et ne compte pas l’effet perdu. Lis son texte.' : '',
      f.lineage ? 'Soutien de lignée : rare, regarde son prix.' : '', p.part === 'unique' ? 'Calculé avec des valeurs moyennes.' : '',
      ...(goal === 'damage' ? [] : [...(e?.lines ?? []), ...(second === undefined ? [] : all[second]!.lines)].some((l) => l.includes('Égide magique')) ? ['Le chiffre compte la barrière pleine : elle protège d’un gros coup, moins de beaucoup de petits à la suite.'] : []),
      goal !== 'damage' && (e?.lines ?? []).some((l) => /retirent du \[?.*Mana.* avant/.test(l)) ? 'Le chiffre compte ton Mana plein : à sec, cet effet ne protège plus.' : '',
    ].filter(Boolean).join(' ');
    return {
      kind: p.part, ...(i === undefined ? {} : { i }), gain: f.after - p.before, change: goal === 'plan' ? both(p.was, f.now) : `${nice(p.before)} → ${nice(f.after)} ${goal === 'survive' ? 'de coup encaissé' : 'dégâts par seconde'} (+${nice((f.after / p.before - 1) * 100)} %)`,
      text: p.part === 'rare' ? `Cherche ${quote(f.new!)} sur ${where || f.en}` : p.part === 'passive' ? `Prends « ${name} »${pair ? ` et « ${pair} »` : ''}` : p.part === 'gem' ? `Monte ${name} au niveau ${f.to}` : p.part === 'support' ? `Mets ${name}` : p.part === 'unique' ? `Porte ${name}` : `Pose ${name} sur ${where || worn}`,
      cost: p.part === 'rare' ? (f.gone ? `à la place de ${quote(f.gone)}` : 'dans une place libre') : p.part === 'gem' ? `niveau ${f.from} aujourd’hui` : p.part === 'passive' ? `${n} point${n > 1 ? 's' : ''} ${f.ascendancy ? 'd’ascendance' : 'de passif'}` : p.part === 'unique' ? `à la place de ${worn}${where ? ` (${where})` : ''}` : old ? `à la place de ${nameOf(old, KINDS[p.part])}` : p.part === 'rune' ? 'dans une châsse vide' : 'dans une place libre',
      loses, wins, ...(test ? { test } : {}), // un soutien enlevé peut servir à autre chose que les dégâts : son texte est montré aussi
      lines: [...(e?.lines ?? []).slice(0, 6), ...(second === undefined ? [] : all[second]!.lines.slice(0, 6)), ...(p.part === 'support' && oldIndex !== undefined ? [`${all[oldIndex]!.name}, enlevé : ${all[oldIndex]!.lines[0] ?? ''}`] : [])].map(plain),
    };
  });
}

const both = (a: Stats, b: Stats) => ([['dps', 'dégâts'], ['survive', 'coup encaissé']] as const).filter(([k]) => Math.abs((b[k] ?? 0) / (a[k] || 1) - 1) >= 0.001).map(([k, fr]) => `${fr} ${nice(a[k] ?? 0)} → ${nice(b[k] ?? 0)}`).join(' ; ');

/** Le plan en phrases, dans l'ordre : chaque pas est comparé au précédent. */
export const planned = (steps: EngineStep[], ...rest: Parameters<typeof solutions> extends [EnginePart, ...infer R] ? R : never): DamageSolution[] =>
  steps.slice(1).flatMap((s, k) => solutions({ part: s.kind!, goal: 'plan', before: steps[k]!.now.dps!, was: steps[k]!.now, list: [{ ...s, en: s.en!, after: s.now.dps! }] }, ...rest));

/** La ligne au-dessus des solutions : le plus gros coup de chaque type, ou le plan du début à la fin. */
export const hits = (s: Stats) => TYPE.map(([k, fr]) => `${fr.replace('de ', '')} ${nice(s[`${k}MaximumHitTaken`] ?? 0)}`).join(' ; ');
export function total(steps: EngineStep[]): string {
  if (steps.length < 2) return '';
  const points = (asc: boolean) => steps.filter((s) => s.kind === 'passive' && !!s.ascendancy === asc).reduce((n, s) => n + s.path!.length, 0), n = points(false), a = points(true);
  return `En tout : ${both(steps[0]!.now, steps.at(-1)!.now)}${n ? ` ; ${n} point${n > 1 ? 's' : ''} de passif` : ''}${a ? ` ; ${a} point${a > 1 ? 's' : ''} d’ascendance` : ''}`;
}

/** Le sûr d'abord, ce qui demande une condition ensuite, un changement d'objet en dernier ; la meilleure de chaque sorte passe avant les autres (un seul soutien prend la place enlevée). */
export const ranked = (l: DamageSolution[]) => {
  const rare = l.filter((s) => s.kind === 'rare').sort((a, b) => b.gain - a.gain)[0]; // la meilleure ligne à chercher se voit d'emblée
  const tier = (s: DamageSolution) => (s === rare ? 0 : s.kind === 'unique' || s.kind === 'rare' ? 2 : s.test?.startsWith('Ce soutien') ? 1 : 0);
  const sorted = [...l].sort((a, b) => b.gain - a.gain), first = new Set(['gem', 'passive', 'support', 'rune', 'rare'].map((k) => sorted.find((s) => s.kind === k && !tier(s))));
  return sorted.sort((a, b) => tier(a) - tier(b) || Number(first.has(b)) - Number(first.has(a)) || b.gain - a.gain);
};

/** La ligne sous le chiffre : d'où viennent les dégâts. */
export function explain(g: EngineGroup): string {
  const h = g.hit, out: string[] = [];
  if (h.AverageDamage && h.Speed) out.push(`${nice(h.AverageDamage)} par coup, ${nice(h.Speed)} fois par seconde`);
  if (h.CritChance) out.push(`${nice(h.CritChance)} % de coups critiques (dégâts × ${nice(h.CritMultiplier ?? 0)})`);
  if (h.HitChance && h.HitChance < 100) out.push(`${nice(h.HitChance)} % de chances de toucher`);
  for (const [k, fr] of [['IgniteDPS', 'Embrasement'], ['BleedDPS', 'Saignement'], ['PoisonDPS', 'Poison'], ['CullingDPS', 'Coup de grâce']] as const) if ((h[k] ?? 0) > g.dps * 0.01) out.push(`dont ${fr} ${nice(h[k]!)}`);
  if (g.minion) out.push('créatures comprises, pour cette compétence seulement');
  return out.join(' ; ');
}
