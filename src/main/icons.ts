// Prix posé sur l'image des objets (décision du joueur, 22/12/2026) : les images des objets cotés viennent de poe.ninja, gardées sur le disque,
// et sont comparées aux cases de l'écran. Passif : tout se passe sur une capture en mémoire, comme la lecture des noms (screenread.ts).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { writeWhole } from './files.ts';
import type { Prices } from '../engine/prices.ts';

const HOST = 'https://assets.poe.ninja/', BIG_HOST = 'https://web.poecdn.com/gen/image/';

/** Côté d'une case de réserve en pixels : 70 pour un écran de 1440 de haut (mesuré sur la capture du joueur), proportionnel ailleurs. */
export const cellSize = (screenHeight: number) => Math.round((screenHeight * 70) / 1440);

/** Images à comparer et l'objet de chacune ; null si plusieurs objets ont la même image (Orbe exalté, supérieur, parfait) : on ne devine pas. */
export type IconName = string | string[] | null;
export function iconList(prices: Prices): { url: string; name: IconName }[] {
  const byUrl = new Map<string, string[]>();
  for (const [name, url] of Object.entries(prices.images)) if (url.startsWith(HOST) || (url.startsWith(BIG_HOST) && !name.includes('|'))) byUrl.set(url, [...(byUrl.get(url) ?? []), name]);
  return [...byUrl].map(([url, names]) => {
    if (names.length === 1) return { url, name: names[0]! };
    // même image pour l'orbe simple, supérieure et parfaite : le jeu écrit « II » ou « III » en bas à droite
    const base = names.find((n) => !/^(Greater|Perfect) /.test(n)), tiers = [base!, `Greater ${base}`, `Perfect ${base}`];
    return { url, name: names.length === 3 && tiers.every((t) => names.includes(t)) ? tiers : null };
  });
}
/** Nom d'un objet reconnu, d'après le nombre de barres lues dans son coin (0, 2 ou 3) ; null si on ne sait pas. */
export const iconName = (name: IconName | undefined, bars: number): string | null =>
  Array.isArray(name) ? name[[0, -1, 1, 2][bars] ?? -1] ?? null : name ?? null;

/** Côté d'une case dans les modèles d'uniques : les images de GGG n'ont que 47 pixels par case. */
export const BIG = 35;
export interface BigIcon { url: string; name: string | null; unsure: boolean; w: number; h: number }

/**
 * Images des uniques et leur taille en cases (écrite dans l'adresse). Une image sert souvent à deux bases (normale et runeforgée) : le prix est
 * celui de la plus courante, incertain si une autre, au moins 5 % des annonces, s'en écarte (l'autre est presque toujours rarissime). Deux uniques différents avec la même image : aucun nom.
 */
export function bigIconList(prices: Prices): BigIcon[] {
  const byUrl = new Map<string, string[]>();
  for (const [id, url] of Object.entries(prices.images)) if (id.includes('|') && url.startsWith(BIG_HOST) && prices.items[id]) byUrl.set(url, [...(byUrl.get(url) ?? []), id]);
  return [...byUrl].flatMap(([url, ids]) => {
    let size: { w?: number; h?: number } | undefined;
    try { size = JSON.parse(Buffer.from(url.slice(BIG_HOST.length).split('/')[0]!, 'base64').toString())[2]; } catch { /* adresse inattendue : ignorée */ }
    if (!size?.w || !size.h || size.w > 4 || size.h > 4) return [];
    const names = new Set(ids.map((i) => i.split('|')[0]));
    const all = Object.keys(prices.items).filter((i) => i.startsWith(`${ids[0]!.split('|')[0]}|`)); // l'autre base a parfois sa propre image
    const best = all.reduce((a, b) => (prices.items[b]!.volume > prices.items[a]!.volume ? b : a));
    const total = all.reduce((s, i) => s + prices.items[i]!.volume, 0);
    const unsure = all.some((i) => prices.items[i]!.volume >= total * 0.05 && Math.max(prices.items[i]!.div / prices.items[best]!.div, prices.items[best]!.div / prices.items[i]!.div) > 1.5);
    return [{ url, name: names.size === 1 ? best : null, unsure, w: size.w, h: size.h }];
  });
}

export type Pixels = (images: { url: string; w: number; h: number; cell: boolean }[]) => Promise<(string | null)[]>;

