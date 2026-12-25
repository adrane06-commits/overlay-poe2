import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { copiedStats, readCopied, toEnglish } from './copied.ts';
import { frLine } from './build.ts';
import { isAttackWeapon, itemStats } from './itemstats.ts';
import { slotOf } from './synergy.ts';
import { loadGame, loadLang, loadPatch } from './loadPatch.ts';

const fr = loadLang('fr'), all = loadGame('1.0.0').entries;
const copy = (f: string, base: string, unique = false) => {
  const c = readCopied(readFileSync(new URL(`fixtures/${f}.txt`, import.meta.url), 'utf8'), base, 'x', unique, fr), b = all.find((e) => e.kind === 'base' && e.en === base)!;
  return { c, ...copiedStats(c, { weapon: isAttackWeapon(b.cls), base: b.def, arm: b.arm }) };
};

describe('chiffres d’un objet copié en jeu', () => {
  it('objets réels du joueur : nos totaux sont ceux que le jeu affiche', () => {
    const shield = copy('bouclier-rare', 'Vaal Tower Shield');
    expect([shield.sure, shield.c.shown.armour, shield.stats.fire]).toEqual([true, 400, [37, 37]]);
    const bow = copy('arc-magique', fr.bases['Arc de milicien']!);
    expect([bow.sure, bow.c.shown.phys]).toEqual([true, 93.5]);
    const mail = copy('armure-unique', fr.bases['Cotte de mailles dissimulée']!, true);
    expect([mail.sure, mail.c.shown.armour, mail.c.shown.evasion, mail.stats.spirit, mail.stats.strength]).toEqual([true, 183, 162, [50, 50], [12, 12]]);
    const belt = copy('ceinture-unique', 'Heavy Belt', true);
    expect(belt.stats).toEqual({ strength: [21, 21], dexterity: [22, 22], life: [42, 42] });
    for (const [f, name] of [['bottes-profanees'], ['bottes-corrompues'], ['bottes-marchand']].map(([f]) => [f!, ''] as const)) {
      const text = readFileSync(new URL(`fixtures/${f}.txt`, import.meta.url), 'utf8'), base = text.split('\n').map((l) => fr.bases[l.trim()]).find(Boolean)!;
      expect(copy(f, base).sure, f + name).toBe(true);
    }
  });
  it('un total qui ne colle pas n’est pas cru', () => {
    const { c } = copy('bouclier-rare', 'Vaal Tower Shield');
    expect(copiedStats({ ...c, shown: { armour: 390 } }, { weapon: false, base: [203, 0, 0, 0] }).sure).toBe(false);
  });
  it('tous les textes de mods comparables font l’aller-retour anglais, français, anglais', () => {
    const opt = { arm: { ms: 1000, crit: 0, dmg: {} } }, read = (l: string) => JSON.stringify([itemStats([l], opt), itemStats([l], { base: [100, 100, 100, 100] }), itemStats([l])]);
    const none = read('nothing'), lost: string[] = [];
    let n = 0;
    for (const t of new Set([...loadPatch('1.0.0').mods.values()].flatMap((m) => m.text.split('\n')))) {
      const line = t.replace(/#/g, '7');
      if (read(line) === none) continue;
      n++;
      const f = frLine(line, fr), back = f && toEnglish(f, fr);
      if (!back || read(back) !== read(line)) lost.push(`${line} → ${f} → ${back}`);
    }
    expect(lost).toEqual([]);
    expect(n).toBeGreaterThan(35);
  });
  it('lignes de tous les uniques : mêmes chiffres lus en français qu’en anglais', () => {
    const bad: string[] = [];
    for (const e of all) {
      if (e.kind !== 'unique' || e.varies || !e.stats) continue;
      const lines = e.lines.map((l) => l.replace(/\[([^\]|]+)(?:\|([^\]]+))?\]/g, (_m, k: string, t?: string) => t ?? k).replace(/\((-?[\d.]+)-(-?[\d.]+)\)/g, '$1').replace(/^\+-/, '-'));
      const en = readCopied(lines.map((l) => `{ Modificateur }\n${l}\n--------`).join('\n'), '', '', true, fr).mods.map((m) => m.en ?? '');
      const opt = { weapon: slotOf(e.cls!) === 'Arme', base: e.def, arm: e.arm, piece: e.piece }, got = itemStats(en, opt);
      for (const k of Object.keys(e.stats)) if (!got[k] || (/^(aps|crit|edps|cdps|pMin|armour|evasion|es)$/.test(k) && (got[k]![0] < e.stats[k]![0] - 0.011 || got[k]![0] > e.stats[k]![1] + 0.011))) bad.push(`${e.en} ${k} ${got[k]} / ${e.stats[k]}`);
    }
    expect(bad).toEqual([]);
  });
});
