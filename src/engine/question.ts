// Barre de questions de l'onglet Théorie : des mots français reconnus, sans IA et sans Internet. Pas compris : null, et l'interface le dit.
import { flat, isStyle, THEMES } from './synergy.ts';
import type { Topic } from './survival.ts';
import type { GameEntry } from './types.ts';

/** Classes du jeu : nom français (lignes « point de départ de la Magicienne », danses de classe), attributs de départ (tree.json de Path of Building). */
export const CLASSES: Record<string, { fr: string; colors: string; words: string }> = {
  Ranger: { fr: 'Rôdeuse', colors: 'g', words: 'rodeuse rodeur ranger' }, Huntress: { fr: 'Chasseresse', colors: 'g', words: 'chasseresse chasseuse huntress' },
  Warrior: { fr: 'Guerrier', colors: 'r', words: 'guerrier warrior' }, Duelist: { fr: 'Duelliste', colors: 'rg', words: 'duelliste duelist' }, Mercenary: { fr: 'Mercenaire', colors: 'rg', words: 'mercenaire mercenary merc' },
  Druid: { fr: 'Druide', colors: 'rb', words: 'druide druid' }, Witch: { fr: 'Sorcière', colors: 'b', words: 'sorciere witch' }, Sorceress: { fr: 'Magicienne', colors: 'b', words: 'magicienne sorceress sorc' },
  Shadow: { fr: 'Ombre', colors: 'gb', words: 'ombre shadow' }, Monk: { fr: 'Moine', colors: 'gb', words: 'moine monk' },
};
/** Ce qui est compris. cls : classe ; ascendancy : « Mercenary2 » ; start : fiche citée ; keep : sans changer d'objet. */
export interface Asked { about: 'survival' | 'damage' | 'idea'; said: string; topic?: Topic; theme?: string; start?: number; cls?: string; ascendancy?: string; keep?: true }

// « foulées infernal » = « Foulée infernale » : sans accents, sans pluriel ni e final
const stem = (w: string) => (w.length > 3 ? w.replace(/(?:es|s|e)$/, '') : w);
const words = (s: string) => flat(s).replace(/[^a-z0-9 ]/g, ' ').split(' ').filter(Boolean).map(stem);
const TOPICS: [Topic, RegExp, string][] = [
  ['recover', /\b(drain\w*|leech|regen\w*|recuper\w*|soign\w*|soin|remont\w*)/, 'la récupération de Vie'], ['Chaos', /\bchaos\b/, 'les dégâts de chaos'], ['Physical', /\bphysiques?\b|\bphys\b/, 'les dégâts physiques'],
  ['Fire', /\b(feu|brul\w*)\b/, 'les dégâts de feu'], ['Cold', /\b(froid|glace)\b/, 'les dégâts de froid'], ['Lightning', /\b(foudre|electri\w*)\b/, 'les dégâts de foudre'],
];
const SURVIVE = /\b(surv\w*|meur\w*|mour\w*|mort(?! vivant)|creve|tank\w*|encaiss\w*|solid\w*|fragil\w*|defen\w*|resist\w*|perd\w*|perte|vie|armure|one ?shot|problem\w*|cloche|faible\w*|corrig\w*|(?:prend\w*|subi\w*) (?:trop|beaucoup|moins))\b/;
const COMBO = /\b(synerg\w*|combo\w*|combin\w*|idees?|build\w*|va avec|vont avec|marche avec|marchent avec|associ\w*|theori\w*|jouer|profite\w*|autour)\b/;

