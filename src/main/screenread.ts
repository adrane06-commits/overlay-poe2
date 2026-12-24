// Lecture de l'écran autour de la souris, par la reconnaissance de texte de Windows (français). Passif : une capture d'écran, gardée en
// mémoire et jamais enregistrée ni envoyée. Sert au prix au survol (src/engine/pricetags.ts : des noms entiers, décision du 22/12/2026).
// readTooltip, plus bas, est l'ESSAI du 14/12/2026 sur les mods : copie de développement lancée avec OVERLAY_ECRAN=1 seulement,
// jamais dans l'overlay installé (CLAUDE.md : refusé, niveau d'objet absent, valeurs parfois mal lues).
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ScreenLine } from '../engine/pricetags.ts';
import { MATCHER } from './icons.ts';
import type { Lang } from '../engine/parseItem.ts';
import type { PatchData } from '../engine/types.ts';

// Une info-bulle qui s'ouvre recouvre des objets : leurs prix doivent partir tout de suite, sans attendre la lecture suivante (environ une
// demi-seconde). Un fil à part compare chaque case à son image lors de la lecture, et annonce celles qui ne se ressemblent plus.
const GUARD = String.raw`
using System; using System.Collections.Generic; using System.Drawing; using System.Drawing.Imaging; using System.Runtime.InteropServices; using System.Text.RegularExpressions; using System.Threading;
public static class Guard {
  static readonly object gate = new object(); static List<int[]> cells = new List<int[]>(); static List<double[]> looks = new List<double[]>(); static DateTime end; static Thread thread;
  // 8 × 8 moyennes de lumière ; image de largeur w, case en (x, y)
  public static double[] Look(byte[] p, int w, int h, int x, int y, int cw, int ch) {
    double[] v = new double[64]; int[] n = new int[64];
    for (int j = 0; j < ch; j += 2) for (int i = 0; i < cw; i += 2) { int a = x + i, b = y + j; if (a < 0 || b < 0 || a >= w || b >= h) continue; int o = (b * w + a) * 4, k = j * 8 / ch * 8 + i * 8 / cw; v[k] += p[o] + p[o + 1] + p[o + 2]; n[k]++; }
    for (int k = 0; k < 64; k++) if (n[k] > 0) v[k] /= n[k];
    return v;
  }
  // 1 : même image ; une case éclairée (souris dessus) reste proche de 1 ; une info-bulle à demi transparente laisse la même image, très assombrie
  public static double Same(double[] a, double[] b) {
    double ma = 0, mb = 0, ab = 0, aa = 0, bb = 0; for (int k = 0; k < 64; k++) { ma += a[k] / 64; mb += b[k] / 64; }
    for (int k = 0; k < 64; k++) { ab += (a[k] - ma) * (b[k] - mb); aa += (a[k] - ma) * (a[k] - ma); bb += (b[k] - mb) * (b[k] - mb); }
    return Math.Min(ab / Math.Sqrt(aa * bb + 1e-6), Math.Sqrt(bb / (aa + 1e-6)));
  }
  public static void Watch(byte[] p, int w, int h, int left, int top, string icons, string uniques) {
    List<int[]> c = new List<int[]>(); List<double[]> l = new List<double[]>();
    foreach (Match m in Regex.Matches(icons, @"\[(\d+),(\d+),(\d+),(\d+),(\d+)")) c.Add(new[] { int.Parse(m.Groups[2].Value), int.Parse(m.Groups[3].Value), int.Parse(m.Groups[5].Value), int.Parse(m.Groups[5].Value) });
    foreach (Match m in Regex.Matches(uniques, @"\[(\d+),(\d+),(\d+),(\d+),(\d+)")) c.Add(new[] { int.Parse(m.Groups[2].Value), int.Parse(m.Groups[3].Value), int.Parse(m.Groups[4].Value), int.Parse(m.Groups[5].Value) });
    foreach (int[] r in c) { l.Add(Look(p, w, h, r[0], r[1], r[2], r[3])); r[0] += left; r[1] += top; }
    lock (gate) { cells = c; looks = l; end = DateTime.UtcNow.AddSeconds(2); }
    if (thread == null) { thread = new Thread(Loop); thread.IsBackground = true; thread.Priority = ThreadPriority.BelowNormal; thread.Start(); }
  }
  static void Loop() {
    while (true) { Thread.Sleep(80); try { Check(); } catch (Exception) { Thread.Sleep(1000); } } // écran verrouillé, par exemple
  }
  static void Check() {
    List<int[]> c; List<double[]> l; lock (gate) { c = cells; l = looks; if (c.Count == 0 || DateTime.UtcNow > end) return; }
    int x0 = int.MaxValue, y0 = int.MaxValue, x1 = int.MinValue, y1 = int.MinValue;
    foreach (int[] r in c) { x0 = Math.Min(x0, r[0]); y0 = Math.Min(y0, r[1]); x1 = Math.Max(x1, r[0] + r[2]); y1 = Math.Max(y1, r[1] + r[3]); }
    int w = x1 - x0, h = y1 - y0; byte[] p = new byte[w * h * 4];
    using (Bitmap b = new Bitmap(w, h, PixelFormat.Format32bppArgb)) {
      using (Graphics g = Graphics.FromImage(b)) g.CopyFromScreen(x0, y0, 0, 0, b.Size);
      BitmapData d = b.LockBits(new Rectangle(0, 0, w, h), ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb); Marshal.Copy(d.Scan0, p, 0, p.Length); b.UnlockBits(d);
    }
    List<string> gone = new List<string>(); List<int[]> c2 = new List<int[]>(); List<double[]> l2 = new List<double[]>();
    for (int k = 0; k < c.Count; k++) { int[] r = c[k]; if (Same(l[k], Look(p, w, h, r[0] - x0, r[1] - y0, r[2], r[3])) < 0.6) gone.Add("[" + r[0] + "," + r[1] + "]"); else { c2.Add(r); l2.Add(l[k]); } }
    if (gone.Count == 0) return;
    lock (gate) { if (cells != c) return; cells = c2; looks = l2; } // une nouvelle lecture est passée devant
    Console.Out.WriteLine("{\"gone\":[" + string.Join(",", gone.ToArray()) + "]}");
  }
}
`;

