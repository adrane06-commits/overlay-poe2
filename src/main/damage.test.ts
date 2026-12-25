// Le vrai moteur de Path of Building, lancé comme dans l'overlay. Hors de Windows il faut un LuaJIT de la bonne version :
// scripts/build-luajit.sh le télécharge ; LUAJIT=<chemin> npm test. Sans lui ces tests sont sautés, et c'est dit.
import { existsSync, readFileSync } from 'node:fs';
import { afterAll, describe, expect, it } from 'vitest';
import { loadBuildData, loadGame, loadLang, loadTree } from '../engine/loadPatch.ts';
import { decodePob, parseBuild } from '../engine/build.ts';
import type { EnginePart } from '../engine/damage.ts';
import { luajit, makeDamage } from './damage.ts';
import { makeGame } from './game.ts';

const ready = !!luajit() && existsSync(luajit()!);
if (!ready) console.warn('Moteur de dégâts NON TESTÉ : pas de LuaJIT (variable LUAJIT).');
const xml = (f: string) => decodePob(readFileSync(new URL(`../engine/fixtures/${f}.txt`, import.meta.url), 'utf8').trim());
const bd = loadBuildData('1.0.0'), lang = loadLang('fr'), game = makeGame(loadGame('1.0.0'), loadTree('1.0.0'));

// Une Sorcière avec une seule compétence de créatures et un sceptre : ni attaque, ni dégâts à soi.
const witch = (spec = 'classInternalId="1" ascendClassId="0"') => `<PathOfBuilding2><Build level="80" className="Witch" mainSocketGroup="1" targetVersion="0_1"/><Tree activeSpec="1"><Spec treeVersion="1_0" ${spec} nodes=""/></Tree>
<Skills activeSkillSet="1"><SkillSet id="1"><Skill enabled="true" mainActiveSkill="1"><Gem enabled="true" nameSpec="Skeletal Sniper" gemId="${Object.keys(bd.gems).find((k) => bd.gems[k]!.en === 'Skeletal Sniper')}" level="16" quality="0" count="1"/></Skill></SkillSet></Skills>
<Items activeItemSet="1"><Item id="1">
Rarity: RARE
Test
Rattling Sceptre
Item Level: 80
Sockets: S S
Implicits: 0
</Item><ItemSet id="1"><Slot name="Weapon 1" itemId="1"/></ItemSet></Items><Config/></PathOfBuilding2>`;