export function makeAsk(entries: GameEntry[]): (q: string) => Asked | null {
  // noms de gemmes, d'uniques et de passifs, du plus long au plus court ; un nom d'un seul mot courant (« Rage », « Feu ») serait pris pour un thème
  const kinds = ['gem', 'unique', 'support', 'passive', 'rune'], names = new Map<string, number>(), themes = Object.entries(THEMES).map(([id, t]) => ({ id, key: words(t.fr).join(' '), fr: t.fr })).filter((t) => t.key);
  const taken = new Set([...themes.map((t) => t.key), ...Object.values(CLASSES).flatMap((c) => c.words.split(' ').map(stem))]);
  for (const kind of kinds) entries.forEach((e, i) => { if (e.kind === kind) for (const n of [e.name, e.en]) { const k = words(n).join(' '); if ((k.includes(' ') || (k.length > 4 && (kind === 'gem' || kind === 'unique'))) && !taken.has(k) && !names.has(k) && !SURVIVE.test(flat(n))) names.set(k, i); } });
  const longest = [...names.keys()].sort((a, b) => b.length - a.length);
  const houses = new Map(entries.flatMap((e): [string, string][] => (e.ascendancy ? [[words(e.sub.replace(/^Ascendance /, '')).join(' '), e.ascendancy]] : [])));
  const label = new Map(entries.flatMap((e): [string, string][] => (e.ascendancy ? [[e.ascendancy, e.sub.replace(/^Ascendance /, '')]] : [])));
  return (q) => {
    const text = flat(q).replace(/[^a-z0-9 ]/g, ' ').replace(/ +/g, ' ').trim(), said = ` ${words(q).join(' ')} `, has = (k: string) => said.includes(` ${k} `);
    if (!text) return null;
    // l'ascendance d'abord : « chasseur de sorcières » n'est ni « Chasseur » ni la Sorcière
    const house = [...houses].find(([k]) => has(k)), ascendancy = house?.[1], left = house ? said.replace(` ${house[0]} `, ' ') : said;
    const name = longest.find((k) => left.includes(` ${k} `)), start = name === undefined ? undefined : names.get(name)!;
    const rest = name === undefined ? left : left.replace(` ${name} `, ' ');
    const cls = Object.keys(CLASSES).find((c) => CLASSES[c]!.words.split(' ').some((w) => rest.includes(` ${stem(w)} `))) ?? ascendancy?.replace(/\d.*$/, '');
    const theme = themes.filter((t) => rest.includes(` ${t.key} `)).sort((a, b) => Number(isStyle(a.id)) - Number(isStyle(b.id)) || b.key.length - a.key.length)[0];
    const topic = TOPICS.find(([, re]) => re.test(text)), combo = COMBO.test(text), survive = SURVIVE.test(text) || (topic?.[0] === 'recover');
    const keep = /\b(sans|pas)\b.{0,20}\b(chang\w*|objet|stuff|equipement)/.test(text) ? { keep: true as const } : {};
    const about = [start !== undefined ? entries[start]!.name : '', theme && !(survive && !combo) ? theme.fr : '', ascendancy ? label.get(ascendancy) : cls ? CLASSES[cls]!.fr : ''].filter(Boolean).join(', ');
    // « mes dégâts sont faibles », « faire plus de dégâts » : ceux que l'on fait ; « les dégâts que je prends » : la survie
    const damage = /\b(degats?|dps|tap\w+|frapp\w*|puissan\w*)\b/.test(text), skill = start !== undefined && entries[start]!.kind === 'gem';
    const taken = damage && /\b(subi\w*|pren\w*|encaiss\w*|recoi\w*|recu\w*|meur\w*|mour\w*|surv\w*)\b/.test(text), dealt = damage && !taken && (!survive || /\b(mes|mon|plus de|augment\w*|faire|fai[st]|inflig\w*|tap\w+|frapp\w*)\b/.test(text));
    if (dealt && !combo && !cls && (start === undefined || skill)) return { about: 'damage', said: `Tes dégâts et comment les augmenter${skill ? ` : ${entries[start]!.name}` : ''}`, ...(skill ? { start } : {}), ...keep };
    if ((survive || (taken && !cls && start === undefined)) && !combo) return { about: 'survival', said: `Ce qui met ton build en danger${topic ? ` : ${topic[2]}` : ''}${start !== undefined ? ` (${entries[start]!.name})` : ''}`, ...(topic ? { topic: topic[0] } : {}), ...(start !== undefined ? { start } : {}), ...keep };
    if (start === undefined && !theme && !cls && !combo && !damage) return null;
    return { about: 'idea', said: `Synergies${about ? ` : ${about}` : ''}`, ...(start !== undefined ? { start } : {}), ...(theme ? { theme: theme.id } : {}), ...(cls ? { cls } : {}), ...(ascendancy ? { ascendancy } : {}), ...keep };
  };
}
