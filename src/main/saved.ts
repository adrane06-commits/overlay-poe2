// Réglages et builds relus sur le disque : une valeur du mauvais type est ignorée, une par une. Sans ce tri, un fichier
// abîmé mais lisible (« hotkey » devenu un nombre) empêchait l'overlay de démarrer, à chaque lancement.
import type { StoredBuild, Written } from './builds.ts';

export interface Settings { hotkey: string; position?: { x: number; y: number }; buildFiles?: Written; hover?: boolean; market?: boolean; collect?: boolean; account?: string }
export interface Builds { builds: StoredBuild[]; current?: string; fileStages?: Record<string, number> }

const isMap = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const only = <T>(v: Record<string, unknown>, type: string) => Object.fromEntries(Object.entries(v).filter(([, x]) => typeof x === type)) as Record<string, T>;

export function cleanSettings(base: Settings, raw: unknown): Settings {
  if (!isMap(raw)) return base;
  const { position: p, ...rest } = raw, out: Settings = { ...base };
  if (typeof rest.hotkey === 'string' && /^(key|mouse):\d+$/.test(rest.hotkey)) out.hotkey = rest.hotkey;
  if (isMap(p) && Number.isFinite(p.x) && Number.isFinite(p.y)) out.position = { x: p.x as number, y: p.y as number };
  if (isMap(rest.buildFiles)) out.buildFiles = only<string>(rest.buildFiles, 'string');
  for (const k of ['hover', 'market', 'collect'] as const) if (typeof rest[k] === 'boolean') out[k] = rest[k];
  if (typeof rest.account === 'string') out.account = rest.account;
  return out;
}

export function cleanBuilds(raw: unknown): Builds {
  if (!isMap(raw)) return { builds: [] };
  const builds = (Array.isArray(raw.builds) ? raw.builds : []).filter((b): b is StoredBuild => isMap(b) && ['key', 'name', 'site', 'code'].every((k) => typeof b[k] === 'string'))
    .map((b) => ({ ...b, stage: Number.isInteger(b.stage) ? b.stage : 0 }));
  return { builds, ...(typeof raw.current === 'string' ? { current: raw.current } : {}), ...(isMap(raw.fileStages) ? { fileStages: only<number>(raw.fileStages, 'number') } : {}) };
}
