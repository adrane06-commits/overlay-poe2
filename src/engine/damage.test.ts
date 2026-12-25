import { describe, expect, it } from 'vitest';
import { planned, ranked, side, solutions, total, type EnginePart, type EngineStep } from './damage.ts';
import { loadGame } from './loadPatch.ts';
import { makeAsk } from './question.ts';
import { plain } from './synergy.ts';

const all = loadGame('1.0.0').entries;
const was = { Life: 1558, Armour: 13562, Evasion: 22, FireResist: 75, FireResistOverCap: 14, FireMaximumHitTaken: 6364, ReqStr: 100, Str: 120 };

describe('solutions de dégâts en phrases', () => {
  it('dit ce que l’on perd à côté, pas les miettes', () => {
    const s = side(was, { ...was, Armour: 7330, Evasion: 40, FireResistOverCap: 0, Life: 1560, ReqStr: 140 });
    expect(s.loses).toEqual(['il te manquerait 20 de Force', 'Armure : 13 562 → 7 330', 'marge de résistance au feu : 14 → 0 %']);
    expect(s.wins).toEqual([]);
    expect(side({ ManaCost: 100, SpiritUnreserved: 10 }, { ManaCost: 120, SpiritUnreserved: -20 }).loses).toEqual(['il te manquerait 20 d’Esprit pour tes compétences actives', 'coût en mana : 100 → 120']);
    expect(side({ ManaCost: 139 }, { ManaCost: 107 }).wins).toEqual(['coût en mana : 139 → 107']);
  });
  it('un soutien à condition passe après les sûrs, un unique en dernier, chacun avec son avertissement', () => {
    const part = (part: EnginePart['part'], f: Partial<EnginePart['list'][0]>): EnginePart => ({ part, before: 100, was, list: [{ en: '', after: 150, now: was, ...f }] });
    const list = ranked([part('unique', { en: 'The Coming Calamity', slot: 'Body Armour', item: 'Glyph Suit', after: 300 }), part('support', { en: "Zerphi's Infamy", old: 'Perpetual Charge', cond: true, lineage: true, after: 200 }), part('rune', { en: 'Idol of Sirrius', slot: 'Gloves', old: 'None', after: 120 })]
      .flatMap((p) => solutions(p, all, () => undefined, plain)));
    expect(list.map((s) => [s.kind, s.text, s.cost])).toEqual([
      ['rune', 'Pose Idole de Sirrius sur tes gants', 'dans une châsse vide'],
      ['support', 'Mets Infamie de Zerphi', 'à la place de Charge perpétuelle'],
      ['unique', 'Porte Le Désastre annoncé', 'à la place de Glyph Suit (ton armure)'],
    ]);
    expect(list[0]!.change).toBe('100 → 120 dégâts par seconde (+20 %)');
    expect(list[1]!.test).toMatch(/toujours remplie.*lignée/);
    expect(list[1]!.lines.at(-1)).toMatch(/^Charge perpétuelle, enlevé : /);
  });
  it('encaisser plus : ce que l’on perd en dégâts, la barrière et le Mana supposés pleins', () => {
    const hit = { ...was, dps: 1000, survive: 4000 }, part: EnginePart = { part: 'passive', goal: 'survive', before: 4000, was: hit, list: [{ en: 'Obsessive Rituals', id: 'a', also: 'b', alsoEn: 'Ceremonial Ablution', path: ['1', '2', '3', '4'], ascendancy: true, after: 9000, now: { ...hit, dps: 900, Armour: 7000 } }] };
    const [s] = solutions(part, all, () => undefined, plain);
    expect([s!.text, s!.cost, s!.change]).toEqual(['Prends « Rituels obsessionnels » et « Ablution cérémonielle »', '4 points d’ascendance', '4 000 → 9 000 de coup encaissé (+125 %)']);
    expect(s!.loses).toEqual(['Armure : 13 562 → 7 000', 'Dégâts par seconde : 1 000 → 900']);
    expect(s!.test).toMatch(/barrière pleine/);
    const rune: EnginePart = { part: 'rune', goal: 'survive', before: 4000, was: hit, list: [{ en: "The Greatwolf's Rune of Willpower", old: 'None', slot: 'Body Armour', after: 4600, now: hit }] };
    expect(solutions(rune, all, () => undefined, plain)[0]!.test).toMatch(/Mana plein/);
  });
  it('gemme à monter : le niveau visé, celui d’aujourd’hui, l’attribut qui manquerait', () => {
    const [s] = solutions({ part: 'gem', before: 100, was, list: [{ en: 'Eviscerate', from: 15, to: 18, after: 125, now: { ...was, ReqStr: 130 } }] }, all, () => undefined, plain);
    expect([s!.text, s!.cost, s!.change, s!.loses]).toEqual(['Monte Éviscération au niveau 18', 'niveau 15 aujourd’hui', '100 → 125 dégâts par seconde (+25 %)', ['il te manquerait 10 de Force']]);
  });
  it('rare : la ligne à chercher et celle qu’elle remplace ; la meilleure se voit avant les uniques', () => {
    const rare: EnginePart = { part: 'rare', before: 100, was, list: [{ en: 'X', slot: 'Amulet', new: ['+2 to Level of all Melee Skills'], gone: ['11% increased Rarity of Items found'], after: 116, now: was }, { en: 'X', slot: 'Gloves', new: ['a', 'b'], after: 105, now: was }] };
    const unique: EnginePart = { part: 'unique', before: 100, was, list: [{ en: "Xoph's Blood", slot: 'Amulet', item: 'X', after: 200, now: was }] };
    expect(ranked([unique, rare].flatMap((p) => solutions(p, all, () => undefined, plain, (l) => l.toUpperCase()))).map((s) => [s.text, s.cost])).toEqual([
      ['Cherche « +2 TO LEVEL OF ALL MELEE SKILLS » sur ton amulette', 'à la place de « 11% INCREASED RARITY OF ITEMS FOUND »'], ['Porte Sang de Xoph', 'à la place de X (ton amulette)'], ['Cherche « A » et « B » sur tes gants', 'dans une place libre']]);
  });
  it('plan : chaque pas comparé au précédent, puis le total', () => {
    const steps: EngineStep[] = [{ plan: 0, now: { dps: 100, survive: 4000 } }, { plan: 1, kind: 'support', en: 'Fire Penetration II', now: { dps: 150, survive: 4000 } }, { plan: 2, kind: 'passive', en: 'In Your Face', id: 'x', path: ['1', '2'], now: { dps: 180, survive: 4400 } }];
    expect(planned(steps, all, () => undefined, plain).map((s) => [s.text, s.cost, s.change])).toEqual([
      ['Mets Pénétration du feu II', 'dans une place libre', 'dégâts 100 → 150'], ['Prends « Dans ta tronche »', '2 points de passif', 'dégâts 150 → 180 ; coup encaissé 4 000 → 4 400']]);
    expect(total(steps)).toBe('En tout : dégâts 100 → 180 ; coup encaissé 4 000 → 4 400 ; 2 points de passif');
  });
  it('comprend les questions sur les dégâts, sans les confondre avec ceux que l’on prend', () => {
    const ask = makeAsk(all), about = (q: string) => ask(q)?.about;
    for (const q of ['Comment faire plus de dégâts ?', 'mes dégâts sont faibles', 'augmenter mon dps', 'combien de dégâts fait Foulée infernale']) expect([q, about(q)]).toEqual([q, 'damage']);
    for (const q of ['je prends trop de dégâts de feu', 'réduire les dégâts subis', 'pourquoi je meurs', 'survivre aux dégâts de chaos']) expect([q, about(q)]).toEqual([q, 'survival']);
    expect(about('une synergie pour les dégâts de froid')).toBe('idea');
    expect(ask('combien de dégâts fait Foulée infernale')!.start).toBeDefined();
  });
});
