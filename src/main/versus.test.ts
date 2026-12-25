import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { decodePob, parseBuild } from '../engine/build.ts';
import { readCopied } from '../engine/copied.ts';
import { loadBuildData, loadGame, loadLang, loadTree } from '../engine/loadPatch.ts';
import { makeGame } from './game.ts';

const bd = loadBuildData('1.0.0'), fr = loadLang('fr'), game = makeGame(loadGame('1.0.0'), loadTree('1.0.0'));
const fixture = (f: string) => readFileSync(new URL(`../engine/fixtures/${f}.txt`, import.meta.url), 'utf8');
const build = parseBuild(decodePob(fixture('pob-titan-midnight').trim()), bd, fr);
const against = (text: string, base: string, unique = false) => game.versus('Titan', build, build.stages.at(-1)!, bd, fr, readCopied(text, base, 'Objet', unique, fr));

describe('objet copié face à celui du build suivi', () => {
  it('bouclier : armure et résistances', () => {
    const v = against(fixture('bouclier-rare'), 'Vaal Tower Shield')!;
    expect(v.against).toHaveLength(1);
    expect(v.against[0]!.diff.map((d) => [d.text, d.sign])).toContainEqual(['+37 % Résistance au feu', 1]);
    expect(v.against[0]!.note).toBeFalsy();
  });
  it('total affiché par le jeu différent du nôtre : pas de chiffre d’armure', () => {
    const v = against(fixture('bouclier-rare').replace(/Armure: 400/, 'Armure: 380'), 'Vaal Tower Shield')!;
    expect(v.against[0]!.diff.some((d) => /Armure/.test(d.text))).toBe(false);
    expect(v.against[0]!.note).toBeTruthy();
  });
  it('effets spéciaux d’un unique : cités, jamais passés sous silence', () => {
    const v = against(fixture('ceinture-unique'), 'Heavy Belt', true)!, item = build.stages.at(-1)!.items.find((i) => i.name === 'Mageblood')!;
    expect(v.against[0]!.rest).toHaveLength(item.mods.length + item.implicits.length); // ici aucune ligne de Mageblood n'est un chiffre
    expect(v.rest.join()).toMatch(/Rare/); // Chasseur de têtes : les mods volés aux monstres rares
  });
  it('rien à comparer : autre sorte d’arme que celle du build', () => {
    expect(against(fixture('arc-magique'), fr.bases['Arc de milicien']!)).toBeNull();
  });
  it('deux bagues dans le build : une comparaison par bague', () => {
    const rings = build.stages.at(-1)!.items.filter((i) => /^Ring/.test(i.slot)).length;
    const v = against("Rareté: Rare\nObjet\nAnneau\n--------\n{ Préfixe }\n+50(40-60) de Vie maximale\n--------", 'Gold Ring')!;
    expect(rings).toBeGreaterThan(1);
    expect(v.against).toHaveLength(rings);
  });
});
