// Chiffres comparables d'un objet copié en jeu (client français) : chaque ligne est ramenée à son texte anglais, puis lue par itemstats.ts.
import { itemStats, uncounted, withQuality, type Defence, type Piece, type Stats, type WeaponBase } from './itemstats.ts';
import type { Lang } from './parseItem.ts';

/** baseName : nom anglais ; mods : lignes françaises sans leurs plages, et en anglais (null : texte inconnu, ou bonus pas permanent) ; shown : totaux affichés par le jeu. */
export interface Copied { name: string; baseName: string; unique: boolean; mods: { fr: string; en: string | null }[]; runes: string[]; quality: number; shown: Record<string, number> }

const NUM = /\d+(?:\.\d+)?/g;
/** Le jeu écrit « de Vitesse… » ou « de la Vitesse… », « de Rareté » ou « de la Rareté » selon l'objet : même texte pour nous. */
const key = (l: string) => l.replace(/^[+-](?=[\d#])| \+(?=[\d#])/g, (x) => (x[0] === ' ' ? ' ' : '')).replace(NUM, '#').replace(/’/g, "'").replace(/(^|[ (])(?:de la |de l'|du |des |de |d')/gi, '$1~').toLowerCase();
const inverted = new WeakMap<Lang, Map<string, string>>();
/** Texte français → anglais. Deux textes anglais pour un même texte français : celui qu'itemstats.ts sait lire. */
function english(lang: Lang): Map<string, string> {
  let m = inverted.get(lang);
  if (m) return m;
  m = new Map();
  const reads = (en: string) => Object.keys(itemStats([en.replace(/#/g, '1')], { arm: { ms: 1000, crit: 0, dmg: {} } })).length > 2; // « aps » et « crit » y sont toujours
  const add = (fr: string, en: string) => { const k = key(fr); if (!m!.has(k) || (!reads(m!.get(k)!) && reads(en))) m!.set(k, en); };
  for (const [en, fr] of Object.entries(lang.en ?? {})) add(fr, en);
  // texte sur plusieurs lignes : la copie les donne une par une
  for (const [en, fr] of Object.entries(lang.en ?? {})) {
    const a = en.split('\n'), b = fr.split('\n');
    if (a.length > 1 && a.length === b.length) a.forEach((x, i) => { if (reads(x)) add(b[i]!, x); });
  }
  inverted.set(lang, m);
  return m;
}
/** Une ligne du jeu en anglais, avec ses valeurs ; null si son texte est inconnu. */
export function toEnglish(line: string, lang: Lang): string | null {
  const en = english(lang).get(key(line));
  if (!en) return null;
  const values = line.match(NUM) ?? [];
  let k = 0;
  return `${line.startsWith('-') ? '-' : ''}${en.replace(/#/g, () => values[k++] ?? '#')}`;
}

const TOTALS: [RegExp, string][] = [
  [/^Armure\s*:/, 'armour'], [/^Score d['’]Évasion\s*:/, 'evasion'], [/^Bouclier d['’]énergie\s*:/i, 'es'],
  [/^Chances de Blocage\s*:/i, 'block'],
  [/^Chances de Touche critique\s*:/, 'crit'], [/^Attaques par seconde\s*:/, 'aps'],
];
export function readCopied(text: string, baseName: string, name: string, unique: boolean, lang: Lang): Copied {
  const lines = text.replace(/\r/g, '').split('\n').map((l) => l.trim());
  const out: Copied = { name, baseName, unique, mods: [], runes: [], quality: 0, shown: {} };
  let inMod = false, turns = false; // turns : bonus en alternance (« En alternance toutes les 5 secondes : »), pas permanents
  for (const l of lines) {
    if (l.startsWith('{')) { inMod = true; turns = false; continue; }
    if (l.startsWith('--------') || !l) { inMod = false; continue; }
    const rune = l.match(/^(.*) \((?:rune|enchant)\)$/);
    if (rune) { const en = toEnglish(rune[1]!, lang); if (en) out.runes.push(en); continue; }
    if (inMod || / \(implicit\)$/.test(l)) {
      if (l.startsWith('(')) continue; // texte d'aide du jeu
      const line = l.replace(/ \((?:implicit|fractured|desecrated|crafted)\)$/, '').replace(/(\d)\(-?[\d.]+-+[\d.]+\)/g, '$1');
      turns ||= /^En alternance/.test(line);
      out.mods.push({ fr: line, en: turns ? null : toEnglish(line, lang) });
      continue;
    }
    const q = l.match(/^Qualité\s*:\s*\+?(\d+)/);
    if (q) out.quality = Number(q[1]);
    const phys = l.match(/^Dégâts Physiques\s*:\s*(\d+)-(\d+)/);
    if (phys) out.shown.phys = (Number(phys[1]) + Number(phys[2])) / 2;
    for (const [re, k] of TOTALS) if (re.test(l)) out.shown[k] = Number(l.split(':')[1]!.match(/[\d.]+/)?.[0]);
  }
  return out;
}

/** Ses chiffres sans les runes, les lignes (françaises) qu'ils ne comptent pas, et si nos totaux (runes et qualité comprises) sont bien ceux que le jeu affiche. */
export function copiedStats(c: Copied, opt: { weapon: boolean; base?: Defence; arm?: WeaponBase; piece?: Piece }): { stats: Stats; sure: boolean; rest: string[] } {
  const en = c.mods.map((m) => m.en ?? ''), idle = uncounted(en, opt);
  const stats = itemStats(en, opt), full = withQuality(itemStats([...en, ...c.runes], opt), c.quality);
  const near = (a: number, b: number, by: number) => Math.abs(a - b) <= by + 1e-6;
  const sure = opt.arm
    ? near(full.aps![0], c.shown.aps ?? 0, 0) && near(full.crit![0], c.shown.crit ?? 0, 0) && near((full.pdps?.[0] ?? 0) / full.aps![0], c.shown.phys ?? 0, 1)
    : !opt.base || (['armour', 'evasion', 'es'] as const).every((k) => near(full[k]?.[0] ?? 0, c.shown[k] ?? 0, 1)) && (!opt.piece?.block || near(full.block![0], c.shown.block ?? 0, 0));
  return { stats, sure, rest: c.mods.filter((_, i) => idle[i]).map((m) => m.fr) };
}
