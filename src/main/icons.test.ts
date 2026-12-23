import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BIG, bigIconList, cellSize, iconList, iconName, MATCHER } from './icons.ts';

describe('images des objets', () => {
  it('taille d\'une case selon l\'écran', () => {
    expect([1440, 1080, 2160].map(cellSize)).toEqual([70, 53, 105]);
  });
  it('orbe simple, supérieure, parfaite : même image, départagées par « II » / « III »', () => {
    const u = 'https://assets.poe.ninja/poe2/items/ex.webp';
    const [{ name }] = iconList({ league: '', at: 0, exPerDiv: 1, ids: {}, items: {}, images: { 'Greater Exalted Orb': u, 'Exalted Orb': u, 'Perfect Exalted Orb': u } }) as unknown as [{ name: string[] }];
    expect([0, 1, 2, 3, 4].map((n) => iconName(name, n))).toEqual(['Exalted Orb', null, 'Greater Exalted Orb', 'Perfect Exalted Orb', null]);
    expect([iconName('Divine Orb', 1), iconName(null, 0)]).toEqual(['Divine Orb', null]);
  });
  it('image partagée par plusieurs objets : aucun nom ; adresse d\'un autre site : ignorée', () => {
    const u = 'https://assets.poe.ninja/poe2/items/';
    const images = { 'Exalted Orb': `${u}ex.webp`, 'Perfect Exalted Orb': `${u}ex.webp`, 'Divine Orb': `${u}div.webp`, X: 'https://ailleurs.example/x.webp' };
    expect(iconList({ league: '', at: 0, exPerDiv: 1, ids: {}, items: {}, images })).toEqual([{ url: `${u}ex.webp`, name: null }, { url: `${u}div.webp`, name: 'Divine Orb' }]);
  });
  it('uniques : taille lue dans l\'adresse, base la plus courante, incertain si l\'autre base vaut un autre prix', () => {
    const url = (w: number, h: number, f: string) => `https://web.poecdn.com/gen/image/${Buffer.from(JSON.stringify([25, 14, { f, w, h, scale: 1 }])).toString('base64')}/x/${f}.png`;
    const item = (div: number, volume: number) => ({ div, volume });
    const images = { 'A|Base': url(2, 3, 'a'), 'A|Runeforged Base': url(2, 3, 'a'), 'B|Base': url(1, 1, 'b'), 'C|Base': url(1, 1, 'c'), 'D|Base': url(1, 1, 'c'), 'E|Base': 'https://ailleurs.example/e.png' };
    const items = { 'A|Base': item(1, 5), 'A|Runeforged Base': item(3, 1), 'B|Base': item(1, 5), 'C|Base': item(1, 5), 'D|Base': item(1, 5), 'E|Base': item(1, 5) };
    expect(bigIconList({ league: '', at: 0, exPerDiv: 1, ids: {}, items, images } as never).map(({ url: _, ...i }) => i)).toEqual([
      { name: 'A|Base', unsure: true, w: 2, h: 3 }, { name: 'B|Base', unsure: false, w: 1, h: 1 }, { name: null, unsure: false, w: 1, h: 1 },
    ]);
  });
  // écran de 1440 de haut : deux objets d'une case et un unique de 2 × 2 cases ; l'objet de gauche a été passé à la touche
  it.runIf(process.platform === 'win32')('retrouve un unique de plusieurs cases, et garde un objet retenu tant qu\'il est à l\'écran', () => {
    const W = 640, H = 1440, dir = mkdtempSync(join(tmpdir(), 'overlay-uniques-'));
    let seed = 11;
    const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    const icon = (n: number) => { const col = Array.from({ length: 300 * n * n }, () => Math.floor(rnd() * 256)); return (x: number, y: number) => (Math.hypot(x - 35 * n, y - 35 * n) < 33 * n ? [0, 1, 2].map((k) => col[(Math.floor(y / 14) * 5 * n + Math.floor(x / 14)) * 3 + k]!) : null); };
    const put = (screen: Buffer, im: ReturnType<typeof icon>, n: number, x0: number, y0: number, back: number[]) => {
      for (let y = 0; y < 70 * n; y++) for (let x = 0; x < 70 * n; x++) { const v = x % 70 && y % 70 && x % 70 < 69 && y % 70 < 69 ? im(x, y) ?? back : [90, 90, 90], o = ((y0 + y) * W + x0 + x) * 4; screen[o] = v[2]!; screen[o + 1] = v[1]!; screen[o + 2] = v[0]!; }
    };
    const model = (im: ReturnType<typeof icon>, n: number, side: number) => { const b = Buffer.alloc(side * side * 4); for (let i = 0; i < side * side; i++) { const v = im(((i % side) + 0.5) * 70 * n / side, (Math.floor(i / side) + 0.5) * 70 * n / side); if (v) b.set([...v, 255], i * 4); } return b; };
    const a = icon(1), other = icon(1), last = icon(1), big = icon(2), wrong = icon(2), navy = [0, 0, 38];
    const draw = (left: ReturnType<typeof icon>, back = navy) => { const s = Buffer.alloc(W * H * 4, 90); put(s, left, 1, 163, 320, back); put(s, other, 1, 233, 320, navy); put(s, big, 2, 303, 320, navy); return s; };
    try {
      writeFileSync(join(dir, 'm.bin'), model(last, 1, 70));
      writeFileSync(join(dir, 'u.bin'), Buffer.concat([wrong, big].flatMap((im) => [Buffer.from([2, 2]), model(im, 2, 2 * BIG)])));
      writeFileSync(join(dir, 'touche.bin'), draw(a, [0, 60, 0])); writeFileSync(join(dir, 'la.bin'), draw(a)); writeFileSync(join(dir, 'parti.bin'), draw(last));
      writeFileSync(join(dir, 't.ps1'), `﻿Add-Type -TypeDefinition @'\n${MATCHER}\n'@
function Px($n) { ,[IO.File]::ReadAllBytes("$PSScriptRoot\\$n.bin") }
[Icons]::Remember((Px 'touche'), ${W}, ${H}, 5, 198, 355)
$r = foreach ($n in 'la', 'la', 'parti') { [void][Icons]::Find((Px $n), ${W}, ${H}, "$PSScriptRoot\\m.bin", 70); '[' + [Icons]::FindBig("$PSScriptRoot\\u.bin") + ',' + [Icons]::Pinned(600, 1400) + ']' }
'[' + ($r -join ',') + ']'`);
      const r = spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', join(dir, 't.ps1')], { encoding: 'utf8' });
      expect(r.stderr).toBe('');
      const unique = [[1, 304, 319, 140, 140]];
      expect(JSON.parse(r.stdout)).toEqual([[unique, [5]], [unique, [5]], [unique, []]]);
    } finally { rmSync(dir, { recursive: true }); }
  }, 30_000);
  // le comparateur est en C# (compilé par PowerShell) : 3 images au hasard, deux posées sur des cases bleu nuit, une troisième case inconnue
  it.runIf(process.platform === 'win32')('retrouve les bons objets à leur place, rien sur une image inconnue', () => {
    const C = 70, W = 400, H = 1440, dir = mkdtempSync(join(tmpdir(), 'overlay-icones-'));
    let seed = 7;
    const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    const icon = () => { // taches de 7 px, coins transparents
      const col = Array.from({ length: 300 }, () => Math.floor(rnd() * 256)), b = Buffer.alloc(C * C * 4);
      for (let i = 0; i < C * C; i++) {
        const x = i % C, y = Math.floor(i / C), p = Math.floor(y / 7) * 10 + Math.floor(x / 7);
        for (let k = 0; k < 3; k++) b[i * 4 + k] = col[p * 3 + k]!;
        b[i * 4 + 3] = Math.hypot(x - 34.5, y - 34.5) < 33 ? 255 : 0;
      }
      return b;
    };
    const known = [icon(), icon(), icon()], screen = Buffer.alloc(W * H * 4, 90);
    const put = (im: Buffer, x0: number, y0: number) => {
      for (let i = 0; i < C * C; i++) {
        const o = ((y0 + Math.floor(i / C)) * W + x0 + (i % C)) * 4, on = im[i * 4 + 3]! > 0;
        if (i % C === 0 || i % C === C - 1 || i < C || i >= C * (C - 1)) continue; // filet gris entre les cases, comme en jeu
        screen[o] = on ? im[i * 4 + 2]! : 38; screen[o + 1] = on ? im[i * 4 + 1]! : 0; screen[o + 2] = on ? im[i * 4]! : 0;
      }
    };
    put(known[2]!, 23, 40); put(known[0]!, 93, 40); put(icon(), 250, 90);
    try {
      writeFileSync(join(dir, 'm.bin'), Buffer.concat(known));
      writeFileSync(join(dir, 'e.bin'), screen);
      writeFileSync(join(dir, 't.ps1'), `﻿Add-Type -TypeDefinition @'\n${MATCHER}\n'@\n[Icons]::Find([IO.File]::ReadAllBytes("$PSScriptRoot\\e.bin"), ${W}, ${H}, "$PSScriptRoot\\m.bin", ${C})`);
      const r = spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', join(dir, 't.ps1')], { encoding: 'utf8' });
      expect(r.stderr).toBe('');
      expect(JSON.parse(r.stdout).sort()).toEqual([[0, 94, 41, 0, 66], [2, 24, 41, 0, 66]]);
    } finally { rmSync(dir, { recursive: true }); }
  }, 30_000);
});