// Un processus PowerShell qui reste ouvert : il reçoit « x y » (pixels physiques), capture autour, lit le texte, renvoie les lignes en JSON.
const SCRIPT = String.raw`
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName System.Drawing, System.Runtime.WindowsRuntime
Add-Type 'using System.Runtime.InteropServices; public static class Dpi { [DllImport("user32.dll")] public static extern bool SetProcessDPIAware(); }'
[Dpi]::SetProcessDPIAware() | Out-Null
Add-Type -TypeDefinition @'
${MATCHER}
'@
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
${GUARD}
'@
$null = [Windows.Storage.Streams.IRandomAccessStream, Windows.Storage.Streams, ContentType = WindowsRuntime]
$null = [Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType = WindowsRuntime]
$null = [Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics, ContentType = WindowsRuntime]
$null = [Windows.Globalization.Language, Windows.Globalization, ContentType = WindowsRuntime]
$asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation@1' })[0]
function Await($op, [Type]$t) { $task = $asTask.MakeGenericMethod($t).Invoke($null, @($op)); $task.Wait(); $task.Result }
$engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage([Windows.Globalization.Language]::new('fr-FR'))
Add-Type -AssemblyName System.Windows.Forms
if ($null -eq $engine) { [Console]::Out.WriteLine('"langue"') }
# lignes lues dans une image agrandie z fois, dont le coin est en (l, t) sur cet écran ; l'image est libérée
function Read-Lines($bmp, $z, $l, $t) {
  if ($z -gt 1) {
    $big = New-Object System.Drawing.Bitmap ([int]($bmp.Width * $z)), ([int]($bmp.Height * $z))
    $g = [System.Drawing.Graphics]::FromImage($big); $g.InterpolationMode = 'HighQualityBicubic'; $g.DrawImage($bmp, 0, 0, $big.Width, $big.Height); $g.Dispose()
    $bmp.Dispose(); $bmp = $big
  }
  $ms = New-Object System.IO.MemoryStream
  $bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Bmp); $bmp.Dispose(); $ms.Position = 0
  $s = [System.IO.WindowsRuntimeStreamExtensions]::AsRandomAccessStream($ms)
  $d = Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($s)) ([Windows.Graphics.Imaging.BitmapDecoder])
  $sb = Await ($d.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
  $res = Await ($engine.RecognizeAsync($sb)) ([Windows.Media.Ocr.OcrResult])
  $s.Dispose(); $ms.Dispose(); $sb.Dispose()
  $json = ConvertTo-Json -Compress @($res.Lines | ForEach-Object {
    $a = 1e9; $c = 1e9; $d2 = 0; $e = 0
    foreach ($w in $_.Words) { $q = $w.BoundingRect; $a = [Math]::Min($a, $q.X); $c = [Math]::Min($c, $q.Y); $d2 = [Math]::Max($d2, $q.X + $q.Width); $e = [Math]::Max($e, $q.Y + $q.Height) }
    $lx = [int]($l + $a / $z); $ly = [int]($t + $c / $z); $lw = [int](($d2 - $a) / $z); $lh = [int](($e - $c) / $z)
    @{ t = $_.Text; x = $lx + $v.Left; y = $ly + $v.Top; w = $lw; h = $lh; c = [Icons]::Tint($lx, $ly, $lw, $lh) }
  })
  if ($json) { $json } else { '[]' }
}
while ($null -ne ($line = [Console]::In.ReadLine())) {
  # « x y », puis « côté modèles|modèles des uniques » ; « m x y numéro » : retenir l'objet sous la souris, sans réponse
  $keep = $line.StartsWith('m '); if ($keep) { $line = $line.Substring(2) }
  $part = $line.Split([char[]]' ', 4); $x = [int]$part[0]; $y = [int]$part[1]
  $v = [System.Windows.Forms.Screen]::FromPoint((New-Object System.Drawing.Point $x, $y)).Bounds
  $full = New-Object System.Drawing.Bitmap $v.Width, $v.Height
  $g = [System.Drawing.Graphics]::FromImage($full); $g.CopyFromScreen($v.Left, $v.Top, 0, 0, $full.Size); $g.Dispose()
  $icons = '[]'; $uniques = '[]'; $pins = '[]'
  if ($part.Count -ge 3) {
    $lock = $full.LockBits((New-Object System.Drawing.Rectangle 0, 0, $full.Width, $full.Height), 'ReadOnly', 'Format32bppArgb')
    $px = New-Object byte[] ($full.Width * $full.Height * 4)
    [System.Runtime.InteropServices.Marshal]::Copy($lock.Scan0, $px, 0, $px.Length); $full.UnlockBits($lock)
    if ($keep) { [Icons]::Remember($px, $full.Width, $full.Height, [int]$part[2], $x - $v.Left, $y - $v.Top); $full.Dispose(); continue }
    $files = $part[3].Split('|')
    $icons = [Icons]::Find($px, $full.Width, $full.Height, $files[0], [int]$part[2])
    if ($files[1]) { $uniques = [Icons]::FindBig($files[1]) }
    $pins = [Icons]::Pinned($x - $v.Left, $y - $v.Top)
    [Guard]::Watch($px, $full.Width, $full.Height, $v.Left, $v.Top, $icons, $uniques)
  }
  # tout l'écran : à la manette, la souris reste dans un coin, loin de l'objet choisi
  # petit écran : image agrandie, sinon des mots entiers sont perdus (« parfaite », vu à 1080 de haut)
  $z = if ($v.Height -lt 1440) { 2 } else { 1 }
  $text = Read-Lines $full $z 0 0
  # info-bulle d'équipement vue à la lecture d'avant : relue seule, sans le décor, deux fois plus grande
  $zone = 'null'
  if ($part.Count -ge 3 -and $files[2]) {
    $r = $files[2].Split(','); $zx = [Math]::Max(0, [int]$r[0] - $v.Left); $zy = [Math]::Max(0, [int]$r[1] - $v.Top); $zw = [Math]::Min([int]$r[2], $v.Width - $zx); $zh = [Math]::Min([int]$r[3], $v.Height - $zy)
    if ($zw -gt 50 -and $zh -gt 50) {
      $only = New-Object System.Drawing.Bitmap $zw, $zh, 'Format32bppArgb'
      $lock = $only.LockBits((New-Object System.Drawing.Rectangle 0, 0, $zw, $zh), 'WriteOnly', 'Format32bppArgb')
      [System.Runtime.InteropServices.Marshal]::Copy([Icons]::Clean($zx, $zy, $zw, $zh), 0, $lock.Scan0, $zw * $zh * 4); $only.UnlockBits($lock)
      $zone = Read-Lines $only (2 * $z) $zx $zy
    }
  }
  [Console]::Out.WriteLine('{"l":' + $text + ',"i":' + $icons + ',"u":' + $uniques + ',"z":' + $zone + ',"k":' + $pins + ',"x":' + $v.Left + ',"y":' + $v.Top + '}')
}
`.replace('IAsyncOperation@1', 'IAsyncOperation`1');

