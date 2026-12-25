// Ce que le moteur de Path of Building répond (data/moteur/degats.lua), mis en phrases : avant → après, coût, ce que l'on perd ou gagne à côté.
import type { GameEntry } from './types.ts';

export type Stats = Record<string, number>;
/** gem : la gemme du groupe, quand name est celui d'une créature ou d'une partie de la compétence. */
export interface EngineGroup { group: number; name: string; gem?: string; dps: number; hit: Stats; minion?: true }
export interface EngineLoad { groups: EngineGroup[]; main: number; level: number; boss?: string }
/** en : nom anglais ; path : passifs à prendre ; old : rune ou soutien remplacé ; cond : ne marche que sous une condition que le calcul suppose remplie. */
export interface EngineFind { en: string; id?: string; path?: string[]; ascendancy?: true; old?: string; slot?: string; item?: string; corrupted?: true; lineage?: true; cond?: true; after: number; now: Stats }
export interface EnginePart { part: 'passive' | 'support' | 'unique' | 'rune'; before: number; was: Stats; list: EngineFind[] }
export interface DamageSolution { kind: string; i?: number; text: string; cost: string; change: string; gain: number; loses: string[]; wins: string[]; test?: string; lines: string[] }

export const nice = (n: number) => (Math.abs(n) >= 100 ? Math.round(n) : Math.round(n * 10) / 10).toLocaleString('fr-FR').replace(/\s/g, ' ');
const TYPE: [string, string][] = [['Physical', 'physique'], ['Fire', 'de feu'], ['Cold', 'de froid'], ['Lightning', 'de foudre'], ['Chaos', 'de chaos']];
/** Chiffres comparés : nom, clé du moteur, unité. */
const SIDE: [string, string, string][] = [
  ['Vie', 'Life', ''], ['Bouclier d’énergie', 'EnergyShield', ''], ['Armure', 'Armour', ''], ['Évasion', 'Evasion', ''], ['Esprit', 'Spirit', ''], ['Chances de bloquer', 'EffectiveBlockChance', ' %'],
  ['Résistance au feu', 'FireResist', ' %'], ['Résistance au froid', 'ColdResist', ' %'], ['Résistance à la foudre', 'LightningResist', ' %'], ['Résistance au chaos', 'ChaosResist', ' %'],
  ...TYPE.map(([k, fr]): [string, string, string] => [`Plus gros coup ${fr} encaissé`, `${k}MaximumHitTaken`, '']),
];

/** Ce qui bouge à côté des dégâts, le plus fort d'abord ; les écarts de moins de 1 % ne disent rien. */
export function side(was: Stats, now: Stats): { loses: string[]; wins: string[] } {
  const moved = SIDE.flatMap(([fr, k, unit]) => {
    const a = was[k] ?? 0, b = now[k] ?? 0, big = Math.max(Math.abs(a), Math.abs(b), 1), rate = (b - a) / big;
    // un petit total qui double (22 → 40 d'Évasion) n'aide personne
    return Math.abs(rate) >= 0.01 && (unit || Math.abs(b - a) >= 30) ? [{ rate, text: `${fr} : ${nice(a)} → ${nice(b)}${unit}` }] : [];
  }).sort((a, b) => Math.abs(b.rate) - Math.abs(a.rate));
  const loses = moved.filter((m) => m.rate < 0).slice(0, 5).map((m) => m.text), wins = moved.filter((m) => m.rate > 0).slice(0, 3).map((m) => m.text);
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
const KINDS: Record<EnginePart['part'], string[]> = { passive: ['passive', 'small'], support: ['support'], unique: ['unique'], rune: ['rune'] };

/** find : la fiche d'un passif par son numéro (selon la classe) ; plain : le texte du jeu sans ses marques. */
export function solutions(p: EnginePart, all: GameEntry[], find: (id: string) => number | undefined, plain: (s: string) => string): DamageSolution[] {
  const entry = (en: string, kinds: string[]) => { const i = all.findIndex((e) => e.en === en && kinds.includes(e.kind)); return i < 0 ? undefined : i; };
  const nameOf = (en: string, kinds: string[]) => { const i = entry(en, kinds); return plain(i === undefined ? en : all[i]!.name); };
  return p.list.map((f): DamageSolution => {
    const i = p.part === 'passive' ? find(f.id!) ?? entry(f.en, KINDS.passive) : entry(f.en, KINDS[p.part]), e = i === undefined ? undefined : all[i], name = plain(e?.name ?? f.en), n = f.path?.length ?? 0;
    const { loses, wins } = side(p.was, f.now), where = SLOT[f.slot ?? ''] ?? '', worn = f.item ? nameOf(f.item, ['unique', 'base']) : '';
    const old = f.old && f.old !== 'None' ? f.old : '', oldIndex = old ? entry(old, KINDS[p.part]) : undefined;
    const test = [
      f.cond ? 'Ce soutien demande une condition, t’enlève un effet ou change ta façon de jouer : le chiffre suppose la condition toujours remplie et ne compte pas l’effet perdu. Lis son texte.' : '',
      f.lineage ? 'Soutien de lignée : rare, regarde son prix.' : '', p.part === 'unique' ? 'Calculé avec des valeurs moyennes.' : '',
    ].filter(Boolean).join(' ');
    return {
      kind: p.part, ...(i === undefined ? {} : { i }), gain: f.after - p.before, change: `${nice(p.before)} → ${nice(f.after)} dégâts par seconde (+${nice((f.after / p.before - 1) * 100)} %)`,
      text: p.part === 'passive' ? `Prends « ${name} »` : p.part === 'support' ? `Mets ${name}` : p.part === 'unique' ? `Porte ${name}` : `Pose ${name} sur ${where || worn}`,
      cost: p.part === 'passive' ? `${n} point${n > 1 ? 's' : ''} ${f.ascendancy ? 'd’ascendance' : 'de passif'}` : p.part === 'unique' ? `à la place de ${worn}${where ? ` (${where})` : ''}` : old ? `à la place de ${nameOf(old, KINDS[p.part])}` : p.part === 'rune' ? 'dans une châsse vide' : 'dans une place libre',
      loses, wins, ...(test ? { test } : {}), // un soutien enlevé peut servir à autre chose que les dégâts : son texte est montré aussi
      lines: [...(e?.lines ?? []).slice(0, 6), ...(p.part === 'support' && oldIndex !== undefined ? [`${all[oldIndex]!.name}, enlevé : ${all[oldIndex]!.lines[0] ?? ''}`] : [])].map(plain),
    };
  });
}

/** Le sûr d'abord, ce qui demande une condition ensuite, un changement d'objet en dernier ; la meilleure de chaque sorte passe avant les autres (un seul soutien prend la place enlevée). */
export const ranked = (l: DamageSolution[]) => {
  const tier = (s: DamageSolution) => (s.kind === 'unique' ? 2 : s.test?.startsWith('Ce soutien') ? 1 : 0);
  const sorted = [...l].sort((a, b) => b.gain - a.gain), first = new Set(['passive', 'support', 'rune'].map((k) => sorted.find((s) => s.kind === k && !tier(s))));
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