/** Image gardée sur le disque après le premier téléchargement, en adresse « data: ». */
async function load(url: string, dir: string): Promise<string> {
  const local = join(dir, url.replace(/^https:\/\/[^/]+\//, '').replace(/[^\w.-]/g, '_').slice(-120));
  if (!existsSync(local)) {
    const r = await fetch(url, { signal: AbortSignal.timeout(15_000) });
    if (!r.ok) throw new Error(`image : HTTP ${r.status}`);
    writeWhole(local, Buffer.from(await r.arrayBuffer()));
  }
  return `data:image/${url.endsWith('.png') ? 'png' : 'webp'};base64,${readFileSync(local).toString('base64')}`;
}

/** Modèles des uniques : pour chacun, w et h en cases (2 octets), puis l'image à BIG pixels par case, RGBA. */
export async function buildBigIcons(prices: Prices, dir: string, file: string, pixels: Pixels): Promise<BigIcon[]> {
  mkdirSync(dir, { recursive: true });
  const list = bigIconList(prices), kept: BigIcon[] = [], out: Buffer[] = [];
  for (let k = 0; k < list.length; k += 8) {
    const part = list.slice(k, k + 8);
    const images = await Promise.all(part.map(async (i) => ({ url: await load(i.url, dir).catch(() => ''), w: i.w * BIG, h: i.h * BIG, cell: false })));
    (await pixels(images)).forEach((p, j) => { if (p) { out.push(Buffer.from([part[j]!.w, part[j]!.h]), Buffer.from(p, 'base64')); kept.push(part[j]!); } });
  }
  writeFileSync(file, Buffer.concat(out));
  return kept;
}

/** Prépare le fichier de modèles lu par le comparateur (une image de cell × cell par objet, RGBA) ; renvoie les objets, dans l'ordre du fichier. */
export async function buildIcons(prices: Prices, cell: number, dir: string, file: string, pixels: Pixels): Promise<IconName[]> {
  mkdirSync(dir, { recursive: true });
  const list = iconList(prices), names: IconName[] = [], out: Buffer[] = [];
  for (let k = 0; k < list.length; k += 8) {
    const part = list.slice(k, k + 8);
    const images = await Promise.all(part.map(async (i) => ({ url: await load(i.url, dir).catch(() => ''), w: cell, h: cell, cell: true })));
    (await pixels(images)).forEach((p, j) => { if (p) { out.push(Buffer.from(p, 'base64')); names.push(part[j]!.name); } });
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
  const int G = 14; const double MIN = 0.88, GAP = 0.025, FAR_MIN = 0.66, FAR_GAP = 0.2; // moins ressemblant mais loin devant le deuxième : autre éclairage, grand nombre par-dessus (réserve à la manette)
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
  static double Score(float[] p, float[] t, bool[] m) { return Score(p, t, m, 1); }
  static double Score(float[] p, float[] t, bool[] m, int skip) {
    double num = 0, pp = 0, tt = 0; int w = 0; double[] sp = new double[3], st = new double[3];
    for (int i = 0; i < m.Length; i += skip) { if (!m[i]) continue; w++; for (int k = 0; k < 3; k++) { double a = p[i * 3 + k], b = t[i * 3 + k]; sp[k] += a; st[k] += b; num += a * b; pp += a * a; tt += b * b; } }
    if (w < m.Length / 20 / skip) return 0;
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
    // jusqu'à 8 pixels d'écart : tous les 3 pixels, puis au pixel près autour du meilleur
    foreach (int step in new int[] { 3, 1 }) { int ox = bx, oy = by;
      for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) { float[] q = Cut(ox + i * step, oy + j * step); if (q == null) continue; double e = Score(q, T[order[0]], M[order[0]]); if (e > best) { best = e; bx = ox + i * step; by = oy + j * step; } } }
    p = Cut(bx, by); double first = -1, second = -1; int id = -1;
    for (int k = 0; k < Math.Min(12, N); k++) { double e = Score(p, T[order[k]], M[order[k]]); if (e > first) { second = first; first = e; id = order[k]; } else if (e > second) second = e; }
    if (!(first >= MIN && first - second >= GAP || first >= FAR_MIN && first - second >= FAR_GAP)) {
      // objet fin (poinçon, pierre à aiguiser) : à quelques pixels près, un autre passait devant ; chacun des 12 premiers cherche sa place
      double top = -1; int tx = x, ty = y, tn = -1;
      for (int j = -2; j <= 2; j++) for (int i = -5; i <= 5; i++) { float[] q = Cut(x + i * 3, y + j * 3); if (q == null) continue;
        for (int k = 0; k < Math.Min(12, N); k++) { double e = Score(q, T[order[k]], M[order[k]], 5); if (e > top) { top = e; tx = x + i * 3; ty = y + j * 3; tn = order[k]; } } }
      if (tn < 0 || top < 0.6) return -1;
      best = -1; for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) { float[] q = Cut(tx + i, ty + j); if (q == null) continue; double e = Score(q, T[tn], M[tn]); if (e > best) { best = e; bx = tx + i; by = ty + j; } }
      p = Cut(bx, by); first = second = -1; id = -1;
      for (int k = 0; k < Math.Min(12, N); k++) { double e = Score(p, T[order[k]], M[order[k]]); if (e > first) { second = first; first = e; id = order[k]; } else if (e > second) second = e; }
      if (first < 0.85 || first - second < 0.2) return -1; // plus sévère : une case vide assombrie passait (22/12/2026)
    }
    x = bx; y = by; return id;
  }
  // « II » / « III » blancs en bas à droite de la case : nombre de barres verticales
  static int Bars(int x, int y) {
    int y0 = y + C * 49 / 70, y1 = y + C * 59 / 70, bars = 0; bool on = false;
    for (int c = x + C * 44 / 70; c < x + C * 67 / 70; c++) {
      int white = 0; for (int r = y0; r < y1; r++) { int o = (r * W + c) * 4; int lo = Math.Min(I[o], Math.Min(I[o + 1], I[o + 2])), hi = Math.Max(I[o], Math.Max(I[o + 1], I[o + 2])); if (lo > 150 && hi - lo < 50) white++; }
      bool bar = white * 10 >= (y1 - y0) * 8; if (bar && !on) bars++; on = bar;
    }
    return bars;
  }
  static bool Navy(int x, int y) { int o = (y * W + x) * 4; return I[o] >= 28 && I[o] < 70 && I[o + 1] < 20 && I[o + 2] < 20; }
  static List<int[]> votes = new List<int[]>();

  // ---- Objets de plusieurs cases (uniques) : modèles à R pixels par case, cherchés sur la grille déduite des cases bleu nuit
  const int R = ${BIG}, K = 7; const double BMIN = 0.72, BGAP = 0.12;
  static string bigLoaded = ""; static List<int[]> bs; static List<float[]> bt, bc; static List<bool[]> bm, bcm;
  static void LoadBig(string path) {
    string key = path + "|" + File.GetLastWriteTimeUtc(path).Ticks; if (key == bigLoaded) return;
    byte[] d = File.ReadAllBytes(path); bs = new List<int[]>(); bt = new List<float[]>(); bc = new List<float[]>(); bm = new List<bool[]>(); bcm = new List<bool[]>();
    for (int o = 0; o + 2 < d.Length;) {
      int w = d[o] * R, h = d[o + 1] * R; bs.Add(new int[] { d[o], d[o + 1] }); o += 2;
      float[] t = new float[w * h * 3]; bool[] m = new bool[w * h];
      for (int i = 0; i < w * h; i++, o += 4) { m[i] = d[o + 3] > 200; for (int k = 0; k < 3; k++) t[i * 3 + k] = d[o + k] * d[o + 3] / 255f; }
      bt.Add(t); bm.Add(m); bc.Add(Blocks(t, w, h));
      int q = R / K, cw = w / q; int[] on = new int[cw * (h / q)]; for (int i = 0; i < w * h; i++) if (m[i]) on[i / w / q * cw + i % w / q]++;
      bool[] c = new bool[on.Length]; for (int i = 0; i < c.Length; i++) c[i] = on[i] * 2 > q * q; bcm.Add(c);
    }
    bigLoaded = key; grids.Clear();
  }
  static float[] Blocks(float[] p, int w, int h) {
    int q = R / K, cw = w / q; float[] s = new float[cw * (h / q) * 3];
    for (int i = 0; i < w * h; i++) { int b = i / w / q * cw + i % w / q; for (int k = 0; k < 3; k++) s[b * 3 + k] += p[i * 3 + k] / (q * q); }
    return s;
  }
  // morceau d'écran ramené à R pixels par case (moyenne des pixels couverts)
  static float[] Grab(double x, double y, int cw, int ch, double pitch) {
    if (x < 0 || y < 0 || x + cw * pitch > W || y + ch * pitch > H) return null;
    int w = cw * R, h = ch * R; double z = pitch / R; float[] p = new float[w * h * 3];
    for (int r = 0; r < h; r++) { int y0 = (int)(y + r * z), y1 = Math.Min(H, Math.Max(y0 + 1, (int)(y + (r + 1) * z)));
      for (int c = 0; c < w; c++) { int x0 = (int)(x + c * z), x1 = Math.Min(W, Math.Max(x0 + 1, (int)(x + (c + 1) * z))); float b = 0, g = 0, e = 0; int n = 0;
        for (int v = y0; v < y1; v++) for (int u = x0; u < x1; u++) { int o = (v * W + u) * 4; b += I[o]; g += I[o + 1]; e += I[o + 2]; n++; }
        int q = (r * w + c) * 3; p[q] = e / n; p[q + 1] = g / n; p[q + 2] = b / n; } }
    return p;
  }
  /** Après Find, sur la même image : [[numéro du modèle, x, y, largeur, hauteur], …]. */
  public static string FindBig(string path) {
    LoadBig(path); double pitch = H * 70.0 / 1440; List<string> found = new List<string>(); List<int[]> left = new List<int[]>(votes); List<double[]> taken = new List<double[]>();
    for (int grid = 0; grid < 4 && left.Count >= 2; grid++) {
      // grille la plus votée : même décalage à 2 pixels près
      int[] top = null; List<int[]> own = null;
      foreach (int[] v in left) { List<int[]> same = left.FindAll(o => Off(o[0] - v[0], pitch) <= 2 && Off(o[1] - v[1], pitch) <= 2); if (own == null || same.Count > own.Count) { own = same; top = v; } }
      if (own.Count < 2) break;
      left.RemoveAll(o => own.Contains(o));
      int gx0 = 99, gx1 = -99, gy0 = 99, gy1 = -99;
      foreach (int[] v in own) { int i = (int)Math.Round((v[0] - top[0]) / pitch), j = (int)Math.Round((v[1] - top[1]) / pitch); gx0 = Math.Min(gx0, i); gx1 = Math.Max(gx1, i); gy0 = Math.Min(gy0, j); gy1 = Math.Max(gy1, j); }
      gx0 = Math.Max(gx0 - 2, (int)Math.Ceiling(-top[0] / pitch)); gy0 = Math.Max(gy0 - 4, (int)Math.Ceiling(-top[1] / pitch));
      int nx = Math.Min(gx1 + 3, (int)Math.Floor((W - top[0]) / pitch)) - gx0, ny = Math.Min(gy1 + 5, (int)Math.Floor((H - top[1]) / pitch)) - gy0;
      if (nx < 1 || ny < 1) continue;
      double ox = top[0] + gx0 * pitch, oy = top[1] + gy0 * pitch;
      // même grille qu'à la lecture précédente (une info-bulle peut en cacher une partie) : on garde ses limites et ce qui n'a pas changé
      Grid old = grids.Find(o => Off(o.X - ox, pitch) <= 2 && Off(o.Y - oy, pitch) <= 2 && o.W == W && o.H == H && o.X <= ox + 3 && o.Y <= oy + 3 && o.X + o.Nx * pitch >= ox + nx * pitch - 3 && o.Y + o.Ny * pitch >= oy + ny * pitch - 3);
      if (old != null) { ox = old.X; oy = old.Y; nx = old.Nx; ny = old.Ny; }
      float[] all = Grab(Math.Max(0, ox), Math.Max(0, oy), nx, ny, pitch); if (all == null) continue;
      float[] bl = Blocks(all, nx * R, ny * R); int bw = nx * K; bool[] used = new bool[nx * ny]; double[][] memo = new double[nx * ny][];
      bool[] moved = new bool[nx * ny];
      for (int o = 0; o < bl.Length; o++) if (old == null || Math.Abs(bl[o] - old.Bl[o]) > 5) moved[o / 3 / bw / K * nx + o / 3 % bw / K] = true;
      if (old != null) for (int o = 0; o < bl.Length; o++) if (!moved[o / 3 / bw / K * nx + o / 3 % bw / K]) bl[o] = old.Bl[o]; // un changement lent finit par compter
      List<double[]> hits = new List<double[]>();
      System.Threading.Tasks.Parallel.For(0, ny, new System.Threading.Tasks.ParallelOptions { MaxDegreeOfParallelism = 3 }, j => { for (int i = 0; i < nx; i++) {
        bool same = old != null;
        for (int y = j; same && y < Math.Min(ny, j + 4); y++) for (int x = i; x < Math.Min(nx, i + 4); x++) if (moved[y * nx + x]) { same = false; break; }
        if (same) { memo[j * nx + i] = old.Memo[j * nx + i]; if (memo[j * nx + i] != null) lock (hits) hits.Add(memo[j * nx + i]); continue; }
        double[] v = new double[bs.Count]; int[] id = new int[bs.Count];
        for (int n = 0; n < v.Length; n++) {
          id[n] = n; int cw = bs[n][0] * K, ch = bs[n][1] * K; if (i + bs[n][0] > nx || j + bs[n][1] > ny) continue;
          double num = 0, pp = 0, tt = 0; double s0 = 0, s1 = 0, s2 = 0, t0 = 0, t1 = 0, t2 = 0; int cnt = 0; bool[] m = bcm[n]; float[] t = bc[n];
          for (int y = 0; y < ch; y++) for (int x = 0; x < cw; x++) { int q = y * cw + x; if (!m[q]) continue; cnt++; int o = ((j * K + y) * bw + i * K + x) * 3; q *= 3;
            double a0 = bl[o], a1 = bl[o + 1], a2 = bl[o + 2], b0 = t[q], b1 = t[q + 1], b2 = t[q + 2];
            s0 += a0; s1 += a1; s2 += a2; t0 += b0; t1 += b1; t2 += b2; num += a0 * b0 + a1 * b1 + a2 * b2; pp += a0 * a0 + a1 * a1 + a2 * a2; tt += b0 * b0 + b1 * b1 + b2 * b2; }
          if (cnt < 8) continue;
          pp -= (s0 * s0 + s1 * s1 + s2 * s2) / cnt; if (pp / cnt < 60) continue; // case vide
          v[n] = -(num - (s0 * t0 + s1 * t1 + s2 * t2) / cnt) / Math.Sqrt(pp * (tt - (t0 * t0 + t1 * t1 + t2 * t2) / cnt) + 1e-6);
        }
        Array.Sort(v, id); if (-v[0] < 0.55) continue;
        double first = -1, second = -1; int best = -1, sx = 0, sy = 0;
        for (int k = 0; k < Math.Min(5, v.Length); k++) { int n = id[k]; double e = -1; // décalage fin cherché sur le premier, repris pour les autres
          if (k == 0) for (int step = 3; step >= 1; step -= 2) { int mx = sx, my = sy; for (int dy = my - step; dy <= my + step; dy += step) for (int dx = mx - step; dx <= mx + step; dx += step) { if (step == 1 && dx == mx && dy == my) continue; float[] p = Grab(ox + i * pitch + dx, oy + j * pitch + dy, bs[n][0], bs[n][1], pitch); double f = p == null ? -1 : Score(p, bt[n], bm[n]); if (f > e) { e = f; sx = dx; sy = dy; } } }
          else { float[] p = Grab(ox + i * pitch + sx, oy + j * pitch + sy, bs[n][0], bs[n][1], pitch); if (p != null) e = Score(p, bt[n], bm[n]); }
          if (e > first) { second = first; first = e; best = n; } else if (e > second) second = e; }
        if (first >= BMIN && first - second >= BGAP) { memo[j * nx + i] = new double[] { first, best, i, j }; lock (hits) hits.Add(memo[j * nx + i]); }
      } });
      if (old != null) grids.Remove(old);
      grids.Add(new Grid { X = ox, Y = oy, Nx = nx, Ny = ny, W = W, H = H, Bl = bl, Memo = memo }); if (grids.Count > 4) grids.RemoveAt(0);
      hits.Sort((a, b) => b[0].CompareTo(a[0]));
      foreach (double[] t in hits) { int n = (int)t[1], i = (int)t[2], j = (int)t[3]; bool free = true;
        for (int y = 0; y < bs[n][1]; y++) for (int x = 0; x < bs[n][0]; x++) if (used[(j + y) * nx + i + x]) free = false;
        double rx = ox + i * pitch, ry = oy + j * pitch, rw = bs[n][0] * pitch, rh = bs[n][1] * pitch, z = pitch / 2; // déjà vu sur une autre grille, à quelques pixels près
        if (!free || taken.Exists(o => rx + z < o[0] + o[2] && o[0] + z < rx + rw && ry + z < o[1] + o[3] && o[1] + z < ry + rh)) continue;
        taken.Add(new double[] { rx, ry, rw, rh });
        for (int y = 0; y < bs[n][1]; y++) for (int x = 0; x < bs[n][0]; x++) used[(j + y) * nx + i + x] = true;
        found.Add("[" + n + "," + (int)(ox + i * pitch) + "," + (int)(oy + j * pitch) + "," + (int)(bs[n][0] * pitch) + "," + (int)(bs[n][1] * pitch) + "]"); }
    }
    return "[" + string.Join(",", found.ToArray()) + "]";
  }
  class Grid { public double X, Y; public int Nx, Ny, W, H; public float[] Bl; public double[][] Memo; }
  static List<Grid> grids = new List<Grid>();
  static double Off(double d, double pitch) { return Math.Abs(d - Math.Round(d / pitch) * pitch); }

  // ---- Objets déjà passés à la touche : leur prix reste affiché tant que leur case et les cases autour n'ont pas changé
  class Pin { public int Id, X, Y, Tries; public float[] Hover, Around; }
  static List<Pin> pins = new List<Pin>();
  static float[] Patch(int x, int y, double side, int n) {
    double x0 = x - side / 2, y0 = y - side / 2, z = side / n; if (x0 < 0 || y0 < 0 || x0 + side > W || y0 + side > H) return null;
    float[] p = new float[n * n * 3];
    for (int r = 0; r < n; r++) for (int c = 0; c < n; c++) for (int k = 0; k < 3; k++) { float s = 0; int m = 0;
      for (int v = (int)(y0 + r * z); v < (int)(y0 + (r + 1) * z); v++) for (int u = (int)(x0 + c * z); u < (int)(x0 + (c + 1) * z); u++) { s += I[(v * W + u) * 4 + k]; m++; }
      p[(r * n + c) * 3 + k] = m > 0 ? s / m : 0; }
    return p;
  }
  static double Same(float[] a, float[] b) { bool[] m = new bool[a.Length / 3]; for (int i = 0; i < m.Length; i++) m[i] = true; return Score(a, b, m); }
  /** Objet sous la souris au moment de la touche. */
  public static void Remember(byte[] bgra, int w, int h, int id, int x, int y) {
    I = bgra; W = w; H = h; float[] p = Patch(x, y, h * 50.0 / 1440, 12); if (p == null) return;
    double c = h * 70.0 / 1440; pins.RemoveAll(o => Math.Abs(o.X - x) < c * 0.6 && Math.Abs(o.Y - y) < c * 0.6 && (o.Around == null || Visible(o)));
    pins.Add(new Pin { Id = id, X = x, Y = y, Hover = p }); if (pins.Count > 200) pins.RemoveAt(0);
  }
  static bool Visible(Pin p) { float[] a = Patch(p.X, p.Y, H * 210.0 / 1440, 30); return a != null && Same(a, p.Around) > 0.93; }
  /** Après Find, sur la même image : numéros des objets retenus qui sont à l'écran. */
  public static string Pinned(int mx, int my) {
    List<string> on = new List<string>(); double c = H * 70.0 / 1440;
    foreach (Pin p in pins.ToArray()) {
      if (p.Around != null) { if (Visible(p)) on.Add("" + p.Id); continue; }
      if (Math.Abs(mx - p.X) < c * 1.5 && Math.Abs(my - p.Y) < c * 1.5) continue; // encore survolé : fond vert, info-bulle
      float[] now = Patch(p.X, p.Y, H * 50.0 / 1440, 12);
      if (now == null) { pins.Remove(p); continue; } // écran plus petit qu'avant
      if (Same(now, p.Hover) > 0.6) { p.Around = Patch(p.X, p.Y, H * 210.0 / 1440, 30); if (p.Around == null) pins.Remove(p); else on.Add("" + p.Id); }
      else if (++p.Tries > 20) pins.Remove(p); // réserve fermée avant qu'on ait pu le revoir
    }
    return "[" + string.Join(",", on.ToArray()) + "]";
  }

  /** bgra : l'image, w × h ; renvoie [[numéro d'image, x, y, barres], …] en JSON. */
  public static string Find(byte[] bgra, int w, int h, string path, int cell) {
    Load(path, cell); I = bgra; W = w; H = h;
    int[] sum = new int[(w + 1) * (h + 1)];
    for (int y = 0; y < h; y++) { int row = 0; for (int x = 0; x < w; x++) { if (Navy(x, y)) row++; sum[(y + 1) * (w + 1) + x + 1] = sum[y * (w + 1) + x + 1] + row; } }
    int b = Math.Max(4, C / 8), a = 3;
    Func<int, int, int> box = (x, y) => sum[(y + b) * (w + 1) + x + b] - sum[y * (w + 1) + x + b] - sum[(y + b) * (w + 1) + x] + sum[y * (w + 1) + x];
    bool[] seen = new bool[((w + 8) / 8) * ((h + 8) / 8)]; var placed = new List<int[]>(); int sw = (w + 8) / 8;
    votes = new List<int[]>(); List<string> found = new List<string>(); Queue<int[]> next = new Queue<int[]>(); int tested = 0;
    Action<int, int> test = (x, y) => {
      if (x < 0 || y < 0 || x + C > w || y + C > h) return;
      int cx = (x + C / 2) / 8, cy = (y + C / 2) / 8;
      for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { int q = (cy + j) * sw + cx + i; if (q >= 0 && q < seen.Length && seen[q]) return; }
      if (tested++ > 400) return;
      seen[cy * sw + cx] = true;
      int id = Match(ref x, ref y); if (id < 0) return;
      foreach (int[] o in placed) if (Math.Abs(o[0] - x) < C / 2 && Math.Abs(o[1] - y) < C / 2) return; // déjà trouvé depuis un autre coin
      placed.Add(new int[] { x, y });
      found.Add("[" + id + "," + x + "," + y + "," + Bars(x, y) + "]"); next.Enqueue(new int[] { x, y });
    };
    // 1er passage : trois coins nets (seuls repères de la grille des uniques) ; 2e : deux suffisent
    for (int pass = 0; pass < 2; pass++) for (int y = 0; y + C <= h; y += 3) for (int x = 0; x + C <= w; x += 3) {
      // coins bas et coin haut droit au fond bleu nuit (le coin haut gauche porte la quantité) ; l'un des trois peut être en partie couvert par l'image ou par « II »
      int left = box(x + a, y + C - b - a), right = box(x + C - b - a, y + C - b - a), top = box(x + C - b - a, y + a), full = (b * b * 8 + 9) / 10;
      int clear = (left >= full ? 1 : 0) + (right >= full ? 1 : 0) + (top >= full ? 1 : 0);
      if (pass == 0 ? clear < 3 : clear < 2 || Math.Min(left, Math.Min(right, top)) * 10 < b * b * 3) continue;
      int ex = x + a, ey = y + C - a - 1; int n = 0; bool fromLeft = left >= full;
      if (fromLeft) while (ex > 0 && n++ < C / 4 && Navy(ex - 1, ey)) ex--;
      else { ex = x + C - a - 1; while (ex < w - 1 && n++ < C / 4 && Navy(ex + 1, ey)) ex++; }
      n = 0; int col = fromLeft ? ex + 2 : ex - 2; while (ey < h - 1 && n++ < C / 4 && Navy(col, ey + 1)) ey++;
      if (!fromLeft) ex -= C - 1;
      if (pass == 0) votes.Add(new int[] { ex, ey - C + 1 });
      test(ex, ey - C + 1);
    }
    // voisines d'un objet reconnu : fond vert (survolé), rouge, ou caché par une lueur
    while (next.Count > 0) { int[] c = next.Dequeue(); test(c[0] - C, c[1]); test(c[0] + C, c[1]); test(c[0], c[1] - C); test(c[0], c[1] + C); }
    return "[" + string.Join(",", found.ToArray()) + "]";
  }
}
`;
