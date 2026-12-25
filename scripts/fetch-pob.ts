// Copie le moteur de calcul de Path of Building PoE2 (licence MIT) dans data/moteur/pob : code et données seulement, ni images ni vieux arbres.
// Utilisation, à chaque nouvelle version de Path of Building :
//   git clone --depth 1 https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2 <dossier>
//   node scripts/fetch-pob.ts <dossier>
// luajit.exe vient de scripts/build-luajit.sh. Après une mise à jour : npm test, qui compare ses chiffres à ceux écrits dans de vrais builds.
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const from = process.argv[2], to = join(import.meta.dirname, '..', 'data', 'moteur', 'pob');
if (!from) throw new Error('Donne le dossier du dépôt PathOfBuilding-PoE2.');
const git = (...a: string[]) => execFileSync('git', ['-C', from, ...a], { encoding: 'utf8' }).trim();
const trees = readdirSync(join(from, 'src', 'TreeData')).filter((v) => /^\d+_\d+$/.test(v)).sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).slice(-2);
rmSync(to, { recursive: true, force: true });
mkdirSync(to, { recursive: true });
cpSync(join(from, 'src'), join(to, 'src'), {
  recursive: true,
  filter: (path) => {
    const p = path.slice(join(from, 'src').length + 1).replaceAll('\\', '/');
    if (/^(Export|Assets)(\/|$)/.test(p) || /(^|\/)\./.test(p)) return false;
    const tree = p.match(/^TreeData\/(\d+_\d+)/)?.[1];
    return (!tree || trees.includes(tree)) && (!/\.\w+$/.test(p) || /\.(lua|bin)$/.test(p));
  },
});
cpSync(join(from, 'runtime', 'lua'), join(to, 'lua'), { recursive: true });
cpSync(join(from, 'LICENSE.md'), join(to, 'LICENSE.md'));
cpSync(join(from, 'manifest.xml'), join(to, 'manifest.xml'));
writeFileSync(join(to, 'SOURCE.txt'), `Path of Building PoE2, licence MIT (LICENSE.md)\nhttps://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2\ncommit ${git('rev-parse', 'HEAD')} du ${git('log', '-1', '--format=%cs')}\narbres gardés : ${trees.join(', ')}\nCopié par scripts/fetch-pob.ts, aucun fichier modifié.\n`);
