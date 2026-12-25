// « Encaisser plus » et le plan complet, par le vrai moteur (à part de damage.test.ts pour tourner en même temps). Voir là-bas pour LUAJIT.
import { existsSync } from 'node:fs';
import { afterAll, describe, expect, it } from 'vitest';
import { loadBuildData } from '../engine/loadPatch.ts';
import type { EnginePart, EngineStep } from '../engine/damage.ts';
import { luajit, makeDamage } from './damage.ts';

const ready = !!luajit() && existsSync(luajit()!), bd = loadBuildData('1.0.0');
// Un Chasseur de sorcières en armure lourde, sans passif.
const witchhunter = (nodes: string[] = []) => `<PathOfBuilding2><Build level="80" className="Mercenary" ascendClassName="Witchhunter" mainSocketGroup="1" targetVersion="0_1"/><Tree activeSpec="1"><Spec treeVersion="1_0" classInternalId="9" ascendancyInternalId="Mercenary2" ascendClassId="2" nodes="${nodes.join(',')}"/></Tree>
<Skills activeSkillSet="1"><SkillSet id="1"><Skill enabled="true" mainActiveSkill="1"><Gem enabled="true" nameSpec="Boneshatter" gemId="${Object.keys(bd.gems).find((k) => bd.gems[k]!.en === 'Boneshatter')}" level="16" quality="0" count="1"/></Skill></SkillSet></Skills>
<Items activeItemSet="1"><Item id="1">
Rarity: RARE
Test
Abyssal Cuirass
Item Level: 80
Sockets: S S
Implicits: 0
+100 to maximum Life
200% increased Armour
</Item><Item id="2">
Rarity: RARE
Test
Pointed Maul
Item Level: 80
Sockets: S S
Implicits: 0
</Item><ItemSet id="1"><Slot name="Body Armour" itemId="1"/><Slot name="Weapon 1" itemId="2"/></ItemSet></Items><Config/></PathOfBuilding2>`;

describe.skipIf(!ready)('encaisser plus et plan complet', () => {
  const engine = makeDamage(), other = makeDamage();
  afterAll(() => { engine.stop(); other.stop(); });
  const survive = async (e: typeof engine, xml: string) => { const parts: EnginePart[] = [], load = await e.load(xml, xml, {}); await e.solve(load.main, 'survive', (p) => parts.push(p)); return { parts, main: load.main }; };

  it('niveau de gemme : le plus haut que permet le personnage, même chiffre qu’un build écrit ainsi ; pas les compétences données par un objet', { timeout: 100_000 }, async () => {
    const low = witchhunter().replace('level="16"', 'level="11"'), parts: EnginePart[] = [], load = await other.load('g', low, {});
    await other.solve(load.main, 'damage', (p) => parts.push(p));
    const gems = parts.find((p) => p.part === 'gem')!.list;
    expect(gems.map((g) => [g.en, g.from, g.to])).toEqual([['Boneshatter', 11, 18]]); // niveau 18 : personnage 78 ; niveau 19 : 84
    const again = await other.load('g2', low.replace('level="11"', 'level="18"'), {});
    expect(again.groups.find((g) => g.group === again.main)!.dps).toBeCloseTo(gems[0]!.after, 3);
  });

  it('rare : une ligne changée, même côté, même chiffre qu’un build dont l’objet a cette ligne', { timeout: 100_000 }, async () => {
    const xml = witchhunter().replace('200% increased Armour', '+20 to Strength'), { parts } = await survive(other, xml), rare = parts.find((p) => p.part === 'rare')!.list, arm = rare.filter((f) => f.slot === 'Body Armour');
    expect(arm.length).toBeGreaterThan(0);
    expect(arm.length).toBeLessThanOrEqual(2);
    // la Vie est un préfixe, la Force un suffixe comme les résistances
    for (const f of arm) { expect(f.gone).toHaveLength(1); expect(f.new!.join()).not.toMatch(f.gone![0] === '+20 to Strength' ? /maximum Life|Armour/ : /Resistance|Strength/); }
    const best = arm[0]!, line = best.gone![0]!;
    expect(xml).toContain(`\n${line}\n`);
    const again = await survive(other, xml.replace(`\n${line}\n`, `\n${best.new!.join('\n')}\n`));
    expect(again.parts[0]!.before).toBeCloseTo(best.after, 3);
  });

  it('rare : deux lignes qui peuvent être un seul mod double ne sont pas remplacées', { timeout: 100_000 }, async () => {
    const { parts } = await survive(other, witchhunter());
    expect(parts.find((p) => p.part === 'rare')!.list.filter((f) => f.slot === 'Body Armour')).toEqual([]);
  });

  it('chaque chiffre annoncé est celui du build refait, et le plan laisse le build intact', { timeout: 100_000 }, async () => {
    const { parts, main } = await survive(engine, witchhunter()), was = parts[0]!.was, steps: EngineStep[] = [];
    expect(parts.map((p) => p.part)).toEqual(['passive', 'gem', 'unique', 'rare', 'rune']);
    expect(parts[0]!.before).toBeCloseTo((was.PhysicalMaximumHitTaken! * was.FireMaximumHitTaken! * was.ColdMaximumHitTaken! * was.LightningMaximumHitTaken! * was.ChaosMaximumHitTaken!) ** 0.2, 3);
    // un passif qui donne une compétence (barrière d'Égide magique) compte, avec celui qui l'étend au physique et au chaos
    const ward = parts[0]!.list.find((f) => f.also)!;
    expect([ward.en, ward.alsoEn, ward.path!.length]).toEqual(['Obsessive Rituals', 'Ceremonial Ablution', 4]);
    const [again] = await Promise.all([survive(other, witchhunter(ward.path)), engine.plan(main, (s) => steps.push(s))]);
    expect(again.parts[0]!.before).toBeCloseTo(ward.after, 3); // les mêmes passifs écrits dans un build neuf
    expect(steps.length).toBeGreaterThan(3);
    const score = (s: EngineStep) => s.now.dps! * s.now.survive!;
    steps.slice(1).forEach((s, k) => { expect(score(s)).toBeGreaterThan(score(steps[k]!)); expect(s.now.dps!).toBeGreaterThanOrEqual(steps[k]!.now.dps! * 0.98); expect(s.now.survive!).toBeGreaterThanOrEqual(steps[k]!.now.survive! * 0.98); });
    expect(steps.filter((s) => s.kind === 'passive' && !s.ascendancy).reduce((n, s) => n + s.path!.length, 0)).toBeLessThanOrEqual(8);
    const after: EnginePart[] = [];
    await engine.solve(main, 'survive', (p) => after.push(p));
    const figures = (l: EnginePart[]) => l.map(({ part, before, was, list }) => ({ part, before, was, list })); // sans le numéro de la question
    expect(figures(after)).toEqual(figures(parts));
  });
});
