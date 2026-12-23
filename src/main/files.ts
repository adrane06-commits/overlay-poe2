import { renameSync, writeFileSync } from 'node:fs';

/** Écrit à côté puis remplace d'un coup : une coupure en pleine écriture ne laisse pas un fichier à moitié écrit (builds et réglages perdus). */
export function writeWhole(path: string, content: string | Uint8Array): void {
  writeFileSync(`${path}.tmp`, content);
  renameSync(`${path}.tmp`, path);
}
