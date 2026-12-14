import { describe, expect, it } from 'vitest';
import { gamePatch, githubRelease, REPO } from './update.ts';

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
