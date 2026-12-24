import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';
import { afterEach, describe, expect, it } from 'vitest';
import { decodePob } from '../engine/build.ts';
import { loadBuildData, loadLang } from '../engine/loadPatch.ts';
import { buildFileName, importBuild, readCapped, readClipboardBuild, readPlannerFiles, stageFiles, writeBuildFiles, writtenFor } from './builds.ts';

const bd = loadBuildData('0.5.0');
const lang = loadLang('fr');
const fixture = (f: string) => readFileSync(new URL(`../engine/fixtures/${f}`, import.meta.url), 'utf8');
const sha1 = (s: string) => createHash('sha1').update(s).digest('hex');
let dir = '';
const tmp = () => (dir = mkdtempSync(join(tmpdir(), 'overlay-builds-')));
afterEach(() => dir && rmSync(dir, { recursive: true, force: true }));

describe('presse-papiers : code ou lien de build', () => {
  it('liens des sites de PoB2 vers leur code brut', () => {
    expect(readClipboardBuild('https://pobb.in/6DPWD6-3huZ5')).toEqual({ url: 'https://pobb.in/pob/6DPWD6-3huZ5', site: 'pobb.in' });
    expect(readClipboardBuild('https://maxroll.gg/poe2/pob/abc123')).toEqual({ url: 'https://maxroll.gg/poe2/api/pob/abc123', site: 'Maxroll' });
    expect(readClipboardBuild('https://poe.ninja/poe2/pob/abc')).toEqual({ url: 'https://poe.ninja/poe2/pob/raw/abc', site: 'poe.ninja' });
    expect(readClipboardBuild('https://poe2db.tw/pob/abc')).toEqual({ url: 'https://poe2db.tw/pob/abc/raw', site: 'poe2db' });
    expect(readClipboardBuild('https://pastebin.com/AbC12')).toEqual({ url: 'https://pastebin.com/raw/AbC12', site: 'pastebin', quiet: true });
    expect(readClipboardBuild('https://rentry.co/abc')).toEqual({ url: 'https://rentry.co/paste/abc/raw', site: 'rentry', quiet: true });
  });
  it('liens pob.codes, liens de profil pobb.in, et liens finissant par « ?… » ou « #… »', () => {
    expect(readClipboardBuild('https://pob.codes/b/Ab_1-2?ref=x')).toEqual({ url: 'https://api.pob.codes/Ab_1-2/raw', site: 'pob.codes' });
    expect(readClipboardBuild('https://pobb.in/u/auteur/mon-build')).toEqual({ url: 'https://pobb.in/pob/u/auteur/mon-build', site: 'pobb.in' });
    expect(readClipboardBuild('https://pobb.in/Ab12#x')).toEqual({ url: 'https://pobb.in/pob/Ab12', site: 'pobb.in' });
  });
  it('code PoB collé', () => {
    const code = fixture('pob-titan-midnight.txt');
    expect(readClipboardBuild(`  ${code}\n`)).toEqual({ code: code.trim() });
  });
  it('texte ordinaire : rien', () => {
    for (const text of ['bonjour', 'https://www.pathofexile.com/forum', 'Rareté : Rare\nBottes', 'QUJD'.repeat(50), 'A'.repeat(2_000_001)]) {
      expect(readClipboardBuild(text)).toBeNull();
    }
  });
});

describe('liste des builds', () => {
  const a = fixture('pob-titan-seisme-leveling.txt').trim();
  const b = fixture('pob-titan-midnight.txt').trim();
  it('le même code remplace l\'ancien ; un autre code s\'ajoute avec son propre nom', () => {
    const one = importBuild([], a, 'pobb.in', bd, lang);
    expect(importBuild(one, a, 'pobb.in', bd, lang)).toHaveLength(1);
    const two = importBuild(one, b, 'pobb.in', bd, lang);
    expect(two.map((s) => s.name)).toEqual(['Titan Séisme (pobb.in)', 'Titan Envol de minuit (pobb.in)']);
    expect(two[0]).toMatchObject({ site: 'pobb.in', code: a, stage: 0 });
  });
  it('deux codes au même nom : numérotés', () => {
    const edited = importBuild([], a, 'pobb.in', bd, lang);
    edited[0]!.key = 'autre'; // même nom, autre code
    expect(importBuild(edited, a, 'pobb.in', bd, lang).map((s) => s.name)).toEqual(['Titan Séisme (pobb.in)', 'Titan Séisme (pobb.in) (2)']);
  });
  it('fichiers d\'un build : un par étape', () => {
    const [s] = importBuild([], a, 'pobb.in', bd, lang);
    const files = stageFiles(s!, bd, lang);
    expect(Object.keys(files)).toEqual(['Act 2', 'Act 3', 'Act 4', 'Interludes', 'Early Maps'].map((t) => `Overlay - Titan Séisme (pobb.in) - ${t}.build`));
    expect(JSON.parse(files['Overlay - Titan Séisme (pobb.in) - Act 2.build']!).name).toBe('Titan Séisme (pobb.in) - Act 2');
  });
  it('deux étapes au même titre (majuscules à part) : deux fichiers', () => {
    const [s] = importBuild([], a, 'pobb.in', bd, lang);
    const code = deflateSync(decodePob(a).replaceAll('"Act 3"', '"act 2"')).toString('base64');
    expect(Object.keys(stageFiles({ ...s!, code }, bd, lang)).slice(0, 2)).toEqual(['Act 2', 'act 2 (2)'].map((t) => `Overlay - Titan Séisme (pobb.in) - ${t}.build`));
  });
});

