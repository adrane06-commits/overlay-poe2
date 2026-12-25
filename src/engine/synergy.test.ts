import { describe, expect, it } from 'vitest';
import { THEMES, buildIndex, compatible, idea, isStyle, linksBetween, makeSearch, partners, plain, readRoles, supports, typesMatch } from './synergy.ts';
import { loadGame, loadTree } from './loadPatch.ts';
import { makeGame } from '../main/game.ts';

const game = loadGame('1.0.0'), ix = buildIndex(game), all = game.entries;
const at = (en: string, kind?: string) => { const i = all.findIndex((e) => e.en === en && (!kind || e.kind === kind)); if (i < 0) throw new Error(`absent : ${en}`); return i; };
const roles = (line: string) => readRoles([line]).map((r) => `${r.theme} ${r.dir}`);

describe('ce qu’une ligne du jeu donne ou ce dont elle profite', () => {
  it('altérations : infliger donne, « contre les ennemis gelés » en profite', () => {
    expect(roles('100% more Freeze Buildup')).toEqual(['freeze give']);
    expect(roles('30% increased Damage with Hits against Chilled Enemies')).toEqual(['chill want']);
    expect(roles('Culling Strike against Frozen Enemies')).toEqual(['freeze want', 'cull give']);
    expect(roles('40% increased Damage against Dazed Enemies')).toEqual(['daze want']);
  });
  it('ressources : gagner donne, « par cumul » et consommer en profitent', () => {
    expect(roles('Gain 3 Rage on Hit')).toEqual(['rage give']);
    expect(roles('Every Rage also grants 1 Life gained per enemy killed')).toEqual(['rage want']);
    expect(roles('60% more Damage per Frenzy Charge Consumed')).toEqual(['frenzy want']);
  });
  it('ce que je subis, ou ce qui est empêché, ne compte pas', () => {
    for (const l of ['40% reduced Freeze Duration on you', 'You cannot be Shocked', 'Supported Skills cannot cause Pin buildup', 'Limit 1 Marked target', 'Lightning Damage from Hits does not Contribute to Shock Chance', 'Explosion and Chilled Ground radius are 2.2 metres']) expect(roles(l), l).toEqual([]);
    for (const l of ['Take 100 Chaos Damage per second per Endurance Charge', 'Every Rage also grants 1% increased physical Damage Taken']) expect(roles(l), l).toEqual([]);
    expect(roles('Enemies you Electrocute have 20% increased Damage taken')).toEqual(['electrocute want']);
    expect(roles('Gain 30 Rage when Critically Hit by an Enemy')).not.toContain('crit want');
  });
  it('« Supports … Skills » dit ce que le soutien accepte, pas une synergie', () => {
    expect(roles('Supports Skills that Freeze enemies.')).toEqual([]);
  });
});

describe('ce qui va ensemble', () => {
  it('types du jeu en notation postfixée', () => {
    expect(typesMatch(['Attack', 'Projectile', 'AND'], new Set(['Attack', 'Projectile']))).toBe(true);
    expect(typesMatch(['Attack', 'Projectile', 'AND'], new Set(['Attack']))).toBe(false);
    expect(typesMatch(['Attack', 'NOT'], new Set(['Spell']))).toBe(true);
    expect(typesMatch(['Slam', 'Hit'], new Set(['Hit']))).toBe(true);
  });
  it('soutiens conseillés par le jeu : acceptés à plus de 95 % (le reste vise les créatures, dont les types ne sont pas dans la gemme)', () => {
    const pairs = all.flatMap((e) => (e.advised ?? []).map((s) => supports(all[s]!, e)));
    expect(pairs.length).toBeGreaterThan(6000);
    expect(pairs.filter(Boolean).length / pairs.length).toBeGreaterThan(0.95);
  });
  it('arme, soutien, ascendance, emplacement', () => {
    const quake = all[at('Earthquake', 'gem')]!, bow = all.find((e) => e.kind === 'unique' && e.weapons?.[0] === 'Bow')!, mace = all.find((e) => e.kind === 'unique' && e.weapons?.[0] === 'Two Hand Mace')!;
    expect([compatible(quake, bow), compatible(quake, mace)]).toEqual([false, true]);
    const fast = all[at('Rapid Attacks I', 'support')]!;
    expect([compatible(quake, fast), compatible(all[at('Fireball', 'gem')]!, fast)]).toEqual([true, false]);
    // classes d'armes des uniques : les mêmes noms que ceux des compétences, sinon jamais proposés
    const used = new Set(all.filter((e) => e.kind === 'gem').flatMap((e) => e.weapons ?? []));
    for (const e of all.filter((x) => x.kind === 'unique' && x.slot === 'Arme' && !/^(?:Wand|Staff|Sceptre)$/.test(x.weapons![0]!))) expect(used.has(e.weapons![0]!), `${e.en} : ${e.weapons}`).toBe(true);
    expect(all.filter((e) => e.kind === 'unique' && e.slot === 'Arme').length).toBeGreaterThan(100);
    const asc = all.filter((e) => e.ascendancy), other = asc.find((e) => e.ascendancy !== asc[0]!.ascendancy)!;
    expect(compatible(asc[0]!, other)).toBe(false);
  });
  it('liens dans le bon sens, avec les deux lignes', () => {
    const fury = at('Fury of the Mountain', 'gem'), abyssus = at('Abyssus', 'unique');
    const l = linksBetween(ix, fury, abyssus).find((x) => x.theme === 'rage')!;
    expect([l.from, l.to]).toEqual([fury, abyssus]);
    expect(plain(all[fury]!.lines[l.fromLine]!)).toMatch(/3 de Rage/);
    expect(plain(all[abyssus]!.lines[l.toLine]!)).toMatch(/Rage/);
    expect(partners(ix, fury).some((p) => p.entry === abyssus)).toBe(true);
    // « Les Alliés dans votre Présence ont… » : rien pour une compétence qui n'a ni créature ni compagnon
    expect(readRoles(['Allies in your Presence have 10% increased Attack Speed']).find((r) => r.theme === 'attackSpeed')!.limits).toContain('Ally');
    expect(linksBetween(ix, at('Earthquake', 'gem'), at('Fixation of Yix', 'unique')).filter((x) => x.theme === 'attackSpeed')).toEqual([]);
  });
});

