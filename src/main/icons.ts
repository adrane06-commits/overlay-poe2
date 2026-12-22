// Prix posé sur l'image des objets (décision du joueur, 22/12/2026) : les images des objets cotés viennent de poe.ninja, gardées sur le disque,
// et sont comparées aux cases de l'écran. Passif : tout se passe sur une capture en mémoire, comme la lecture des noms (screenread.ts).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Prices } from '../engine/prices.ts';

const HOST = 'https://assets.poe.ninja/';

/** Côté d'une case de réserve en pixels : 70 pour un écran de 1440 de haut (mesuré sur la capture du joueur), proportionnel ailleurs. */
export const cellSize = (screenHeight: number) => Math.round((screenHeight * 70) / 1440);

/** Images à comparer et l'objet de chacune ; null si plusieurs objets ont la même image (Orbe exalté, supérieur, parfait) : on ne devine pas. */
export function iconList(prices: Prices): { url: string; name: string | null }[] {
  const byUrl = new Map<string, string | null>();
  for (const [name, url] of Object.entries(prices.images)) if (url.startsWith(HOST)) byUrl.set(url, byUrl.has(url) ? null : name);
  return [...byUrl].map(([url, name]) => ({ url, name }));
}

/** Prépare le fichier de modèles lu par le comparateur (une image de cell × cell par objet, RGBA) ; renvoie les objets, dans l'ordre du fichier. */
export async function buildIcons(prices: Prices, cell: number, dir: string, file: string, pixels: (images: string[], cell: number) => Promise<(string | null)[]>): Promise<(string | null)[]> {
  mkdirSync(dir, { recursive: true });
  const list = iconList(prices), names: (string | null)[] = [], out: Buffer[] = [];
  const load = async (url: string): Promise<string> => {
    const local = join(dir, url.slice(HOST.length).replace(/[^\w.-]/g, '_'));
    if (!existsSync(local)) {
      const r = await fetch(url, { signal: AbortSignal.timeout(15_000) });
      if (!r.ok) throw new Error(`image poe.ninja : HTTP ${r.status}`);
      writeFileSync(local, Buffer.from(await r.arrayBuffer()));
    }
    return `data:image/webp;base64,${readFileSync(local).toString('base64')}`;
  };
  for (let k = 0; k < list.length; k += 8) {
    const part = list.slice(k, k + 8);
    const images = await Promise.all(part.map((i) => load(i.url).catch(() => '')));
    (await pixels(images, cell)).forEach((p, j) => { if (p) { out.push(Buffer.from(p, 'base64')); names.push(part[j]!.name); } });
  }
  if (!names.length) throw new Error('aucune image d\'objet');
  writeFileSync(file, Buffer.concat(out));
  return names;
}

/**
 * Comparateur, compilé par le processus PowerShell de screenread.ts. Cases repérées à leur fond bleu nuit, puis leurs voisines ;
 * chaque case est comparée à toutes les images (corrélation des couleurs, hors fond et hors quantité en haut à gauche).
 * Seuils mesurés sur la capture du joueur : bon objet 0,95 à 0,97, deuxième au plus à 0,90, fausse piste au plus à 0,65.
 */