/** Modèles d'images à chercher : le fichier de buildIcons et le côté d'une case. */
export interface IconFile { file: string; cell: number; big?: string; zone?: number[] }
/** Reconnus à l'image : objets d'une case [numéro, x, y, barres, côté, autres numéros à égalité…], uniques [numéro, x, y, largeur, hauteur], objets retenus (leur numéro). zone : l'info-bulle demandée, relue en grand. top : haut de l'écran lu. */
export interface Seen { icons: number[][]; uniques: [number, number, number, number, number][]; pins: number[]; zone?: ScreenLine[] | null; top: number }

/** Lance le lecteur ; `ask(x, y)` demande une lecture de l'écran où est ce point, `onLines` reçoit les lignes lues et les images reconnues. `onGone` : coins des cases qui viennent d'être recouvertes. `remember` : retient l'objet à cet endroit. */
export function startScreenReader(onLines: (lines: ScreenLine[], seen: Seen) => void, onMissing: () => void = () => {}, onGone: (cells: [number, number][]) => void = () => {}): { ask: (x: number, y: number, icons?: IconFile) => boolean; remember: (id: number, x: number, y: number) => void; dead: () => boolean; stop: () => void } {
  const file = join(tmpdir(), 'overlay-ecran.ps1');
  writeFileSync(file, '﻿' + SCRIPT, 'utf8');
  const ps = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', file], { windowsHide: true });
  ps.stdout.setEncoding('utf8');
  let busy = false, buf = '';
  ps.stdout.on('data', (chunk: string) => {
    buf += chunk;
    for (let k; (k = buf.indexOf('\n')) >= 0; buf = buf.slice(k + 1)) {
      const line = buf.slice(0, k);
      if (line.startsWith('{"gone"')) { onGone(JSON.parse(line).gone); continue; } // pas une réponse à ask
      busy = false;
      try { const v = JSON.parse(line); if (v === 'langue') { ps.kill(); onMissing(); return; } const move = ([n, x, y, ...size]: number[]) => [n!, x! + v.x, y! + v.y, ...size]; onLines(v.l, { icons: v.i.map(move), uniques: v.u.map(move), pins: v.k, zone: v.z, top: v.y }); } catch { /* ligne d'erreur : ignorée */ }
    }
  });
  ps.stderr.on('data', (e) => console.error(String(e)));
  ps.on('error', (e) => console.error(e.message));
  ps.stdin.on('error', (e) => console.error(e.message)); // lecteur arrêté pendant l'envoi : sans ça, tout l'overlay s'arrête
  return { stop: () => ps.kill(), dead: () => ps.exitCode !== null || ps.signalCode !== null, remember: (id, x, y) => { if (ps.exitCode === null && !ps.killed) ps.stdin.write(`m ${Math.round(x)} ${Math.round(y)} ${id}\n`); }, ask: (x, y, icons) => { if (busy || ps.exitCode !== null || ps.killed) return false; busy = true; ps.stdin.write(`${Math.round(x)} ${Math.round(y)}${icons ? ` ${icons.cell} ${icons.file}|${icons.big ?? ''}|${icons.zone?.join() ?? ''}` : ''}\n`); return true; } };
}

