import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { makeGame } from '../main/game.ts';
import { decodePob, parseBuild } from './build.ts';
import { readCosts, readEffects, readGuard } from './effects.ts';
import { loadBuildData, loadGame, loadLang, loadTree } from './loadPatch.ts';
import { ownedOf } from './mybuild.ts';
import { makeAsk } from './question.ts';
import { survival, type Topic } from './survival.ts';
import { buildIndex } from './synergy.ts';

const bd = loadBuildData('1.0.0'), lang = loadLang('fr'), data = loadGame('1.0.0'), tree = loadTree('1.0.0'), ix = buildIndex(data);
const solve = (xml: string, topic?: Topic) => { const b = parseBuild(xml, bd, lang), s = b.stages.find((x) => x.numbers) ?? b.stages[0]!; return survival(ownedOf(ix, b, s, bd, lang), b, s, tree.links, data.terms, lang, topic); };
const pob = (f: string) => decodePob(readFileSync(new URL(`fixtures/${f}.txt`, import.meta.url), 'utf8').trim());

// Un Chasseur de sorcières réduit à ce qui compte : 13562 d'Armure dont 60 % protègent du feu (30 + 3 × 10 sur l'arbre), Foulée infernale
// donnée par l'épée, Berserk. Les coups maximaux sont ceux que Path of Building calcule pour ces chiffres.
const mini = (more = '', nodes = '372,14655,34090,64870,7120,43131,61973', rune = 'Desert Rune') => `<PathOfBuilding2><Build level="79" className="Mercenary" ascendClassName="Witchhunter" mainSocketGroup="1">
${Object.entries({ Life: 1558, EnergyShield: 22, Armour: 13562, Evasion: 40, LifeRegenRecovery: 28.3, FireResist: 75, FireResistOverCap: 14, ColdResist: 75, ColdResistOverCap: 7, LightningResist: 73, LightningResistOverCap: 0, ChaosResist: 26, ChaosResistOverCap: 0, PhysicalMaximumHitTaken: 2576, FireMaximumHitTaken: 6364, ColdMaximumHitTaken: 5643, LightningMaximumHitTaken: 5267, ChaosMaximumHitTaken: 2120 }).map(([k, v]) => `<PlayerStat stat="${k}" value="${v}"/>`).join('')}</Build>
<Tree activeSpec="1"><Spec treeVersion="1_0" ascendancyInternalId="Mercenary2" nodes="${nodes}"/></Tree>
<Skills activeSkillSet="1"><SkillSet id="1"><Skill enabled="true" mainActiveSkill="1"><Gem enabled="true" nameSpec="Berserk" gemId="${Object.keys(bd.gems).find((k) => bd.gems[k]!.en === 'Berserk')}" level="14" quality="0"/></Skill>
<Skill enabled="true" mainActiveSkill="1" slot="Weapon 1" source="Item:1:Oro&apos;s Sacrifice"><Gem enabled="true" nameSpec="Infernal Step" gemId="Metadata/Items/Gems/SkillGemInfernalStep" level="17" quality="0"/></Skill>
<Skill enabled="true" mainActiveSkill="1" source="Explode"><Gem enabled="true" nameSpec="Explosion" level="1" quality="0"/></Skill></SkillSet></Skills>
<Items activeItemSet="1"><Item id="1">
Rarity: UNIQUE
Oro's Sacrifice
Twilight Longsword
Implicits: 0
No Physical Damage
</Item><Item id="2">
Rarity: RARE
Test Grip
Ornate Mitts
Sockets: S
Rune: ${rune}
Implicits: 1
{enchant}{rune}+14% to Fire Resistance
{range:0.5}+(20-30)% to Cold Resistance
${more}</Item><ItemSet id="1"><Slot name="Weapon 1" itemId="1"/><Slot name="Gloves" itemId="2"/></ItemSet></Items></PathOfBuilding2>`;

