// Suivi de build, côté processus principal : reconnaître un code ou un lien de build copié, garder la liste des builds,
// écrire leurs fichiers .build dans le dossier du planificateur du jeu.
// Règle 1 (CLAUDE.md, exception décidée par le joueur le 24/11/2026) : seuls les fichiers écrits par l'overlay, et restés
// tels qu'il les a écrits, sont remplacés ou effacés. Un fichier d'un autre outil, ou modifié depuis, n'est jamais touché.
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildName, decodePob, parseBuild, toBuildFile } from '../engine/build.ts';
import type { Lang } from '../engine/parseItem.ts';
import type { BuildData } from '../engine/types.ts';

/**
 * Sites dont PoB2 sait télécharger le code brut à partir du lien copié. Repris de PoB2 src/Modules/BuildSiteTools.lua
 * (commit cce19dded62c037ef570ebbcb7080dc18adb83cb, licence MIT). Mobalytics n'y est pas : on copie son code PoB.
 * quiet : site de textes en tout genre (filtres, scripts…) ; si ce n'est pas un build, l'overlay ne dit rien.
 */
export const BUILD_SITES: { label: string; match: RegExp; raw: (id: string) => string; quiet?: true }[] = [
  { label: 'Maxroll', match: /^https:\/\/maxroll\.gg\/poe2\/pob\/([\w-]+)\/?$/, raw: (id) => `https://maxroll.gg/poe2/api/pob/${id}` },
  { label: 'pob.codes', match: /^https:\/\/pob\.codes\/b\/([\w-]+)\/?$/, raw: (id) => `https://api.pob.codes/${id}/raw` },
  { label: 'pobb.in', match: /^https:\/\/pobb\.in\/(?:pob\/)?((?:u\/[\w-]+\/)?[\w-]+)\/?$/, raw: (id) => `https://pobb.in/pob/${id}` },
  { label: 'poe.ninja', match: /^https:\/\/poe2?\.ninja\/(?:poe2\/)?pob\/([\w-]+)\/?$/, raw: (id) => `https://poe.ninja/poe2/pob/raw/${id}` },
  { label: 'poe2db', match: /^https:\/\/poe2db\.tw\/pob\/([\w-]+)\/?$/, raw: (id) => `https://poe2db.tw/pob/${id}/raw` },
  { label: 'pastebin', match: /^https:\/\/pastebin\.com\/(\w+)\/?$/, raw: (id) => `https://pastebin.com/raw/${id}`, quiet: true },
  { label: 'rentry', match: /^https:\/\/rentry\.co\/(\w+)\/?$/, raw: (id) => `https://rentry.co/paste/${id}/raw`, quiet: true },
];
const MAX = 2_000_000; // un code PoB fait quelques dizaines de Ko

