import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { decodePob, parseBuild } from './build.ts';
import { loadBuildData, loadGame, loadLang } from './loadPatch.ts';
import { advice, flows, lost, ownedOf, pickAdvice } from './mybuild.ts';
import { buildIndex, isStyle, readRoles, slotOf, supports } from './synergy.ts';

const bd = loadBuildData('1.0.0'), lang = loadLang('fr'), ix = buildIndex(loadGame('1.0.0'));
const load = (f: string) => { const b = parseBuild(decodePob(readFileSync(new URL(`fixtures/${f}`, import.meta.url), 'utf8').trim()), bd, lang); return ownedOf(ix, b, b.stages.at(-1)!, bd, lang); };
const titan = load('pob-titan-midnight.txt'), quake = load('pob-titan-seisme-leveling.txt');

describe('idées pour le build importé', () => {
  it('reconnaît toutes les gemmes, la compétence principale, l’arme et l’ascendance', () => {
    for (const [o, main] of [[titan, 'Soaring Midnight'], [quake, 'Earthquake']] as const) {
      expect(o.unknown).toEqual([]);
      expect(o.ix.data.entries[o.skills[o.main]!.gem]!.en).toBe(main);
      expect(o.ascendancy).toBe('Warrior1');
      expect([...o.worn]).toContain('Two Hand Mace');
      expect(o.passives.length).toBeGreaterThan(20);
    }
    expect([...titan.worn]).toContain('TowerShield');
  });

  it('ne change pas les fiches du jeu', () => {
    expect(titan.ix.data.entries.length).toBe(ix.data.entries.length + titan.items.length);
    expect(ix.data.entries).toEqual(loadGame('1.0.0').entries);
  });

  it('chaque idée est utilisable par le build, pas déjà prise, et prouvée par un lien', () => {
    for (const o of [titan, quake]) for (let k = 0; k < o.skills.length; k++) {
      const all = o.ix.data.entries, s = o.skills[k]!, skill = all[s.gem]!, mine = new Set([...o.skills.flatMap((x) => [x.gem, ...x.supports]), ...o.items, ...o.passives]);
      for (const a of advice(o, k)) {
        const e = all[a.entry]!, at = `${skill.en} : ${e.en}`;
        expect(mine.has(a.entry) || !!e.granted, at).toBe(false);
        if (e.kind === 'support') { expect(supports(e, skill), at).toBe(true); expect(s.supports.map((x) => all[x]!.family), at).not.toContain(e.family); }
        if (e.ascendancy) expect(e.ascendancy, at).toBe('Warrior1');
        if (e.slot === 'Arme' || e.slot === 'Main gauche') expect([...o.worn], at).toContain(e.cls);
        if (e.kind === 'unique') { expect(a.instead.every((x) => slotOf(all[x]!.cls!) === e.slot), at).toBe(true); expect(o.items.map((x) => all[x]!.en), at).not.toContain(e.en); }
        expect(a.links.length, at).toBeGreaterThan(0);
        for (const l of a.links) {
          expect([l.from, l.to].filter((x) => x === a.entry).length, at).toBe(1);
          expect(mine.has(l.from === a.entry ? l.to : l.from), at).toBe(true);
          const [g, w] = [[l.from, l.fromLine, 'give'], [l.to, l.toLine, 'want']].map(([i, line, dir]) => all[i as number]!.roles!.find((r) => r.theme === l.theme && r.dir === dir && r.line === line));
          expect(g && w, at).toBeTruthy();
          for (const r of [g!, w!]) if (r.on) expect(r.on.some((c) => o.worn.has(c)), at).toBe(true);
          if (isStyle(l.theme)) expect(l.from, at).toBe(s.gem);
        }
      }
    }
  });

  it('Séisme : les cris consomment des charges d’endurance que rien ne donne, Impact crânien les donne', () => {
    const all = quake.ix.data.entries, f = flows(quake, quake.main).find((x) => x.theme === 'endurance')!;
    expect(f.give).toEqual([]);
    expect(f.want.map((i) => all[i]!.en)).toContain('Seismic Cry');
    const best = advice(quake, quake.main).find((a) => all[a.entry]!.kind === 'passive' && !all[a.entry]!.ascendancy)!;
    expect(all[best.entry]!.name).toBe('Impact crânien');
  });

  it('une proposition par place, un seul niveau par soutien, thème respecté, même tirage pour le même numéro', () => {
    const all = quake.ix.data.entries, list = advice(quake, quake.main), fam = list.map((a) => all[a.entry]!.family).filter(Boolean);
    expect(new Set(fam).size).toBe(fam.length);
    for (let seed = 0; seed < 50; seed++) {
      const p = pickAdvice(quake, list, seed), e = p.map((a) => all[a.entry]!);
      expect(new Set(p).size).toBe(p.length);
      expect([e.filter((x) => x.kind === 'support').length, e.filter((x) => x.kind === 'unique').length, e.filter((x) => x.ascendancy).length]).toEqual([2, 1, 1]);
      expect(pickAdvice(quake, list, seed)).toEqual(p);
    }
    const rage = advice(quake, quake.main, 'rage');
    expect(rage.length).toBeGreaterThan(5);
    expect(rage.every((a) => a.links.every((l) => l.theme === 'rage'))).toBe(true);
  });

  it('petits passifs : reconnus dans le build, jamais proposés', () => {
    for (const o of [titan, quake]) {
      const all = o.ix.data.entries;
      expect(o.passives.filter((i) => all[i]!.kind === 'small').length).toBeGreaterThan(15);
      for (let k = 0; k < o.skills.length; k++) expect(advice(o, k).some((a) => all[a.entry]!.kind === 'small')).toBe(false);
    }
    // un identifiant de l'arbre ne sert qu'à une fiche, et à une seule de plus par classe qui a un autre passif à cet endroit
    const ids = ix.data.entries.flatMap((e) => [...(e.ids ?? []), ...(e.id && e.kind === 'passive' ? [e.id] : [])].map((id) => `${id} ${e.only ?? ''}`));
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBeGreaterThan(3000);
  });

  it('ce que l’on perd : seulement les thèmes dont l’objet est la seule source, et dont autre chose profite', () => {
    const all = titan.ix.data.entries, f = flows(titan, titan.main);
    // le bouclier Nightfall est la seule source de Blocage, dont profite Lever de bouclier
    const shield = titan.items.find((i) => all[i]!.en === 'Nightfall')!;
    const own = lost(titan, titan.main, shield);
    for (const i of titan.items) for (const l of lost(titan, titan.main, i)) {
      expect(f.find((x) => x.theme === l.theme)!.give).toEqual([i]);
      expect(l.want.length > 0 && !l.want.includes(i)).toBe(true);
    }
    const block = f.find((x) => x.theme === 'block')!;
    expect(own.some((l) => l.theme === 'block')).toBe(block.give.length === 1);
  });

  it('ne remplace jamais l’objet qui donne la compétence choisie', () => {
    const all = titan.ix.data.entries, shield = titan.items.find((i) => all[i]!.en === 'Nightfall')!;
    expect(titan.grants.get(shield)!.map((g) => all[g]!.en)).toContain('Soaring Midnight');
    const hand = (k: number) => advice(titan, k).filter((a) => all[a.entry]!.slot === 'Main gauche');
    expect(hand(titan.main)).toEqual([]);
    // pour une autre compétence, l'échange reste possible, et la perte est connue
    const cry = titan.skills.findIndex((s) => all[s.gem]!.en === 'Infernal Cry');
    for (const a of hand(cry)) expect(a.instead).toEqual([shield]);
  });

  it('changer de compétence change les idées', () => {
    const top = (k: number) => advice(quake, k).slice(0, 10).map((a) => a.entry);
    const cry = quake.skills.findIndex((s) => quake.ix.data.entries[s.gem]!.en === 'Seismic Cry');
    expect(top(cry).filter((x) => top(quake.main).includes(x)).length).toBeLessThan(8);
  });

  it('un désavantage ou une exclusion n’est pas un lien', () => {
    expect(readRoles(['30% slower start of Energy Shield Recharge'])).toEqual([]);
    expect(readRoles(['10% increased Reservation Efficiency of non-Minion Skills']).map((r) => r.theme)).not.toContain('minion');
  });
});