export interface TooltipRow { text: string; label?: string; detail?: string }
export interface Tooltip { name: string; base: string; classId: string; rows: TooltipRow[] }

// sans espaces : la lecture colle parfois deux mots (« DEVIE MAXIMALE »)
const up = (s: string) => s.normalize('NFC').toUpperCase().replace(/[’`]/g, "'").replace(/\s+/g, '');
// « % » lu « 0/6 » ou « 0/Ç » par la reconnaissance de Windows (vu sur les 4 captures du joueur)
const fixOcr = (s: string) => s.replace(/(\d)0\s*\/\s*[6Ç]/g, '$1%').replace(/\s+%/g, '%');
const NUM = /[+-]?\d+(?:[.,]\d+)?/g;

/**
 * L'info-bulle lue : la base (2e ligne de nom, retrouvée dans les noms français), puis chaque ligne reconnue par son texte de mod
 * (mêmes textes que la copie Ctrl+Alt+C) et, d'après la valeur lue, les mods de la classe et le palier possibles. null si aucune base.
 */
export function readTooltip(lines: string[], data: PatchData, lang: Lang): Tooltip | null {
  const bases = new Map(Object.entries(lang.bases).map(([fr, en]) => [up(fr), en]));
  const k = lines.findIndex((l) => bases.has(up(l)));
  if (k < 0) return null;
  const base = bases.get(up(lines[k]!))!;
  const cls = data.classes.find((c) => c.bases.includes(base));
  if (!cls) return null;
  const stats = new Map<string, string[]>();
  for (const [t, ids] of [...Object.entries(lang.stats), ...Object.entries(data.leagueStats ?? {})]) if (!stats.has(up(t))) stats.set(up(t), ids);
  const pool = [...cls.pools.normal.prefixes, ...cls.pools.normal.suffixes].map((id) => data.mods.get(id)!);
  const rows: TooltipRow[] = [];
  for (const raw of lines.slice(k + 1)) {
    const text = fixOcr(raw);
    const values = [...text.matchAll(NUM)].map((m) => Number(m[0].replace(',', '.')));
    const ids = values.length ? stats.get(up(text.replace(NUM, '#'))) ?? stats.get(up(text.replace(NUM, (v) => (v.startsWith('+') ? '+#' : '#')))) : undefined;
    if (!ids) { rows.push({ text: raw }); continue; }
    // mods de la classe qui portent cette stat, et palier dont la plage contient la valeur lue (une stat par ligne : la première valeur)
    const v = Math.abs(values[0]!);
    const fits = pool.flatMap((m) => m.tiers.map((t, i) => ({ m, t, palier: m.tiers.length - i })))
      .filter(({ t }) => t.stats.some((s) => ids.includes(s)) && t.ranges.some(([a, b]) => v >= Math.min(Math.abs(a), Math.abs(b)) && v <= Math.max(Math.abs(a), Math.abs(b))));
    const detail = !fits.length ? 'mod reconnu, palier introuvable (implicite, rune, valeur mal lue ?)'
      : [...new Set(fits.map(({ m, palier }) => `${m.type === 'prefix' ? 'préfixe' : 'suffixe'} palier ${palier}`))].join(' ou ');
    rows.push({ text: raw, label: text, detail });
  }
  return { name: lines[k - 1] ?? '', base, classId: cls.id, rows };
}