describe.skipIf(!ready)('dégâts par le moteur de Path of Building', () => {
  const engine = makeDamage();
  afterAll(() => engine.stop());

  it('redonne les chiffres de Path of Building, puis des solutions qui augmentent vraiment', { timeout: 60_000 }, async () => {
    const code = xml('pob-titan-seisme-leveling'), b = parseBuild(code, bd, lang), stage = b.stages.find((s) => s.numbers)!;
    const load = await engine.load('a', code, stage.sets!), quake = load.groups.find((g) => g.group === load.main)!;
    expect([quake.name, Math.round(quake.dps), Math.round(quake.hit.AverageDamage!)]).toEqual(['Earthquake', 32825, 27075]);
    expect(await engine.load('a', code, stage.sets!)).toBe(load); // gardé, pas recalculé
    // le code vient d'une version plus ancienne : le panneau le dit
    expect(game.damage('a', 'x', stage, load).warn[0]).toMatch(/autre version de Path of Building/);
    const parts: EnginePart[] = [];
    await engine.solve(load.main, 'damage', (p) => parts.push(p));
    expect(parts.map((p) => p.part)).toEqual(['passive', 'gem', 'support', 'unique', 'rare', 'rune']);
    for (const p of parts) { expect(p.before).toBeCloseTo(quake.dps, 3); expect(p.list.length).toBeGreaterThan(0); for (const f of p.list) expect(f.after).toBeGreaterThan(p.before); }
    const list = game.boost(b, stage, bd, lang, parts).list;
    expect(list.length).toBe(parts.reduce((n, p) => n + p.list.length, 0));
    expect(list.filter((s) => s.i === undefined && s.kind !== 'rare').map((s) => s.text)).toEqual([]); // tout a sa fiche en français, sauf une ligne à chercher
    expect(list.every((s) => /^\d.* → \d.* dégâts par seconde \(\+/.test(s.change))).toBe(true);
    expect(game.damage('a', 'x', stage, load)).toMatchObject({ skills: expect.arrayContaining([expect.objectContaining({ group: load.main, i: expect.any(Number) })]) });
  });

  it('une autre étape du même build a ses propres chiffres', { timeout: 60_000 }, async () => {
    const code = xml('pob-titan-seisme-leveling'), b = parseBuild(code, bd, lang), first = await engine.load('acte 2', code, b.stages[0]!.sets!);
    expect(b.stages[0]!.sets).toEqual({ spec: 1, skills: 1, items: 1, config: 3 });
    const main = first.groups.find((g) => g.group === first.main)!;
    expect(main.dps).toBeGreaterThan(0);
    expect(main.dps).toBeLessThan(20_000);
  });

  it('créatures : nom français, un seul niveau de chaque soutien, Esprit qui manquerait signalé', { timeout: 60_000 }, async () => {
    const b = parseBuild(witch(), bd, lang), stage = b.stages[0]!, load = await engine.load('w', witch(), stage.sets!), parts: EnginePart[] = [];
    const [skill] = game.damage('w', 'x', stage, load).skills;
    expect(skill!.i).toBeDefined();
    expect(skill!.name).not.toMatch(/Skeletal|Minion/);
    await engine.solve(load.main, 'damage', (p) => parts.push(p));
    const list = game.boost(b, stage, bd, lang, parts).list, names = list.filter((s) => s.kind === 'support').map((s) => s.text.replace(/ I+$/, ''));
    expect(new Set(names).size).toBe(names.length);
    expect(list.some((s) => s.kind === 'passive')).toBe(true);
    expect(list.find((s) => s.loses.some((l) => /d’Esprit pour tes compétences actives/.test(l)))?.kind).toBe('unique');
  });

  it('un soutien qui empêche de geler ou qui prend de la Vie est signalé', { timeout: 60_000 }, async () => {
    const xml = witch().replace(/nameSpec="Skeletal Sniper" gemId="[^"]*"/, `nameSpec="Ice Nova" gemId="${Object.keys(bd.gems).find((k) => bd.gems[k]!.en === 'Ice Nova')}"`);
    const load = await engine.load('n', xml, {}), parts: EnginePart[] = [];
    await engine.solve(load.main, 'damage', (p) => parts.push(p));
    const l = parts.find((p) => p.part === 'support')!.list;
    for (const en of ['Elemental Focus', 'Extraction']) expect(l.find((s) => s.en === en)?.cond, en).toBe(true);
  });

  it('un build que Path of Building ne lit pas en entier ne donne aucun chiffre', { timeout: 60_000 }, async () => {
    await expect(engine.load('x', witch('classId="1"'), {})).rejects.toThrow('ne lit pas ce build en entier');
  });

  it('un build illisible ou un arrêt donne une erreur claire, et la suite remarche', { timeout: 60_000 }, async () => {
    await expect(engine.load('b', 'pas un build', {})).rejects.toThrow();
    const waiting = engine.load('c', xml('pob-titan-seisme-leveling'), {});
    engine.cancel();
    await expect(waiting).rejects.toThrow('arrêté');
    expect((await engine.load('c', xml('pob-titan-seisme-leveling'), {})).groups.length).toBeGreaterThan(2);
  });
});

it('sans moteur, une erreur claire', async () => { await expect(makeDamage({ exe: '/rien' }).load('a', '', {})).rejects.toThrow('introuvable'); });
