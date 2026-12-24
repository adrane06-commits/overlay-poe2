import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BIG, bigIconList, buildIcons, cellSize, iconList, iconName, iconsKey, MATCHER } from './icons.ts';

// Le comparateur est en C# : compilé par PowerShell chez le joueur, par Mono ailleurs s'il est installé (paquet mono-mcs) ; sinon ces tests sont passés.
const windows = process.platform === 'win32', csharp = windows || spawnSync('mcs', ['--version']).status === 0;
/** Exécute `body` (C#, qui renvoie un texte JSON ; `dir` : le dossier) avec le comparateur. */
function run(dir: string, body: string) {
  const code = `${MATCHER}\npublic static class Program {\n  static byte[] Px(string n) { return File.ReadAllBytes(Path.Combine(dir, n + ".bin")); }\n  static string dir;\n  public static string Run(string d) { dir = d; ${body} }\n  public static void Main(string[] a) { Console.Write(Run(a[0])); Console.Out.Flush(); System.Diagnostics.Process.GetCurrentProcess().Kill(); }\n}`;
  // Kill (Mono seulement, PowerShell n'appelle pas Main) : résultat écrit, Mono 6.8 reste parfois bloqué en se fermant (1 fois sur 60 environ, 24/12/2026)
  if (windows) {
    writeFileSync(join(dir, 't.ps1'), `﻿Add-Type -TypeDefinition @'\n${code}\n'@\n[Program]::Run($PSScriptRoot)`);
  } else {
    writeFileSync(join(dir, 't.cs'), code);
    const c = spawnSync('mcs', ['-langversion:5', '-nowarn:0169,0649', `-out:${join(dir, 't.exe')}`, join(dir, 't.cs')], { encoding: 'utf8' }); // C# 5 : celui de PowerShell 5.1
    expect(c.status, c.stderr + c.stdout).toBe(0);
  }
  const r = windows ? spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', join(dir, 't.ps1')], { encoding: 'utf8' }) : spawnSync('mono', [join(dir, 't.exe'), dir], { encoding: 'utf8' });
  expect(r.stderr).toBe('');
  return JSON.parse(r.stdout);
}

