import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'electron-vite';
import { relative, resolve } from 'node:path';

// Dossier release où l'overlay installé cherche ses mises à jour (src/main/update.ts) : relatif à OneDrive quand le projet y est,
// pour marcher aussi sur un autre PC synchronisé ; sinon chemin complet.
const release = resolve('release');
const inOneDrive = process.env.OneDrive ? relative(process.env.OneDrive, release) : '';
const where = inOneDrive && !inOneDrive.startsWith('..') ? { oneDrive: inOneDrive } : { abs: release };

export default defineConfig({ main: { define: { __RELEASE_DIR__: JSON.stringify(where) } }, preload: {}, renderer: { plugins: [vue()] } });