describe('idées', () => {
  it('300 idées : pièces compatibles deux à deux, chacune reliée, jamais deux fois la même', () => {
    for (let seed = 0; seed < 300; seed++) {
      const x = idea(ix, { seed })!;
      expect(new Set(x.pieces).size).toBe(x.pieces.length);
      expect(x.pieces.length, `idée ${seed}`).toBeGreaterThan(1);
      for (const [k, p] of x.pieces.entries()) {
        for (const q of x.pieces.slice(k + 1)) expect(compatible(all[p]!, all[q]!), `${all[p]!.en} + ${all[q]!.en}`).toBe(true);
        if (k) expect(x.links.some((l) => l.from === p || l.to === p), all[p]!.en).toBe(true);
      }
    }
  }, 30_000); // plusieurs secondes si la machine est occupée
  it('même numéro, même idée ; thème et départ respectés', () => {
    expect(idea(ix, { seed: 7 })).toEqual(idea(ix, { seed: 7 }));
    const quake = at('Earthquake', 'gem');
    expect(idea(ix, { seed: 1, start: quake })!.pieces[0]).toBe(quake);
    for (const t of Object.keys(THEMES).filter((k) => !isStyle(k))) {
      const x = idea(ix, { seed: 3, theme: t });
      if (x && x.pieces.length > 1) expect(x.links.some((l) => l.theme === t), t).toBe(true);
    }
  });
});

describe('recherche', () => {
  const search = makeSearch(game);
  it('français, anglais, sans accents ; le nom exact d’abord', () => {
    const quake = at('Earthquake', 'gem');
    for (const q of ['Séisme', 'seisme', 'EARTHQUAKE']) expect(search(q)[0], q).toBe(quake);
    expect(search("bris d'armure").length).toBeGreaterThan(5);
    expect(search('ennemis gelés', 'unique').every((i) => all[i]!.kind === 'unique')).toBe(true);
    expect(search('   ')).toEqual([]);
    expect(search('zzzz')).toEqual([]);
  });
  it('aucun reste technique dans ce qui est affiché', () => {
    for (const e of all) for (const t of [plain(e.name), e.sub, ...e.lines.map(plain)]) expect(t, e.en).not.toMatch(/undefined|\bDNT\b|\[object|\bNaN\b/);
  });
  it('vues du panneau', () => {
    const g = makeGame(game, loadTree('1.0.0')), quake = at('Earthquake', 'gem'), card = g.card(quake)!;
    expect(card).toMatchObject({ name: 'Séisme', en: 'Earthquake', kind: 'gem', linked: true });
    expect(card.advised.length).toBeGreaterThan(5);
    expect(card.terms.some((t) => t.name === 'Fracas') || card.terms.length > 0).toBe(true);
    expect(g.find('Abyssus')).toBe(at('Abyssus', 'unique'));
    expect([g.card(-1), g.find('rien de tel')]).toEqual([null, null]);
    const near = g.partners(quake);
    expect(Math.max(...['support', 'unique', 'passive', 'rune'].map((k) => near.filter((h) => h.kind === k).length))).toBeLessThanOrEqual(8);
    expect(near.every((h) => h.why)).toBe(true);
  });
});

describe('textes des fiches (game.json)', () => {
  const entries = loadGame('1.0.0').entries;
  it('aucun passif notable ou d’ascendance sans texte ; les passifs à choix montrent leurs options', () => {
    expect(entries.filter((e) => e.kind === 'passive' && !e.lines.length).map((e) => e.en)).toEqual([]);
    const threads = entries.find((e) => e.en === 'Threads of Chaos')!;
    expect(threads.lines).toHaveLength(4);
    expect(threads.roles).toBeUndefined(); // une seule option est prise : Théorie ne compte dessus pour aucune
    expect(entries.find((e) => e.en === 'Weapon Master')!.lines).toEqual(["100 points de passif deviennent des points d'Ensemble d'armes"]);
  });
  it('pas de « {0} » à l’écran, ni dans un nom ni dans un texte', () => {
    expect(entries.filter((e) => /\{\d\}/.test([e.name, ...e.lines].join())).map((e) => e.name)).toEqual([]);
  });
  it('ni colonne de tableau « @20% », ni antislash, ni double espace', () => {
    expect(entries.flatMap((e) => e.lines).filter((l) => /@[+-]?\d|\\|\S {2,}\S/.test(l))).toEqual([]);
  });
});