describe('images des objets', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('gemme brute dont un seul niveau est coté : le niveau reste à lire à l\'écran', () => {
    const one = { league: '', at: 0, exPerDiv: 1, ids: {}, items: {}, images: { 'Uncut Skill Gem (Level 19)': 'https://assets.poe.ninja/poe2/items/g.webp' } };
    expect(iconList(one)[0]!.name).toBe('Uncut Skill Gem');
  });
  it('mêmes prix dans un autre ordre (poe.ninja les reclasse) : les images ne sont pas refaites', () => {
    const u = 'https://assets.poe.ninja/poe2/items/', images = { 'Exalted Orb': `${u}ex.webp`, 'Perfect Exalted Orb': `${u}ex.webp`, 'Greater Exalted Orb': `${u}ex.webp`, 'Divine Orb': `${u}d.webp`, A: `${u}same.webp`, B: `${u}same.webp` };
    const key = (i: Record<string, string>, cell = 70) => iconsKey({ league: '', at: 0, exPerDiv: 1, ids: {}, items: {}, images: i }, cell);
    expect(key(Object.fromEntries(Object.entries(images).reverse()))).toBe(key(images));
    expect(key({ ...images, C: `${u}c.webp` })).not.toBe(key(images));
    expect(key(images, 53)).not.toBe(key(images));
  });
  it('image pas téléchargée : deuxième essai, puis signalée comme manquante ; page web à la place d\'une image : refusée', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'overlay-images-')), u = 'https://assets.poe.ninja/poe2/items/', calls: string[] = [];
    const image = () => new Response('x', { headers: { 'content-type': 'image/webp' } });
    vi.stubGlobal('fetch', async (url: string) => {
      const n = url.slice(u.length);
      calls.push(n);
      if (n === 'b' && calls.filter((c) => c === 'b').length === 1) throw new Error('coupure');
      return n === 'c' ? new Response('<html>', { headers: { 'content-type': 'text/html' } }) : image();
    });
    const prices = { league: '', at: 0, exPerDiv: 1, ids: {}, items: {}, images: { A: `${u}a`, B: `${u}b`, C: `${u}c` } };
    const missing: string[] = [];
    try {
      const names = await buildIcons(prices, 70, dir, join(dir, 'm.bin'), async (l) => l.map((i) => (i.url ? 'AAAA' : null)), (url) => missing.push(url));
      expect([names, missing, calls.sort()]).toEqual([['A', 'B'], [`${u}c`], ['a', 'b', 'b', 'c', 'c']]);
    } finally { rmSync(dir, { recursive: true }); }
  });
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
  it.runIf(csharp)('retrouve un unique de plusieurs cases, et garde un objet retenu tant qu\'il est à l\'écran', () => {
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
      const r = run(dir, `Icons.Remember(Px("touche"), ${W}, ${H}, 5, 198, 355); var r = new List<string>();
        foreach (string n in new[] { "la", "la", "parti" }) { Icons.Find(Px(n), ${W}, ${H}, Path.Combine(dir, "m.bin"), 70); r.Add("[" + Icons.FindBig(Path.Combine(dir, "u.bin")) + "," + Icons.Pinned(600, 1400) + "]"); }
        return "[" + string.Join(",", r.ToArray()) + "]";`);
      const unique = [[1, 304, 319, 140, 140]];
      expect(r).toEqual([[unique, [5]], [unique, [5]], [unique, []]]);
    } finally { rmSync(dir, { recursive: true }); }
  }, 30_000);
  // écran dessiné à la taille de case voulue : une rangée de 7 orbes, et un unique de 2 × 2 cases dessous (modèle 1 ; le 0 est un autre unique)
  const board = (dir: string, H: number, top: number, cells: Record<string, number>) => {
    const W = Math.round((720 * H) / 1440), side = cellSize(H), left = Math.round((20 * H) / 1440);
    let seed = 5;
    const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    const col = [0, 1, 2].map(() => Array.from({ length: 300 }, () => Math.floor(rnd() * 256)));
    const pixel = (k: number, x: number, y: number) => (Math.hypot(x - 0.5, y - 0.5) < 0.47 ? [0, 1, 2].map((c) => col[k]![(Math.floor(y * 5) * 5 + Math.floor(x * 5)) * 3 + c]!) : null);
    const model = (k: number, s: number) => { const b = Buffer.alloc(s * s * 4); for (let i = 0; i < s * s; i++) { const v = pixel(k, ((i % s) + 0.5) / s, (Math.floor(i / s) + 0.5) / s); if (v) b.set([...v, 255], i * 4); } return b; };
    writeFileSync(join(dir, 'm.bin'), model(2, side));
    writeFileSync(join(dir, 'u.bin'), Buffer.concat([0, 1].flatMap((k) => [Buffer.from([2, 2]), model(k, 2 * BIG)])));
    for (const [name, p] of Object.entries(cells)) {
      const s = Buffer.alloc(W * H * 4, 90), at = (i: number) => Math.round(i * p);
      const put = (k: number, n: number, i: number, j: number) => {
        for (let y = at(j); y < at(j + n); y++) for (let x = at(i); x < at(i + n); x++) {
          const edge = [x, y].some((v) => { const c = Math.floor((v + 0.5) / p); return v === at(c) || v === at(c + 1) - 1; });
          const v = edge ? [90, 90, 90] : pixel(k, (x + 0.5 - at(i)) / (at(i + n) - at(i)), (y + 0.5 - at(j)) / (at(j + n) - at(j))) ?? [0, 0, 38];
          s.set([v[2]!, v[1]!, v[0]!], ((top + y) * W + left + x) * 4);
        }
      };
      for (let i = 0; i < 7; i++) put(2, 1, i, 0);
      put(1, 2, 2, 1);
      writeFileSync(join(dir, `${name}.bin`), s);
    }
    return run(dir, `var r = new List<string>(); foreach (string n in new[] { ${Object.keys(cells).map((n) => `"${n}"`).join()} }) r.Add("[" + Icons.Find(Px(n), ${W}, ${H}, Path.Combine(dir, "m.bin"), ${side}) + "," + Icons.FindBig(Path.Combine(dir, "u.bin")) + "]");
      return "[" + string.Join(",", r.ToArray()) + "]";`).map((v: number[][][]) => v.map((l) => l.map((o) => o[0])));
  };
  const all = [[0, 0, 0, 0, 0, 0, 0], [1]];
  it.runIf(csharp)('souris (70 pixels par case) puis manette (72)', () => {
    const dir = mkdtempSync(join(tmpdir(), 'overlay-manette-'));
    try { expect(board(dir, 1440, 300, { souris: 70, manette: 72, encore: 72.01, retour: 70 })).toEqual([all, all, all, all]); } finally { rmSync(dir, { recursive: true }); }
  }, 30_000);
  it.runIf(csharp).each([[1080, 52.5], [1080, 54], [1600, 77.8], [2160, 105], [2160, 108]])('écran de %i de haut, cases de %f pixels', (H, p) => {
    const dir = mkdtempSync(join(tmpdir(), 'overlay-ecran-'));
    try { expect(board(dir, H, Math.round(H / 5), { a: p, b: p + 0.001 })).toEqual([all, all]); } finally { rmSync(dir, { recursive: true }); }
  }, 30_000);
  // 3 images au hasard, deux posées sur des cases bleu nuit, une troisième case inconnue
  it.runIf(csharp)('retrouve les bons objets à leur place, rien sur une image inconnue', () => {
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
      const r = run(dir, `return Icons.Find(Px("e"), ${W}, ${H}, Path.Combine(dir, "m.bin"), ${C});`);
      expect(r.sort()).toEqual([[0, 94, 41, 0, 66], [2, 24, 41, 0, 66]]);
    } finally { rmSync(dir, { recursive: true }); }
  }, 30_000);
});