export const MATCHER = String.raw`
using System; using System.Collections.Generic; using System.IO;
public static class Icons {
  const int G = 14; const double MIN = 0.88, GAP = 0.025;
  static string loaded = ""; static int C, N; static float[][] T; static bool[][] M; static float[][] ct; static bool[][] cm;
  static void Load(string path, int cell) {
    string key = path + "|" + cell + "|" + File.GetLastWriteTimeUtc(path).Ticks; if (key == loaded) return;
    byte[] d = File.ReadAllBytes(path); C = cell; N = d.Length / (C * C * 4);
    T = new float[N][]; M = new bool[N][]; ct = new float[N][]; cm = new bool[N][];
    for (int n = 0; n < N; n++) {
      T[n] = new float[C * C * 3]; M[n] = new bool[C * C];
      for (int i = 0; i < C * C; i++) {
        int o = (n * C * C + i) * 4; int a = d[o + 3];
        for (int k = 0; k < 3; k++) T[n][i * 3 + k] = d[o + k] * a / 255f;
        M[n][i] = a > 200 && !(i / C < C * 0.34 && i % C < C * 0.37);
      }
      ct[n] = Shrink(T[n]); cm[n] = new bool[G * G]; int[] all = new int[G * G], on = new int[G * G];
      for (int i = 0; i < C * C; i++) { int b = (i / C * G / C) * G + i % C * G / C; all[b]++; if (M[n][i]) on[b]++; }
      for (int b = 0; b < G * G; b++) cm[n][b] = on[b] * 2 > all[b];
    }
    loaded = key;
  }
  static float[] Shrink(float[] p) {
    float[] s = new float[G * G * 3]; int[] c = new int[G * G];
    for (int i = 0; i < C * C; i++) { int b = (i / C * G / C) * G + i % C * G / C; c[b]++; for (int k = 0; k < 3; k++) s[b * 3 + k] += p[i * 3 + k]; }
    for (int b = 0; b < G * G; b++) for (int k = 0; k < 3; k++) s[b * 3 + k] /= c[b];
    return s;
  }
  static double Score(float[] p, float[] t, bool[] m) {
    double num = 0, pp = 0, tt = 0; int w = 0; double[] sp = new double[3], st = new double[3];
    for (int i = 0; i < m.Length; i++) { if (!m[i]) continue; w++; for (int k = 0; k < 3; k++) { double a = p[i * 3 + k], b = t[i * 3 + k]; sp[k] += a; st[k] += b; num += a * b; pp += a * a; tt += b * b; } }
    if (w < m.Length / 20) return 0;
    for (int k = 0; k < 3; k++) { num -= sp[k] * st[k] / w; pp -= sp[k] * sp[k] / w; tt -= st[k] * st[k] / w; }
    return num / Math.Sqrt(pp * tt + 1e-6);
  }
  static byte[] I; static int W, H;
  static float[] Cut(int x, int y) {
    if (x < 0 || y < 0 || x + C > W || y + C > H) return null;
    float[] p = new float[C * C * 3];
    for (int r = 0; r < C; r++) for (int c = 0; c < C; c++) { int o = ((y + r) * W + x + c) * 4, q = (r * C + c) * 3; p[q] = I[o + 2]; p[q + 1] = I[o + 1]; p[q + 2] = I[o]; }
    return p;
  }
  // meilleur objet de la case ; null si ce n'est pas net. at : position recalée
  static int Match(ref int x, ref int y) {
    float[] p = Cut(x, y); if (p == null) return -1;
    float[] s = Shrink(p); double[] v = new double[N]; int[] order = new int[N];
    for (int n = 0; n < N; n++) { v[n] = -Score(s, ct[n], cm[n]); order[n] = n; }
    Array.Sort(v, order); if (-v[0] < 0.5) return -1;
    double best = -1; int bx = x, by = y;
    for (int dy = -3; dy <= 3; dy++) for (int dx = -3; dx <= 3; dx++) { float[] q = Cut(x + dx, y + dy); if (q == null) continue; double e = Score(q, T[order[0]], M[order[0]]); if (e > best) { best = e; bx = x + dx; by = y + dy; } }
    p = Cut(bx, by); double first = -1, second = -1; int id = -1;
    for (int k = 0; k < Math.Min(12, N); k++) { double e = Score(p, T[order[k]], M[order[k]]); if (e > first) { second = first; first = e; id = order[k]; } else if (e > second) second = e; }
    x = bx; y = by;
    return first >= MIN && first - second >= GAP ? id : -1;
  }
  static bool Navy(int x, int y) { int o = (y * W + x) * 4; return I[o] >= 28 && I[o] < 70 && I[o + 1] < 20 && I[o + 2] < 20; }
  /** bgra : l'image, w × h ; renvoie [[numéro d'image, x, y], …] en JSON. */
  public static string Find(byte[] bgra, int w, int h, string path, int cell) {
    Load(path, cell); I = bgra; W = w; H = h;
    int[] sum = new int[(w + 1) * (h + 1)];
    for (int y = 0; y < h; y++) { int row = 0; for (int x = 0; x < w; x++) { if (Navy(x, y)) row++; sum[(y + 1) * (w + 1) + x + 1] = sum[y * (w + 1) + x + 1] + row; } }
    int b = Math.Max(4, C / 8), a = 3;
    Func<int, int, int> box = (x, y) => sum[(y + b) * (w + 1) + x + b] - sum[y * (w + 1) + x + b] - sum[(y + b) * (w + 1) + x] + sum[y * (w + 1) + x];
    bool[] seen = new bool[((w + 8) / 8) * ((h + 8) / 8)]; int sw = (w + 8) / 8;
    List<string> found = new List<string>(); Queue<int[]> next = new Queue<int[]>(); int tested = 0;
    Action<int, int> test = (x, y) => {
      if (x < 0 || y < 0 || x + C > w || y + C > h) return;
      int cx = (x + C / 2) / 8, cy = (y + C / 2) / 8;
      for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { int q = (cy + j) * sw + cx + i; if (q >= 0 && q < seen.Length && seen[q]) return; }
      if (tested++ > 400) return;
      seen[cy * sw + cx] = true;
      int id = Match(ref x, ref y); if (id < 0) return;
      found.Add("[" + id + "," + x + "," + y + "]"); next.Enqueue(new int[] { x, y });
    };
    for (int y = 0; y + C <= h; y += 3) for (int x = 0; x + C <= w; x += 3) {
      // coins bas et coin haut droit au fond bleu nuit (le coin haut gauche porte la quantité)
      if (box(x + a, y + C - b - a) * 10 < b * b * 8 || box(x + C - b - a, y + C - b - a) * 10 < b * b * 8 || box(x + C - b - a, y + a) * 10 < b * b * 8) continue;
      int ex = x + a, ey = y + C - a - 1; int n = 0;
      while (ex > 0 && n++ < C / 4 && Navy(ex - 1, ey)) ex--;
      n = 0; int col = ex + 2; while (ey < h - 1 && n++ < C / 4 && Navy(col, ey + 1)) ey++;
      test(ex, ey - C + 1);
    }
    // voisines d'un objet reconnu : fond vert (survolé), rouge, ou caché par une lueur
    while (next.Count > 0) { int[] c = next.Dequeue(); test(c[0] - C, c[1]); test(c[0] + C, c[1]); test(c[0], c[1] - C); test(c[0], c[1] + C); }
    I = null; return "[" + string.Join(",", found.ToArray()) + "]";
  }
}
`;
