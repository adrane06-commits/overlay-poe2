import { existsSync, readFileSync } from 'node:fs';
import type { BaseClass, BuildData, Essence, GameData, Icons, Mod, PatchData, Tree } from './types.ts';
import type { Lang } from './parseItem.ts';

// data/ est à deux dossiers du code, que ce soit src/engine (tests) ou out/main (overlay compilé).
export function loadPatch(patch: string): PatchData {
  const read = (f: string) => JSON.parse(readFileSync(new URL(`../../data/patches/${patch}/${f}`, import.meta.url), 'utf8'));
  const mods: Mod[] = read('mods.json').mods;
  const classes: BaseClass[] = read('base_items.json').items;
  const essences: Essence[] = read('essences.json').essences;
  // Couples (classe, niveau) d'essence que poe2db donne et que POE2_HTC n'a pas (Enhancement sur bouclier, Infinite hors armures…),
  // relevés sur poe2db le 12/11/2026, une page par essence et par niveau (INCERTITUDES D3).
  const essExtra: { mods: Mod[]; essences: Record<string, Partial<Essence['tiers']>> } = read('essences_extra.json');
  mods.push(...essExtra.mods);
  for (const e of essences) for (const [level, ids] of Object.entries(essExtra.essences[e.name] ?? {})) e.tiers[level as keyof Essence['tiers']].push(...ids);
  // Ids de stats des mods profanés et d'essence, absents de POE2_HTC, reliés par leur texte anglais (scripts/fetch-data.ts).
  const byText: Record<string, string[]> = read('stats_by_text.json').stats;
  for (const m of mods) if (m.source !== 'normal') for (const t of m.tiers) if (!t.stats.length) t.stats = byText[m.text] ?? [];
  // Mods profanés du jeu absents de POE2_HTC, repris de RePoE (scripts/fetch-data.ts) : ajoutés aux listes de leur classe ;
  // et les stats du jeu pour ceux que POE2_HTC a au même texte mais sans stats ou avec d'autres.
  // Et ceux de POE2_HTC que le jeu n'autorise pas sur la classe (removed, 1.0.0 : boucliers), retirés de sa liste.
  const { classes: extra, stats: fixedStats, removed = {} }: { classes: Record<string, Mod[]>; stats: Record<string, string[]>; removed?: Record<string, string[]> } = read('desecrated_extra.json');
  for (const m of mods) if (fixedStats[m.id]) for (const t of m.tiers) t.stats = fixedStats[m.id]!;
  for (const cls of classes) {
    const pools = cls.pools.desecrated;
    if (pools && removed[cls.id]) for (const side of ['prefixes', 'suffixes'] as const) pools[side] = pools[side].filter((id) => !removed[cls.id]!.includes(id));
    for (const m of extra[cls.id] ?? []) {
      mods.push(m);
      const pool = (cls.pools.desecrated ??= { prefixes: [], suffixes: [] });
      (m.type === 'prefix' ? pool.prefixes : pool.suffixes).push(m.id);
    }
  }
  // Mods « de Sang » de la ligue de la 1.0 (scripts/fetch-league.ts) : hors de toute liste de tirage, pour lire un objet qui en porte un.
  const league: { classes: Record<string, Mod[]>; stats: Record<string, string[]> } | null =
    existsSync(new URL(`../../data/patches/${patch}/conquerors.json`, import.meta.url)) ? read('conquerors.json') : null;
  if (league) mods.push(...Object.values(league.classes).flat());
  return { mods: new Map(mods.map((m) => [m.id, m])), classes, essences, corruption: read('corruption.json'), game: read('version.json').game, ...(league ? { leagueStats: league.stats } : {}) };
}

export function loadBuildData(patch: string): BuildData {
  return JSON.parse(readFileSync(new URL(`../../data/patches/${patch}/build.json`, import.meta.url), 'utf8'));
}

/** Tout le jeu, pour les onglets Chercher et Théorie (scripts/fetch-game.ts). 3 Mo : lu à la première demande. */
export function loadGame(patch: string): GameData {
  return JSON.parse(readFileSync(new URL(`../../data/patches/${patch}/game.json`, import.meta.url), 'utf8'));
}

/** Les passifs qui se touchent sur l'arbre, par paires d'identifiants, et les premiers points de chaque classe. */
export function loadTree(patch: string): Tree {
  return JSON.parse(readFileSync(new URL(`../../data/patches/${patch}/tree.json`, import.meta.url), 'utf8'));
}

export function loadIcons(patch: string): Icons {
  return JSON.parse(readFileSync(new URL(`../../data/patches/${patch}/icons.json`, import.meta.url), 'utf8'));
}

export function loadLang(code: string): Lang {
  return JSON.parse(readFileSync(new URL(`../../data/lang/${code}.json`, import.meta.url), 'utf8'));
}
