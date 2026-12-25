import { describe, expect, it } from 'vitest';
import { ranked, side, solutions, type EnginePart } from './damage.ts';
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
  it('comprend les questions sur les dégâts, sans les confondre avec ceux que l’on prend', () => {
    const ask = makeAsk(all), about = (q: string) => ask(q)?.about;
    for (const q of ['Comment faire plus de dégâts ?', 'mes dégâts sont faibles', 'augmenter mon dps', 'combien de dégâts fait Foulée infernale']) expect([q, about(q)]).toEqual([q, 'damage']);
    for (const q of ['je prends trop de dégâts de feu', 'réduire les dégâts subis', 'pourquoi je meurs', 'survivre aux dégâts de chaos']) expect([q, about(q)]).toEqual([q, 'survival']);
    expect(about('une synergie pour les dégâts de froid')).toBe('idea');
    expect(ask('combien de dégâts fait Foulée infernale')!.start).toBeDefined();
  });
});
