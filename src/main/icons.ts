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
    // gemmes brutes : même image pour tous les niveaux ; le niveau est écrit au-dessus de la rangée (gemLevel), même si un seul est coté
    const gem = names[0]!.match(/^(Uncut \w+ Gem) \(Level \d+\)$/)?.[1];
    if (gem && names.every((n) => n.startsWith(`${gem} (`))) return { url, name: gem };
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

/** Change quand les images sont à refaire ; pas quand poe.ninja rend les mêmes dans un autre ordre (chaque heure, d'après les échanges). */
export function iconsKey(prices: Prices, cell: number): string {
  const sorted = <T extends { url: string }>(l: T[]) => l.sort((a, b) => (a.url < b.url ? -1 : a.url > b.url ? 1 : 0));
  return JSON.stringify([cell, sorted(iconList(prices)), sorted(bigIconList(prices))]);
}

/** Image gardée sur le disque après le premier téléchargement, en adresse « data: ». */
async function load(url: string, dir: string): Promise<string> {
  const local = join(dir, url.replace(/^https:\/\/[^/]+\//, '').replace(/[^\w.-]/g, '_').slice(-120));
  if (!existsSync(local)) {
    const get = async () => {
      const r = await fetch(url, { signal: AbortSignal.timeout(15_000) });
      if (!r.ok) throw new Error(`image : HTTP ${r.status}`);
      if (/^text\//.test(r.headers.get('content-type') ?? '')) throw new Error('image : page web reçue à la place'); // gardée, elle ne serait plus jamais redemandée
      return r;
    };
    const r = await get().catch(get); // une coupure d'un instant : deuxième essai
    writeWhole(local, Buffer.from(await r.arrayBuffer()));
  }
  return `data:image/${url.endsWith('.png') ? 'png' : 'webp'};base64,${readFileSync(local).toString('base64')}`;
}

/** Modèles des uniques (missing : images pas téléchargées) : pour chacun, w et h en cases (2 octets), puis l'image à BIG pixels par case, RGBA. */
export async function buildBigIcons(prices: Prices, dir: string, file: string, pixels: Pixels, missing: (url: string) => void = () => {}): Promise<BigIcon[]> {
  mkdirSync(dir, { recursive: true });
  const list = bigIconList(prices), kept: BigIcon[] = [], out: Buffer[] = [];
  for (let k = 0; k < list.length; k += 8) {
    const part = list.slice(k, k + 8);
    const images = await Promise.all(part.map(async (i) => ({ url: await load(i.url, dir).catch(() => { missing(i.url); return ''; }), w: i.w * BIG, h: i.h * BIG, cell: false })));
    (await pixels(images)).forEach((p, j) => { if (p) { out.push(Buffer.from([part[j]!.w, part[j]!.h]), Buffer.from(p, 'base64')); kept.push(part[j]!); } });
  }
  writeFileSync(file, Buffer.concat(out));
  return kept;
}

/** Prépare le fichier de modèles lu par le comparateur (une image de cell × cell par objet, RGBA) ; renvoie les objets, dans l'ordre du fichier. */
export async function buildIcons(prices: Prices, cell: number, dir: string, file: string, pixels: Pixels, missing: (url: string) => void = () => {}): Promise<IconName[]> {
  mkdirSync(dir, { recursive: true });
  const list = iconList(prices), names: IconName[] = [], out: Buffer[] = [];
  for (let k = 0; k < list.length; k += 8) {
    const part = list.slice(k, k + 8);
    const images = await Promise.all(part.map(async (i) => ({ url: await load(i.url, dir).catch(() => { missing(i.url); return ''; }), w: cell, h: cell, cell: true })));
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
  // Chaque image, posée sur le fond bleu nuit d'une case, à S pixels de côté (et S / 2 pour trier vite) ; sans le coin de la quantité ni le bord.
  const int S = 32; static string loaded = ""; static int N; static float[][] T, ct; static bool[] M, cm;
  static void Load(string path, int cell) {
    string key = path + "|" + cell + "|" + File.GetLastWriteTimeUtc(path).Ticks; if (key == loaded) return;
    byte[] d = File.ReadAllBytes(path); N = d.Length / (cell * cell * 4); T = new float[N][]; ct = new float[N][]; double z = cell / (double)S;
    M = new bool[S * S]; cm = new bool[S * S / 4];
    for (int i = 0; i < S * S; i++) { int r = i / S, c = i % S; M[i] = r > 0 && c > 0 && r < S - 1 && c < S - 1 && !(r < S * 0.36 && c < S * 0.5); if (M[i]) cm[r / 2 * (S / 2) + c / 2] = true; }
    for (int n = 0; n < N; n++) {
      T[n] = new float[S * S * 3];
      for (int r = 0; r < S; r++) for (int c = 0; c < S; c++) {
        double e = 0, f = 0, g = 0, a = 0, w = 0;
        for (int y = (int)(r * z); y < Math.Min(cell, Math.Ceiling((r + 1) * z)); y++) for (int x = (int)(c * z); x < Math.Min(cell, Math.Ceiling((c + 1) * z)); x++) {
          double k = (Math.Min(y + 1, (r + 1) * z) - Math.Max(y, r * z)) * (Math.Min(x + 1, (c + 1) * z) - Math.Max(x, c * z)); int o = (n * cell * cell + y * cell + x) * 4; double al = d[o + 3] / 255.0;
          e += k * al * d[o]; f += k * al * d[o + 1]; g += k * al * d[o + 2]; a += k * al; w += k; }
        int q = (r * S + c) * 3; T[n][q] = (float)((e + (w - a) * 4) / w); T[n][q + 1] = (float)((f + (w - a) * 4) / w); T[n][q + 2] = (float)((g + (w - a) * 38) / w);
      }
      ct[n] = Shrink(T[n]);
    }
    loaded = key; known.Clear();
  }
  static float[] Shrink(float[] p) {
    int h = S / 2; float[] s = new float[h * h * 3];
    for (int i = 0; i < S * S; i++) { int b = i / S / 2 * h + i % S / 2; for (int k = 0; k < 3; k++) s[b * 3 + k] += p[i * 3 + k] / 4; }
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
  // morceau d'écran où il ne reste que le texte clair (info-bulle à demi transparente : le décor derrière gênait la lecture), en BGRA
  public static byte[] Clean(int x0, int y0, int w, int h) {
    byte[] p = new byte[w * h * 4];
    for (int y = 0; y < h; y++) for (int x = 0; x < w; x++) { int o = ((y0 + y) * W + x0 + x) * 4, q = (y * w + x) * 4, v = Math.Max(I[o], Math.Max(I[o + 1], I[o + 2]));
      p[q] = p[q + 1] = p[q + 2] = (byte)(v < 95 ? 0 : Math.Min(255, (v - 95) * 2)); p[q + 3] = 255; }
    return p;
  }
  // couleur d'un texte clair sur fond sombre : moyenne de ses points les plus lumineux (0xRRGGBB)
  public static int Tint(int x, int y, int w, int h) {
    if (I == null) return 0; int top = 0; long r = 0, g = 0, b = 0, n = 0;
    for (int pass = 0; pass < 2; pass++) for (int j = Math.Max(0, y); j < Math.Min(H, y + h); j++) for (int i = Math.Max(0, x); i < Math.Min(W, x + w); i++) {
      int o = (j * W + i) * 4, v = Math.Max(I[o], Math.Max(I[o + 1], I[o + 2])); if (pass == 0) top = Math.Max(top, v); else if (v * 10 >= top * 8) { b += I[o]; g += I[o + 1]; r += I[o + 2]; n++; } }
    return n == 0 ? 0 : (int)(r / n << 16 | g / n << 8 | b / n);
  }
  // carré de l'écran ramené à S pixels de côté
  static float[] Cut(double x, double y, double side) {
    if (x < 0 || y < 0 || x + side > W || y + side > H) return null;
    float[] p = new float[S * S * 3]; double z = side / S;
    for (int r = 0; r < S; r++) { double y0 = y + r * z, y1 = y0 + z;
      for (int c = 0; c < S; c++) { double x0 = x + c * z, x1 = x0 + z, e = 0, f = 0, g = 0, w = 0;
        for (int v = (int)y0; v < y1 && v < H; v++) for (int u = (int)x0; u < x1 && u < W; u++) { double k = (Math.Min(v + 1, y1) - Math.Max(v, y0)) * (Math.Min(u + 1, x1) - Math.Max(u, x0)); int o = (v * W + u) * 4; e += k * I[o + 2]; f += k * I[o + 1]; g += k * I[o]; w += k; }
        int q = (r * S + c) * 3; p[q] = (float)(e / w); p[q + 1] = (float)(f / w); p[q + 2] = (float)(g / w); } }
    return p;
  }
  // Objet de la case (x, y, côté) ; -1 si ce n'est pas net. Mesuré sur 5 minutes de jeu à la manette (23/12/2026) : bon objet 0,86 à 0,97, fausse piste sous 0,77 ;
  // un numéro de niveau posé dessus fait baisser jusqu'à 0,71, mais loin devant le deuxième.
  // alt : les autres objets à égalité (moins de 0,01 d'écart)
  static int Match(int x, int y, int side, List<int> alt) {
    double[] v = new double[N]; int[] order = new int[N]; for (int n = 0; n < N; n++) order[n] = n;
    foreach (int g in new int[] { 1, 4 }) { float[] p = Cut(x - g / 2.0, y - g / 2.0, side + g); if (p == null) return -1; float[] s = Shrink(p); for (int n = 0; n < N; n++) v[n] = Math.Min(v[n], -Score(s, ct[n], cm)); }
    Array.Sort(v, order); if (-v[0] < 0.55) return -1;
    var cuts = new Dictionary<int, float[]>(); int last = 0; while (last < Math.Min(40, N) && v[last] < v[0] + 0.12) last++; // 25 essences ont la même forme
    double[] best = new double[last]; int[] at = new int[last]; double first = -1, second = -1; int id = -1;
    Func<int, float[]> cut = key => { float[] p; if (!cuts.TryGetValue(key, out p)) { int dg = key % 20 - 9; cuts[key] = p = Cut(x + key / 400 - 9 - dg / 2.0, y + key / 20 % 20 - 9 - dg / 2.0, side + dg); } return p; };
    for (int k = 0; k < last; k++) { // place et taille exactes, à quelques pixels près
      int bx = 0, by = 0, bg = 2; best[k] = -1;
      foreach (int step in new int[] { 2, 1 }) { int ox = bx, oy = by, og = bg; if (step == 1 && best[k] < first - 0.05) break;
        for (int g = -1; g <= 1; g++) for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { int dx = ox + i * step, dy = oy + j * step, dg = og + g * step, key = (dx + 9) * 400 + (dy + 9) * 20 + dg + 9; float[] p = cut(key); if (p == null) continue;
          double e = Score(p, T[order[k]], M); if (e > best[k]) { best[k] = e; bx = dx; by = dy; bg = dg; at[k] = key; } } }
      first = Math.Max(first, best[k]); }
    // la bonne place est la même pour tous : chacun est noté aux places trouvées par les trois meilleurs
    int[] rank = new int[last]; for (int k = 0; k < last; k++) rank[k] = k; Array.Sort(rank, (a, c) => best[c].CompareTo(best[a]));
    for (int n = 0; n < Math.Min(3, last); n++) { float[] p = at[rank[n]] > 0 ? cut(at[rank[n]]) : null; if (p != null) for (int k = 0; k < last; k++) best[k] = Math.Max(best[k], Score(p, T[order[k]], M)); }
    first = -1; for (int k = 0; k < last; k++) if (best[k] > first) { second = first; first = best[k]; id = order[k]; } else if (best[k] > second) second = best[k];
    if (first >= 0.85) for (int k = 0; k < last; k++) if (order[k] != id && best[k] > first - 0.01) alt.Add(order[k]);
    return first >= 0.85 || first >= 0.7 && first - second >= 0.2 ? id : -1;
  }
  class Cell { public int X, Y, Side, Id, Bars; public float[] Look; public List<int> Alt = new List<int>(); }
  static List<Cell> known = new List<Cell>(); // cases de la lecture précédente : pas recomparées si rien n'a changé
  static bool Blue(int o) { return I[o] >= 24 && I[o] < 75 && I[o + 1] < 26 && I[o + 2] < 26; }
  // Cases carrées au fond bleu nuit, d'après leurs coins : leur taille change d'un onglet à l'autre (60 pixels pour les gemmes, 70 pour les monnaies, à 1440 de haut).
  static List<int[]> Squares() {
    int[] sum = new int[(W + 1) * (H + 1)]; for (int y = 0; y < H; y++) { int row = 0; for (int x = 0; x < W; x++) { if (Blue((y * W + x) * 4)) row++; sum[(y + 1) * (W + 1) + x + 1] = sum[y * (W + 1) + x + 1] + row; } }
    int k = Math.Max(4, H / 240); Func<int, int, int, int, int> box = (x, y, w, h) => sum[(y + h) * (W + 1) + x + w] - sum[y * (W + 1) + x + w] - sum[(y + h) * (W + 1) + x] + sum[y * (W + 1) + x];
    List<int[]>[] c = { new List<int[]>(), new List<int[]>(), new List<int[]>(), new List<int[]>() }; // haut gauche, haut droit, bas gauche, bas droit
    for (int y = k + 2; y < H - k - 2; y++) for (int x = k + 2; x < W - k - 2; x++) {
      int o = (y * W + x) * 4; if (!Blue(o)) continue;
      for (int n = 0; n < 4; n++) { int sx = n % 2 == 0 ? -1 : 1, sy = n < 2 ? -1 : 1; if (Blue(o + sx * 8) || Blue(o + sy * 2 * W * 4)) continue;
        int bx = sx < 0 ? x : x - k + 1, by = sy < 0 ? y : y - k + 1;
        if (box(bx, by, k, k) * 10 < k * k * 8 || box(x + 2 * sx, by, 1, k) > 1 || box(bx, y + 2 * sy, k, 1) > 1) continue;
        bool twin = false; for (int q = c[n].Count - 1; q >= 0 && q > c[n].Count - 40; q--) if (Math.Abs(c[n][q][0] - x) < 4 && Math.Abs(c[n][q][1] - y) < 4) { twin = true; break; }
        if (!twin) c[n].Add(new int[] { x, y }); } }
    double u = H / 1440.0; List<int[]> all = new List<int[]>();
    Action<int, int, int> add = (x, y, s) => { if (s < 54 * u || s > 78 * u || x < 4 || y < 4 || x + s + 4 > W || y + s + 4 > H) return; int[] same = all.Find(o => Math.Abs(o[0] - x) < 4 && Math.Abs(o[1] - y) < 4 && Math.Abs(o[2] - s) < 4); if (same != null) same[3]++; else all.Add(new int[] { x, y, s, 1 }); };
    foreach (int[] a in c[2]) { foreach (int[] b in c[3]) if (Math.Abs(a[1] - b[1]) <= 2) add(a[0], a[1] - b[0] + a[0], b[0] - a[0]); foreach (int[] b in c[1]) if (Math.Abs(b[0] - a[0] - a[1] + b[1]) <= 3) add(a[0], b[1], b[0] - a[0]); }
    foreach (int[] a in c[3]) { foreach (int[] b in c[1]) if (Math.Abs(a[0] - b[0]) <= 2) add(a[0] - a[1] + b[1], b[1], a[1] - b[1]); foreach (int[] b in c[0]) if (Math.Abs(a[0] - b[0] - a[1] + b[1]) <= 3) add(b[0], b[1], a[0] - b[0]); }
    foreach (int[] a in c[0]) { foreach (int[] b in c[1]) if (Math.Abs(a[1] - b[1]) <= 2) add(a[0], a[1], b[0] - a[0]); foreach (int[] b in c[2]) if (Math.Abs(a[0] - b[0]) <= 2) add(a[0], a[1], b[1] - a[1]); }
    all.Sort((a, b) => b[3] != a[3] ? b[3] - a[3] : a[1] != b[1] ? a[1] - b[1] : a[0] - b[0]); // la mieux confirmée d'abord
    List<int[]> kept = new List<int[]>(); foreach (int[] a in all) if (kept.Count < 400 && !kept.Exists(o => Math.Abs(o[0] - a[0]) < o[2] / 2 && Math.Abs(o[1] - a[1]) < o[2] / 2)) kept.Add(a);
    return kept;
  }
  // « II » / « III » blancs en bas à droite de la case : nombre de barres verticales
  static int Bars(int x, int y, int C) {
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
  const int R = ${BIG}, K = 7; const double BMIN = 0.80, BGAP = 0.12;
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
    bigLoaded = key; grids.Clear(); spots.Clear();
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
    LoadBig(path); List<string> found = new List<string>(); List<int[]> left = new List<int[]>(votes); List<double[]> taken = new List<double[]>();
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
    Loose(found); return "[" + string.Join(",", found.ToArray()) + "]";
  }
  // ---- Uniques hors d'une grille bleu nuit : cartes de l'onglet Uniques (cadre orange) et équipement porté (places fixes, interface manette)
  class Spot { public double X, Y, Pitch; public int X0, Y0, W, H, Id = -1; public bool Card; public int[][] Sizes; public float[] Look; }
  static List<Spot> spots = new List<Spot>();
  static bool Orange(int x, int y) { int o = (y * W + x) * 4; return I[o + 2] >= 95 && I[o + 1] >= 40 && I[o + 2] - I[o] >= 45; }
  static readonly int[][] ANY = { new[]{1,1}, new[]{1,2}, new[]{1,3}, new[]{1,4}, new[]{2,1}, new[]{2,2}, new[]{2,3}, new[]{2,4} };
  static List<Spot> Spots() {
    List<Spot> all = new List<Spot>(); double u = H / 1440.0;
    for (int y = (int)(H * 0.3); y < H * 0.92; y++) for (int x = 1; x < W / 2; x++) { // bas d'une carte : longue ligne orange, et ses deux côtés
      if (!Orange(x, y) || Orange(x - 1, y)) continue; int e = x; while (e < W - 1 && Orange(e + 1, y)) e++;
      int w = e - x + 1; if (w < 70 * u || w > 200 * u) { x = e; continue; }
      int h = (int)(w * 1.53), side = 0; for (int k = 1; k <= 10; k++) { int v = y - h * k / 12; if (v < 0) break; bool l = false, r = false; for (int d = 0; d < 4; d++) { l |= Orange(x + d, v); r |= Orange(e - d, v); } if (l && r) side++; }
      if (side >= 6 && !all.Exists(o => Math.Abs(o.X0 - x) < 8 && Math.Abs(o.Y0 + o.H - y) < 12)) all.Add(new Spot { X = x + w / 2.0, Y = y - w * 0.655, Pitch = w * 0.27, X0 = x, Y0 = y - h, W = w, H = h, Sizes = ANY, Card = true });
      x = e;
    }
    double[][] worn = { new double[]{1706.5,370.5,2,4}, new double[]{2223,370.5,2,4}, new double[]{1965.5,284.5,2,2}, new double[]{1965.5,476.5,2,3}, new double[]{1805.5,604,2,2}, new double[]{2125,604,2,2}, new double[]{1964,635.5,2,1}, new double[]{1837.5,468,1,1}, new double[]{2094.5,468,1,1}, new double[]{2094.5,362,1,1} };
    int dark = 0; // inventaire ouvert : presque tous les emplacements ont un fond noir dans leurs coins
    foreach (double[] s in worn) { int near = 0; foreach (int sx in new[] { -1, 1 }) foreach (int sy in new[] { -1, 1 }) { int x = (int)((s[0] + sx * (s[2] * 35 - 9)) * u), y = (int)((s[1] + sy * (s[3] * 35 - 9)) * u); if (x < 0 || y < 0 || x >= W || y >= H) continue; int o = (y * W + x) * 4; if (I[o + 2] < 48 && Math.Abs(I[o + 2] - I[o]) < 14 && Math.Abs(I[o + 1] - I[o]) < 14) near++; } if (near >= 2) dark++; }
    if (W * 9 == H * 16 && dark >= 8) foreach (double[] s in worn) { int w = (int)(s[2] * 70 * u), h = (int)(s[3] * 70 * u); int a = (int)s[2], b = (int)s[3];
      all.Add(new Spot { X = s[0] * u, Y = s[1] * u, Pitch = 68 * u, X0 = (int)(s[0] * u) - w / 2, Y0 = (int)(s[1] * u) - h / 2, W = w, H = h, Sizes = b == 4 ? new[] { new[]{1,3}, new[]{1,4}, new[]{2,2}, new[]{2,3}, new[]{2,4} } : new[] { new[]{a,b} } }); }
    return all;
  }
  static void Loose(List<string> found) {
    List<Spot> now = Spots();
    System.Threading.Tasks.Parallel.ForEach(now, new System.Threading.Tasks.ParallelOptions { MaxDegreeOfParallelism = 3 }, s => {
      s.Look = Patch((int)s.X, (int)s.Y, Math.Min(s.W, s.H) * 0.9, 12); if (s.Look == null) return;
      Spot old = spots.Find(o => o.X0 == s.X0 && o.Y0 == s.Y0 && o.W == s.W && o.Look != null); bool still = old != null;
      for (int i = 0; still && i < s.Look.Length; i++) if (Math.Abs(s.Look[i] - old.Look[i]) > 6) still = false;
      if (still) { s.Id = old.Id; s.Look = old.Look; return; }
      double first = -1, second = -1; int best = -1;
      List<double[]> hits = new List<double[]>(); var cuts = new Dictionary<int, List<float[]>>();
      foreach (int[] z in s.Sizes) {
        List<float[]> own = new List<float[]>(), small = new List<float[]>(); cuts[z[0] * 10 + z[1]] = own;
        foreach (double g in new double[] { 0.92, 0.96, 1, 1.04, 1.08 }) for (int dy = -2; dy <= 2; dy++) for (int dx = -2; dx <= 2; dx++) { double q = s.Pitch * g; float[] p = Grab(s.X - z[0] * q / 2 + dx * q * 0.05, s.Y - z[1] * q / 2 + dy * q * 0.05, z[0], z[1], q); if (p != null) { own.Add(p); small.Add(Blocks(p, z[0] * R, z[1] * R)); } }
        for (int n = 0; n < bs.Count; n++) { if (bs[n][0] != z[0] || bs[n][1] != z[1]) continue; double top = -1; foreach (float[] c in small) top = Math.Max(top, Score(c, bc[n], bcm[n])); hits.Add(new double[] { top, n }); } }
      hits.Sort((a, c) => c[0].CompareTo(a[0]));
      foreach (double[] t in hits.GetRange(0, Math.Min(6, hits.Count))) { int n = (int)t[1]; double top = -1; foreach (float[] c in cuts[bs[n][0] * 10 + bs[n][1]]) top = Math.Max(top, Score(c, bt[n], bm[n])); if (top > first) { second = first; first = top; best = n; } else if (top > second) second = top; }
      // carte : c'est forcément un unique (bons : 0,70 à 0,77, avec 0,16 d'avance) ; équipement porté : un rare peut ressembler à un unique
      if (s.Card ? first >= 0.65 && first - second >= 0.12 : first >= BMIN && first - second >= BGAP) s.Id = best;
    });
    spots = now; foreach (Spot s in now) if (s.Id >= 0) found.Add("[" + s.Id + "," + s.X0 + "," + s.Y0 + "," + s.W + "," + s.H + "]");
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

  /** bgra : l'image, w × h ; renvoie [[numéro d'image, x, y, barres, côté, autres numéros à égalité…], …] en JSON. */
  public static string Find(byte[] bgra, int w, int h, string path, int cell) {
    Load(path, cell); I = bgra; W = w; H = h; List<Cell> now = new List<Cell>();
    foreach (int[] q in Squares()) now.Add(new Cell { X = q[0], Y = q[1], Side = q[2] });
    // case choisie à la manette ou survolée : son fond n'est plus bleu nuit ; elle est cherchée là où elle était
    int same = 0; foreach (Cell k in known) if (now.Exists(o => Math.Abs(o.X - k.X) < 4 && Math.Abs(o.Y - k.Y) < 4)) same++;
    if (same >= 3 || same * 2 > known.Count) foreach (Cell k in known) if (k.Id >= 0 && !now.Exists(o => Math.Abs(o.X - k.X) < k.Side / 2 && Math.Abs(o.Y - k.Y) < k.Side / 2)) now.Add(new Cell { X = k.X, Y = k.Y, Side = k.Side });
    System.Threading.Tasks.Parallel.ForEach(now, new System.Threading.Tasks.ParallelOptions { MaxDegreeOfParallelism = 3 }, c => {
      c.Id = -1; float[] p = Cut(c.X, c.Y, c.Side); if (p == null) return; c.Look = Shrink(p);
      Cell old = known.Find(o => o.Look != null && Math.Abs(o.X - c.X) < 3 && Math.Abs(o.Y - c.Y) < 3 && Math.Abs(o.Side - c.Side) < 3); bool still = old != null;
      for (int i = 0; still && i < c.Look.Length; i++) if (Math.Abs(c.Look[i] - old.Look[i]) > 8) still = false;
      if (still) { c.Id = old.Id; c.Bars = old.Bars; c.Look = old.Look; c.Alt = old.Alt; return; }
      c.Id = Match(c.X, c.Y, c.Side, c.Alt); if (c.Id >= 0) c.Bars = Bars(c.X, c.Y, c.Side);
    });
    known = now; Votes(w, h);
    List<string> found = new List<string>(); foreach (Cell c in now) if (c.Id >= 0) found.Add("[" + c.Id + "," + c.X + "," + c.Y + "," + c.Bars + "," + c.Side + string.Concat(c.Alt.ConvertAll(a => "," + a).ToArray()) + "]");
    return "[" + string.Join(",", found.ToArray()) + "]";
  }
  // Coins de cases bleu nuit : repères de la grille des objets de plusieurs cases
  static void Votes(int w, int h) {
    int C = (int)Math.Round(h * 70.0 / 1440); int[] sum = new int[(w + 1) * (h + 1)];
    for (int y = 0; y < h; y++) { int row = 0; for (int x = 0; x < w; x++) { if (Navy(x, y)) row++; sum[(y + 1) * (w + 1) + x + 1] = sum[y * (w + 1) + x + 1] + row; } }
    int b = Math.Max(4, C / 8), a = 3, full = (b * b * 8 + 9) / 10;
    Func<int, int, int> box = (x, y) => sum[(y + b) * (w + 1) + x + b] - sum[y * (w + 1) + x + b] - sum[(y + b) * (w + 1) + x] + sum[y * (w + 1) + x];
    votes = new List<int[]>();
    for (int y = 0; y + C <= h; y += 3) for (int x = 0; x + C <= w; x += 3) {
      if (box(x + a, y + C - b - a) < full || box(x + C - b - a, y + C - b - a) < full || box(x + C - b - a, y + a) < full) continue;
      int ex = x + a, ey = y + C - a - 1, n = 0; while (ex > 0 && n++ < C / 4 && Navy(ex - 1, ey)) ex--;
      n = 0; while (ey < h - 1 && n++ < C / 4 && Navy(ex + 2, ey + 1)) ey++;
      votes.Add(new int[] { ex, ey - C + 1 });
    }
    // une case fait 70 pixels à la souris, 72 à la manette : l'écart qui met d'accord le plus de repères
    pitch = h * 70.0 / 1440; int top = 0;
    foreach (double q in new double[] { h * 70.0 / 1440, h * 72.0 / 1440 }) { int most = 0; foreach (int[] v in votes) most = Math.Max(most, votes.FindAll(o => Off(o[0] - v[0], q) <= 1 && Off(o[1] - v[1], q) <= 1).Count); if (most > top) { top = most; pitch = q; } }
  }
  static double pitch;
}
`;