describe('passifs remplacés selon la classe', () => {
  const all = ix.data.entries, b = parseBuild(decodePob(readFileSync(new URL('fixtures/pob-titan-midnight.txt', import.meta.url), 'utf8').trim()), bd, lang);
  const names = (className: string, ascendancyId: string | undefined, id: string) => {
    const o = ownedOf(ix, { ...b, className, ascendancyId }, { ...b.stages[0]!, passives: [{ id, weaponSet: 0 }] }, bd, lang);
    return o.passives.map((i) => all[i]!.en);
  };
  const swap = (en: string) => all.find((e) => e.en === en && e.only)!.ids![0]!;
  it('un point commun à deux classes montre celui de la classe du build', () => {
    const at = swap('Natural Essence');
    expect(names('Druid', 'Druid1', at)).toEqual(['Natural Essence']);
    expect(names('', 'Druid1', at)).toEqual(['Natural Essence']); // fichier .build : la classe vient de l'ascendance
    expect(names('Warrior', 'Warrior1', at)).toEqual(['Deadly Swarm']);
  });
  it('Abyssal Lich et Lich', () => {
    const at = swap('Steward of Kulemak');
    expect(names('Witch', 'Witch3b', at)).toEqual(['Steward of Kulemak']);
    expect(names('Witch', 'Witch3', at)).toEqual(['Price of Power']);
  });
  it('aucune idée ne propose le passif d’une autre classe', () => {
    for (const o of [titan, quake]) for (let k = 0; k < o.skills.length; k++) for (const a of advice(o, k)) expect(o.ix.data.entries[a.entry]!.only).toBeUndefined();
  });
});