describe('fichiers du planificateur du jeu', () => {
  it('écrit un fichier nouveau et retient son empreinte', () => {
    const d = tmp();
    const r = writeBuildFiles(d, { 'a.build': '{}' }, {});
    expect(r).toEqual({ written: { 'a.build': sha1('{}') }, refused: [] });
    expect(readFileSync(join(d, 'a.build'), 'utf8')).toBe('{}');
  });
  it('remplace un fichier à lui resté intact', () => {
    const d = tmp();
    const { written } = writeBuildFiles(d, { 'a.build': '{}' }, {});
    expect(writeBuildFiles(d, { 'a.build': '[1]' }, written).refused).toEqual([]);
    expect(readFileSync(join(d, 'a.build'), 'utf8')).toBe('[1]');
  });
  it('n\'écrase jamais le fichier d\'un autre', () => {
    const d = tmp();
    writeFileSync(join(d, 'b.build'), 'à moi');
    expect(writeBuildFiles(d, { 'b.build': '{}' }, {}).refused).toEqual(['b.build']);
    expect(readFileSync(join(d, 'b.build'), 'utf8')).toBe('à moi');
  });
  it('n\'efface pas un fichier modifié depuis son écriture, efface un fichier intact', () => {
    const d = tmp();
    const { written } = writeBuildFiles(d, { 'a.build': '{}', 'c.build': '{}' }, {});
    writeFileSync(join(d, 'a.build'), 'modifié');
    const r = writeBuildFiles(d, {}, written, ['a.build', 'c.build']);
    expect(r.refused).toEqual(['a.build']);
    expect(existsSync(join(d, 'a.build'))).toBe(true);
    expect(existsSync(join(d, 'c.build'))).toBe(false);
    expect(r.written).toEqual({}); // plus à l'overlay : montré ensuite comme un fichier du joueur, au lieu de rester caché
    expect(readPlannerFiles(d, r.written)).toEqual([{ file: 'a.build', text: 'modifié' }]);
  });
  it('dossier absent (jeu jamais lancé) : tout est refusé, sans erreur', () => {
    const r = writeBuildFiles(join(tmpdir(), 'overlay-builds-absent-xyz'), { 'a.build': '{}' }, {}, ['z.build']);
    expect(r).toEqual({ written: {}, refused: ['a.build', 'z.build'] });
  });
  it('fichiers écrits pour un build, même sous un ancien titre d\'étape ; pas ceux de son homonyme numéroté', () => {
    const written = { 'Overlay - X (pobb.in) - Act 1.build': 'a', 'Overlay - X (pobb.in) - ^7Act 2.build': 'b', 'Overlay - X (pobb.in) (2) - Act 1.build': 'c' };
    expect(writtenFor('X (pobb.in)', written)).toEqual(['Overlay - X (pobb.in) - Act 1.build', 'Overlay - X (pobb.in) - ^7Act 2.build']);
  });
  it('nom de fichier sans caractère interdit par Windows', () => {
    expect(buildFileName('Titan: Séisme', 'Act 2')).toBe('Overlay - Titan_ Séisme - Act 2.build');
  });
});

// Relecture finale du 24/11/2026.
describe('téléchargement', () => {
  it('réponse lue jusqu\'à un plafond, même sans taille annoncée', async () => {
    await expect(readCapped(new Response('abc'), 5)).resolves.toBe('abc');
    await expect(readCapped(new Response('x'.repeat(10)), 5)).rejects.toThrow('réponse trop grande');
  });
});

// Fichiers .build mis dans le dossier par le joueur (Maxroll, Mobalytics…) : lus, jamais modifiés.
describe('fichiers des sites dans le dossier du planificateur', () => {
  it("lit les .build qui ne sont pas de l'overlay, rien d'autre", () => {
    const d = tmp();
    writeFileSync(join(d, 'Overlay - a.build'), '{}');
    writeFileSync(join(d, 'maxroll.build'), '{\"name\":\"x\"}');
    writeFileSync(join(d, 'notes.txt'), 'x');
    writeFileSync(join(d, 'gros.build'), 'x'.repeat(2_000_001));
    expect(readPlannerFiles(d, { 'Overlay - a.build': sha1('{}') })).toEqual([
      { file: 'gros.build', error: 'fichier trop gros' },
      { file: 'maxroll.build', text: '{\"name\":\"x\"}' },
    ]);
    expect(readFileSync(join(d, 'maxroll.build'), 'utf8')).toBe('{\"name\":\"x\"}');
  });
  it('dossier absent : aucun fichier', () => {
    expect(readPlannerFiles(join(tmpdir(), 'overlay-builds-absent-xyz'), {})).toEqual([]);
  });
});
