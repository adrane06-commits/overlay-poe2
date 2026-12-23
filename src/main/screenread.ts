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

// Un processus PowerShell qui reste ouvert : il reçoit « x y » (pixels physiques), capture autour, lit le texte, renvoie les lignes en JSON.
const SCRIPT = String.raw`
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName System.Drawing, System.Runtime.WindowsRuntime
Add-Type 'using System.Runtime.InteropServices; public static class Dpi { [DllImport("user32.dll")] public static extern bool SetProcessDPIAware(); }'
[Dpi]::SetProcessDPIAware() | Out-Null
Add-Type -TypeDefinition @'
${MATCHER}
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
  }
  # tout l'écran : à la manette, la souris reste dans un coin, loin de l'objet choisi
  $l = $v.Left; $t = $v.Top; $bmp = $full
  # petit écran : image agrandie, sinon des mots entiers sont perdus (« parfaite », vu à 1080 de haut)
  $z = if ($v.Height -lt 1440) { 2 } else { 1 }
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
  $text = (ConvertTo-Json -Compress @($res.Lines | ForEach-Object {
    $a = 1e9; $c = 1e9; $d2 = 0; $e = 0
    foreach ($w in $_.Words) { $q = $w.BoundingRect; $a = [Math]::Min($a, $q.X); $c = [Math]::Min($c, $q.Y); $d2 = [Math]::Max($d2, $q.X + $q.Width); $e = [Math]::Max($e, $q.Y + $q.Height) }
    @{ t = $_.Text; x = [int]($l + $a / $z); y = [int]($t + $c / $z); w = [int](($d2 - $a) / $z); h = [int](($e - $c) / $z); c = [Icons]::Tint([int]($a / $z), [int]($c / $z), [int](($d2 - $a) / $z), [int](($e - $c) / $z)) }
  }))
  if (-not $text) { $text = '[]' }
  [Console]::Out.WriteLine('{"l":' + $text + ',"i":' + $icons + ',"u":' + $uniques + ',"k":' + $pins + ',"x":' + $v.Left + ',"y":' + $v.Top + '}')
}
`.replace('IAsyncOperation@1', 'IAsyncOperation`1');

/** Modèles d'images à chercher : le fichier de buildIcons et le côté d'une case. */
export interface IconFile { file: string; cell: number; big?: string }
/** Reconnus à l'image : objets d'une case [numéro, x, y, barres, côté, autres numéros à égalité…], uniques [numéro, x, y, largeur, hauteur], objets retenus (leur numéro). */
export interface Seen { icons: number[][]; uniques: [number, number, number, number, number][]; pins: number[] }

/** Lance le lecteur ; `ask(x, y)` demande une lecture de l'écran où est ce point, `onLines` reçoit les lignes lues et les images reconnues. `remember` : retient l'objet à cet endroit. */
export function startScreenReader(onLines: (lines: ScreenLine[], seen: Seen) => void, onMissing: () => void = () => {}): { ask: (x: number, y: number, icons?: IconFile) => boolean; remember: (id: number, x: number, y: number) => void; dead: () => boolean; stop: () => void } {
  const file = join(tmpdir(), 'overlay-ecran.ps1');
  writeFileSync(file, '﻿' + SCRIPT, 'utf8');
  const ps = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', file], { windowsHide: true });
  ps.stdout.setEncoding('utf8');
  let busy = false, buf = '';
  ps.stdout.on('data', (chunk: string) => {
    buf += chunk;
    for (let k; (k = buf.indexOf('\n')) >= 0; buf = buf.slice(k + 1)) {
      busy = false;
      try { const v = JSON.parse(buf.slice(0, k)); if (v === 'langue') { ps.kill(); onMissing(); return; } const move = ([n, x, y, ...size]: number[]) => [n!, x! + v.x, y! + v.y, ...size]; onLines(v.l, { icons: v.i.map(move), uniques: v.u.map(move), pins: v.k }); } catch { /* ligne d'erreur : ignorée */ }
    }
  });
  ps.stderr.on('data', (e) => console.error(String(e)));
  ps.on('error', (e) => console.error(e.message));
  ps.stdin.on('error', (e) => console.error(e.message)); // lecteur arrêté pendant l'envoi : sans ça, tout l'overlay s'arrête
  return { stop: () => ps.kill(), dead: () => ps.exitCode !== null || ps.signalCode !== null, remember: (id, x, y) => { if (ps.exitCode === null && !ps.killed) ps.stdin.write(`m ${Math.round(x)} ${Math.round(y)} ${id}\n`); }, ask: (x, y, icons) => { if (busy || ps.exitCode !== null || ps.killed) return false; busy = true; ps.stdin.write(`${Math.round(x)} ${Math.round(y)}${icons ? ` ${icons.cell} ${icons.file}|${icons.big ?? ''}` : ''}\n`); return true; } };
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
