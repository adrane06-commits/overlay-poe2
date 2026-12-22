import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { cellSize, iconList, MATCHER } from './icons.ts';

describe('images des objets', () => {
  it('taille d\'une case selon l\'écran', () => {
    expect([1440, 1080, 2160].map(cellSize)).toEqual([70, 53, 105]);
  });
  it('image partagée par plusieurs objets : aucun nom ; adresse d\'un autre site : ignorée', () => {
    const u = 'https://assets.poe.ninja/poe2/items/';
    const images = { 'Exalted Orb': `${u}ex.webp`, 'Perfect Exalted Orb': `${u}ex.webp`, 'Divine Orb': `${u}div.webp`, X: 'https://ailleurs.example/x.webp' };
    expect(iconList({ league: '', at: 0, exPerDiv: 1, ids: {}, items: {}, images })).toEqual([{ url: `${u}ex.webp`, name: null }, { url: `${u}div.webp`, name: 'Divine Orb' }]);
  });
  // le comparateur est en C# (compilé par PowerShell) : 3 images au hasard, deux posées sur des cases bleu nuit, une troisième case inconnue
  it.runIf(process.platform === 'win32')('retrouve les bons objets à leur place, rien sur une image inconnue', () => {
    const C = 70, W = 400, H = 200, dir = mkdtempSync(join(tmpdir(), 'overlay-icones-'));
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
      expect(JSON.parse(r.stdout).sort()).toEqual([[0, 93, 40], [2, 23, 40]]);
    } finally { rmSync(dir, { recursive: true }); }
  }, 30_000);
});