/** Code PoB, ou lien d'un des sites ci-dessus (adresse de son code brut) ; null pour tout autre texte. */
export function readClipboardBuild(text: string): { code: string } | { url: string; site: string; quiet?: true } | null {
  const t = text.trim();
  if (!t || t.length > MAX) return null;
  for (const s of BUILD_SITES) {
    const id = t.replace(/[?#].*$/, '').match(s.match)?.[1];
    if (id) return { url: s.raw(id), site: s.label, ...(s.quiet ? { quiet: s.quiet } : {}) };
  }
  if (t.length < 100 || !/^[A-Za-z0-9_\-+/=]+$/.test(t)) return null;
  try {
    decodePob(t);
    return { code: t };
  } catch {
    return null; // base64 qui n'est pas un build PoE2
  }
}

/** Texte d'une réponse, lu morceau par morceau jusqu'à `max` octets : une réponse sans taille annoncée n'est pas lue en entier. */
export async function readCapped(res: Response, max: number): Promise<string> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of res.body ?? []) {
    size += chunk.length;
    if (size > max) throw new Error('réponse trop grande');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

/** Build gardé : le code brut (relu à chaque lancement), d'où il vient, et l'étape choisie par le joueur. */
export interface StoredBuild { key: string; name: string; site: string; code: string; at: string; stage: number }

const sha1 = (s: string) => createHash('sha1').update(s).digest('hex');

/** Liste après import : le même code remplace l'ancien ; un autre s'ajoute, nommé par buildName. Lève l'erreur de lecture. */
export function importBuild(list: StoredBuild[], code: string, site: string, bd: BuildData, lang: Lang): StoredBuild[] {
  const build = parseBuild(decodePob(code), bd, lang);
  const key = sha1(code.trim());
  const at = new Date().toISOString();
  if (list.some((s) => s.key === key)) return list.map((s) => (s.key === key ? { ...s, site, at } : s));
  return [...list, { key, name: buildName(build, site, list.map((s) => s.name)), site, code: code.trim(), at, stage: 0 }];
}

/** `Overlay - <build> - <étape>.build`, sans les caractères que Windows refuse dans un nom de fichier. */
export function buildFileName(name: string, stage: string): string {
  return `Overlay - ${name} - ${stage}.build`.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_');
}

/** Fichiers .build d'un build gardé : un par étape (nom de fichier → contenu JSON). */
export function stageFiles(s: StoredBuild, bd: BuildData, lang: Lang): Record<string, string> {
  const b = parseBuild(decodePob(s.code), bd, lang);
  const taken = new Set<string>(); // deux étapes au même titre : « (2) », sinon l'une effaçait l'autre ; Windows ne distingue pas les majuscules
  return Object.fromEntries(b.stages.map((st) => {
    let title = st.title;
    for (let i = 2; taken.has(buildFileName(s.name, title).toLowerCase()); i++) title = `${st.title} (${i})`;
    taken.add(buildFileName(s.name, title).toLowerCase());
    return [buildFileName(s.name, title), JSON.stringify(toBuildFile(b, st, `${s.name} - ${title}`, lang), null, 2)];
  }));
}

/** Noms des fichiers écrits pour ce build, même sous un titre d'étape qui a changé depuis (autre version de l'overlay). */
export function writtenFor(name: string, written: Written): string[] {
  const start = buildFileName(name, '').replace(/\.build$/, '');
  return Object.keys(written).filter((f) => f.startsWith(start));
}

/** Fichiers écrits par l'overlay : nom → empreinte sha1 du contenu écrit. */
export type Written = Record<string, string>;

/**
 * Écrit `files` et efface `remove` dans `dir`, seulement pour un fichier absent ou resté tel que l'overlay l'a écrit.
 * refused : fichiers laissés tels quels (d'un autre outil, modifiés, dossier absent, erreur d'écriture).
 */
export function writeBuildFiles(dir: string, files: Record<string, string>, written: Written, remove: string[] = []): { written: Written; refused: string[] } {
  const next = { ...written };
  if (!existsSync(dir)) return { written: next, refused: [...Object.keys(files), ...remove] };
  const refused: string[] = [];
  const ours = (path: string, name: string) => !existsSync(path) || next[name] === sha1(readFileSync(path, 'utf8'));
  for (const [name, content] of Object.entries(files)) {
    const path = join(dir, name);
    try {
      if (!ours(path, name)) { refused.push(name); continue; }
      writeFileSync(path, content);
      next[name] = sha1(content);
    } catch {
      refused.push(name);
    }
  }
  for (const name of remove) {
    const path = join(dir, name);
    try {
      if (!ours(path, name)) { refused.push(name); delete next[name]; continue; } // modifié : il est au joueur, et sera montré comme tel
      if (existsSync(path)) unlinkSync(path);
      delete next[name];
    } catch {
      refused.push(name);
    }
  }
  return { written: next, refused };
}

/**
 * Fichiers .build mis dans le dossier du planificateur par le joueur (exportés par Maxroll, Mobalytics…), sans ceux de
 * l'overlay (`written`). Lecture seule : l'overlay ne les modifie ni ne les efface jamais. Triés par nom.
 */
export function readPlannerFiles(dir: string, written: Written): ({ file: string; text: string } | { file: string; error: string })[] {
  let names: string[];
  try {
    names = readdirSync(dir).filter((n) => n.toLowerCase().endsWith('.build') && !(n in written)).sort();
  } catch {
    return []; // dossier absent : jeu jamais lancé
  }
  return names.map((file) => {
    try {
      if (statSync(join(dir, file)).size > MAX) return { file, error: 'fichier trop gros' };
      return { file, text: readFileSync(join(dir, file), 'utf8') };
    } catch (e) {
      return { file, error: (e as Error).message };
    }
  });
}