describe('ce qui cloche dans un build', () => {
  it('voit la compétence donnée par un objet, sans en faire une gemme à prendre', () => {
    const s = parseBuild(mini(), bd, lang).stages[0]!;
    expect(s.granted!.map((g) => g.gem.name)).toEqual(['Foulée infernale']);
    expect(s.skills.map((g) => g.gem.name)).toEqual(['Berserk']);
    expect(s.items[1]!.exact).toContain('+25% to Cold Resistance');
  });

  it('Foulée infernale : 33 / 100 / 180 de Vie, et la formule redonne les coups maximaux de Path of Building', () => {
    const list = solve(mini())!, p = list[0]!;
    expect(p.title).toBe('Foulée infernale te coûte 180 de Vie par utilisation');
    expect(p.detail).toContain('33 / 100 / 180 de Vie à 1 / 2 / 3 cumuls de Flamme sacrificielle');
    expect(list.every((x) => x.sure)).toBe(true);
    // un build dont les totaux ne collent pas aux lignes lues : annoncé non vérifié
    expect(solve(mini().replace('"6364"', '"9000"'))![0]!.sure).toBe(false);
  });

  it('chaque solution chiffrée améliore vraiment, la meilleure d’abord, et l’attente est proposée', () => {
    for (const xml of [mini(), pob('pob-titan-seisme-leveling'), pob('pob-titan-midnight')]) for (const p of solve(xml)!) {
      const done = p.solutions.filter((s) => s.after !== undefined);
      for (const s of done) expect(p.bigger ? s.after! - s.before! : s.before! - s.after!, `${p.id} ${s.text}`).toBeGreaterThan(0);
      const v = done.filter((s) => s.kind !== 'unique').map((s) => s.after!);
      expect(v).toEqual([...v].sort((a, b) => (p.bigger ? b - a : a - b)));
    }
    expect(solve(mini())![0]!.solutions.find((s) => s.kind === 'play')).toMatchObject({ before: 180, after: 33 });
  });

  it('Égide magique : barrière de 30 % de l’Armure et de l’Évasion après la perte de moitié, 2 points d’ascendance, à tester', () => {
    const s = solve(mini())![0]!.solutions.find((x) => x.text.includes('barrière'))!;
    expect(s.text).toContain("environ 2 040"); // (13562 + 40) / 2 × 30 %
    expect(s.cost).toBe("2 points d'ascendance (tu en as déjà 2 sur 8)");
    expect(s.test).toContain('Touche');
    expect(s.loses[0]).toBe('Armure : 13 562 → 6 781');
  });

  it('une rune retire ce que donnait l’ancienne ; une châsse vide ne coûte rien', () => {
    const rune = (xml: string) => solve(xml)![0]!.solutions.find((s) => s.kind === 'rune')!;
    expect(rune(mini())).toMatchObject({ cost: 'à la place de Rune du Désert', loses: ['14% à la Résistance au feu'] });
    expect(rune(mini('', undefined, 'None'))).toMatchObject({ cost: 'dans une châsse vide', loses: [] });
    // sans marge au-dessus du plafond, retirer la Rune du Désert coûterait 14 % : le calcul le voit
    const tight = solve(mini().replace('stat="FireResistOverCap" value="14"', 'stat="FireResistOverCap" value="0"'))![0]!.solutions.find((s) => s.kind === 'rune');
    expect(tight === undefined || tight.after! > rune(mini()).after!).toBe(true);
  });

  it('Berserk : 46,7 de Vie par seconde à 30 Rage contre 28,3 régénérés', () => {
    expect(solve(mini())!.find((p) => p.id === 'rage-Berserk')!.detail).toContain('46,7 de Vie par seconde');
  });

  it('retrouve le coup maximal de Path of Building pour les quatre types, sur un vrai build', () => {
    const list = solve(pob('pob-titan-seisme-leveling'))!;
    expect(list[0]!).toMatchObject({ id: 'weak-Chaos', sure: true });
    for (const t of ['Fire', 'Cold', 'Lightning', 'Chaos'] as const) expect(solve(pob('pob-titan-seisme-leveling'), t)!.find((p) => p.id === `weak-${t}`)!.sure, t).toBe(true);
  });

  it('Titan : sans « Hulking Form », les petits passifs comptent moins et le chiffre ne colle plus', () => {
    const xml = pob('pob-titan-seisme-leveling'), without = xml.replace(/(?<=[",])30115,?/g, '');
    expect(without).not.toBe(xml);
    expect(solve(without, 'Fire')!.find((p) => p.id === 'weak-Fire')!.sure).toBe(false);
  });

  it('pas de totaux dans le build : ne calcule rien', () => {
    expect(solve(mini().replace(/<PlayerStat[^>]*>/g, ''))).toBeNull();
  });
});

describe('lignes qui se calculent', () => {
  it('garde les lignes sans condition, et celles dont la condition se vérifie sur le build', () => {
    expect(readEffects(['+2% to Maximum Fire Resistance', '+2% to Maximum Fire Resistance while on Low Life', '+2% to Maximum Fire Resistance if you have at least 5 Red Support Gems Socketed', '+(25-50)% of Armour also applies to Fire Damage'])).toEqual([
      { key: 'maxFire', v: 2, line: 0 }, { key: 'maxFire', v: 2, line: 2, need: { color: 'r', n: 5 } }, { key: 'armourToFire', v: 25, line: 3 },
    ]);
    expect(readCosts(['Lose 0.1% of maximum life per rage per second while not losing rage', 'Sacrifices 20% of maximum Life', 'Gain Runic Ward equal to 70% of Sacrificed Life'])).toEqual([{ kind: 'rage', v: 0.1 }, { kind: 'use', v: 20 }]);
    expect(readGuard(['Barrier can take Elemental Damage equal to 30% of your Armour and Evasion Rating, up to a maximum of 5000', 'Barrier recharges after 6.1 seconds'])).toEqual({ pct: 30, max: 5000, seconds: 6.1 });
  });
});

describe('barre de questions', () => {
  const ask = makeAsk(data.entries), named = (q: string) => { const a = ask(q); return a?.start === undefined ? undefined : data.entries[a.start]!.name; };
  it('comprend la survie, avec les fautes du joueur', () => {
    const q = 'Tu sais comment faire pour ne pas perdre de vien avec la compétence foulées infernal ?';
    expect(ask(q)).toMatchObject({ about: 'survival' });
    expect(named(q)).toBe('Foulée infernale');
    expect(ask('comment monter ma résistance à la foudre')).toMatchObject({ about: 'survival', topic: 'Lightning' });
    expect(ask('je veux du drain de vie')).toMatchObject({ about: 'survival', topic: 'recover' });
    expect(ask("sans changer d'objet comment survivre au chaos")).toMatchObject({ about: 'survival', topic: 'Chaos', keep: true });
  });
  it('comprend une synergie : thème, classe, ascendance, pièce', () => {
    expect(ask('une synergie pour le moine avec le gel')).toMatchObject({ about: 'idea', cls: 'Monk', theme: 'freeze' });
    expect(ask('synergie chasseur de sorcières empalement')).toMatchObject({ about: 'idea', cls: 'Mercenary', ascendancy: 'Mercenary2', theme: 'impale' });
    expect(named('quoi mettre avec Séisme')).toBe('Séisme');
    expect(ask('sorciere mort-vivants')).toMatchObject({ about: 'idea', cls: 'Witch' });
  });
  it('dit qu’il n’a pas compris', () => { for (const q of ['', 'bonjour', 'quel temps fait-il', '???']) expect(ask(q), q).toBeNull(); });
});

describe('synergies par classe', () => {
  const g = makeGame(data, tree);
  it('ne propose que des ascendances et des passifs à portée de la classe', () => {
    for (const cls of ['Warrior', 'Sorceress', 'Druid', 'Monk']) for (let seed = 0; seed < 4; seed++) {
      const v = g.idea({ cls, seed: seed * 101 })!;
      expect(v.pieces.length).toBeGreaterThan(2);
      for (const p of v.pieces) { const e = data.entries[p.i]!; if (e.ascendancy) expect(e.ascendancy.startsWith(cls)).toBe(true); else if (e.kind === 'passive') expect(p.need).toMatch(/^\d+ points depuis le départ/); }
    }
  });
});
