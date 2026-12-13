import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { gamePatch, githubRelease, newestInstaller, REPO } from './update.ts';

let dir = '';
const files = (...names: string[]) => {
  dir = mkdtempSync(join(tmpdir(), 'overlay-update-'));
  for (const n of names) writeFileSync(join(dir, n), '');
  return dir;
};
const setup = (v: string) => [`Overlay PoE2 Setup ${v}.exe`, `Overlay PoE2 Setup ${v}.exe.blockmap`];
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('mise à jour depuis le dossier release', () => {
  it('propose le plus récent installateur fini, plus récent que la version lancée', () => {
    const d = files(...setup('0.0.26'), ...setup('0.0.27'), 'builder-debug.yml');
    expect(newestInstaller(d, '0.0.25')).toEqual({ version: '0.0.27', path: join(d, 'Overlay PoE2 Setup 0.0.27.exe') });
  });

  it('rien si la version lancée est la plus récente, ou si l’installateur est en cours d’écriture (pas de .blockmap)', () => {
    expect(newestInstaller(files(...setup('0.0.26')), '0.0.26')).toBeNull();
    rmSync(dir, { recursive: true, force: true });
    expect(newestInstaller(files('Overlay PoE2 Setup 0.0.27.exe'), '0.0.26')).toBeNull();
  });

  it('compare les numéros, pas le texte : 0.0.10 est plus récent que 0.0.9', () => {
    expect(newestInstaller(files(...setup('0.0.10')), '0.0.9')?.version).toBe('0.0.10');
  });

  it('dossier absent : pas de mise à jour, pas d’erreur', () => {
    files();
    expect(newestInstaller(join(dir, 'absent'), '0.0.1')).toBeNull();
  });
});

describe('gamePatch', () => {
  it('signale une version du jeu différente de nos données, ignore un texte qui n’est pas une version', () => {
    expect(gamePatch('0.5.5.8\n', '0.5.5.8')).toBeNull();
    expect(gamePatch('0.5.6.0\n', '0.5.5.8')).toBe('0.5.6.0');
    expect(gamePatch('<html>404</html>', '0.5.5.8')).toBeNull();
    expect(gamePatch('', '0.5.5.8')).toBeNull();
  });
});

describe('mise à jour depuis GitHub (amis du joueur)', () => {
  const page = `https://github.com/${REPO}/releases/tag/v1.0.1`;
  it('propose une version publiée plus récente, avec sa page', () => {
    expect(githubRelease({ tag_name: 'v1.0.1', html_url: page }, '1.0.0')).toEqual({ version: '1.0.1', url: page });
    expect(githubRelease({ tag_name: 'v1.0.10', html_url: page }, '1.0.9')?.version).toBe('1.0.10');
  });
  it('rien si pas plus récente, réponse inattendue, ou lien vers un autre site', () => {
    expect(githubRelease({ tag_name: 'v1.0.0', html_url: page }, '1.0.0')).toBeNull();
    expect(githubRelease({ message: 'Not Found' }, '1.0.0')).toBeNull();
    expect(githubRelease(null, '1.0.0')).toBeNull();
    expect(githubRelease({ tag_name: 'v2.0.0', html_url: 'https://example.com/releases/x' }, '1.0.0')).toBeNull();
  });
});
