// Mises à jour, sans aucune clé (CLAUDE.md, règle 5) : electron-updater lit la dernière version publiée sur le dépôt GitHub public
// (src/main/index.ts) ; githubRelease sert de secours si son téléchargement échoue.

/** a plus récent que b (« 0.0.10 » > « 0.0.9 »). */
function newer(a: string, b: string): boolean {
  const x = a.split('.').map(Number), y = b.split('.').map(Number);
  for (let k = 0; k < 3; k++) if (x[k] !== y[k]) return x[k]! > y[k]!;
  return false;
}

/**
 * Version du jeu publiée par RePoE (texte de version.txt) si elle diffère de celle de nos données, sinon null.
 * Un texte qui n'est pas une version (page d'erreur, vide) ne déclenche rien.
 */
export function gamePatch(published: string, ours: string): string | null {
  const v = published.trim();
  return /^\d+(\.\d+)+$/.test(v) && v !== ours ? v : null;
}

/** Dépôt GitHub public où chaque version est publiée (onglet Releases). */
export const REPO = 'adrane06-commits/overlay-poe2';

/**
 * Dernière version publiée sur GitHub (réponse de l'API releases/latest) si elle est plus récente que `current`, sinon null.
 * Le lien n'est gardé que s'il mène aux versions de ce dépôt : il est ouvert dans le navigateur du joueur.
 */
export function githubRelease(latest: unknown, current: string): { version: string; url: string } | null {
  const { tag_name: tag, html_url: url } = (latest ?? {}) as { tag_name?: unknown; html_url?: unknown };
  const version = typeof tag === 'string' ? /^v?(\d+\.\d+\.\d+)$/.exec(tag)?.[1] : undefined;
  return version && typeof url === 'string' && url.startsWith(`https://github.com/${REPO}/releases/`) && newer(version, current) ? { version, url } : null;
}

