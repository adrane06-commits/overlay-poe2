// Lecture de l'écran autour de la souris, par la reconnaissance de texte de Windows (français). Passif : une capture d'écran, gardée en
// mémoire et jamais enregistrée ni envoyée. Sert au prix au survol (src/engine/pricetags.ts : des noms entiers, décision du 22/12/2026).
// readTooltip, plus bas, est l'ESSAI du 14/12/2026 sur les mods : copie de développement lancée avec OVERLAY_ECRAN=1 seulement,
// jamais dans l'overlay installé (CLAUDE.md : refusé, niveau d'objet absent, valeurs parfois mal lues).
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ScreenLine } from '../engine/pricetags.ts';
import type { Lang } from '../engine/parseItem.ts';
import type { PatchData } from '../engine/types.ts';

// Un processus PowerShell qui reste ouvert : il reçoit « x y » (pixels physiques), capture autour, lit le texte, renvoie les lignes en JSON.
const SCRIPT = String.raw`
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName System.Drawing, System.Runtime.WindowsRuntime
Add-Type 'using System.Runtime.InteropServices; public static class Dpi { [DllImport("user32.dll")] public static extern bool SetProcessDPIAware(); }'
[Dpi]::SetProcessDPIAware() | Out-Null
$null = [Windows.Storage.Streams.IRandomAccessStream, Windows.Storage.Streams, ContentType = WindowsRuntime]
$null = [Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType = WindowsRuntime]
$null = [Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics, ContentType = WindowsRuntime]
$null = [Windows.Globalization.Language, Windows.Globalization, ContentType = WindowsRuntime]
$asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation@1' })[0]
function Await($op, [Type]$t) { $task = $asTask.MakeGenericMethod($t).Invoke($null, @($op)); $task.Wait(); $task.Result }
$engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage([Windows.Globalization.Language]::new('fr-FR'))
Add-Type -AssemblyName System.Windows.Forms
$v = [System.Windows.Forms.SystemInformation]::VirtualScreen
if ($null -eq $engine) { [Console]::Out.WriteLine('"langue"') }
while ($null -ne ($line = [Console]::In.ReadLine())) {
  $x, $y = $line.Split(' ') | ForEach-Object { [int]$_ }
  $l = [Math]::Max($v.Left, $x - 1000); $t = [Math]::Max($v.Top, $y - 1200)
  $r = [Math]::Min($v.Right, $x + 1000); $b = [Math]::Min($v.Bottom, $y + 400)
  $bmp = New-Object System.Drawing.Bitmap ($r - $l), ($b - $t)
  $g = [System.Drawing.Graphics]::FromImage($bmp); $g.CopyFromScreen($l, $t, 0, 0, $bmp.Size); $g.Dispose()
  $ms = New-Object System.IO.MemoryStream
  $bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Bmp); $bmp.Dispose(); $ms.Position = 0
  $s = [System.IO.WindowsRuntimeStreamExtensions]::AsRandomAccessStream($ms)
  $d = Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($s)) ([Windows.Graphics.Imaging.BitmapDecoder])
  $sb = Await ($d.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
  $res = Await ($engine.RecognizeAsync($sb)) ([Windows.Media.Ocr.OcrResult])
  $s.Dispose(); $ms.Dispose(); $sb.Dispose()
  [Console]::Out.WriteLine((ConvertTo-Json -Compress @($res.Lines | ForEach-Object {
    $a = 1e9; $c = 1e9; $d2 = 0; $e = 0
    foreach ($w in $_.Words) { $q = $w.BoundingRect; $a = [Math]::Min($a, $q.X); $c = [Math]::Min($c, $q.Y); $d2 = [Math]::Max($d2, $q.X + $q.Width); $e = [Math]::Max($e, $q.Y + $q.Height) }
    @{ t = $_.Text; x = [int]($l + $a); y = [int]($t + $c); w = [int]($d2 - $a); h = [int]($e - $c) }
  })))
}
`.replace('IAsyncOperation@1', 'IAsyncOperation`1');

/** Lance le lecteur ; `ask(x, y)` demande une lecture autour de ce point, `onLines` reçoit les lignes lues. */
export function startScreenReader(onLines: (lines: ScreenLine[]) => void, onMissing: () => void = () => {}): { ask: (x: number, y: number) => boolean; stop: () => void } {
  const file = join(tmpdir(), 'overlay-ecran.ps1');
  writeFileSync(file, '﻿' + SCRIPT, 'utf8');
  const ps = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', file], { windowsHide: true });
  ps.stdout.setEncoding('utf8');
  let busy = false, buf = '';
  ps.stdout.on('data', (chunk: string) => {
    buf += chunk;
    for (let k; (k = buf.indexOf('\n')) >= 0; buf = buf.slice(k + 1)) {
      busy = false;
      try { const v = JSON.parse(buf.slice(0, k)); if (v === 'langue') { ps.kill(); onMissing(); return; } onLines(Array.isArray(v) ? v : v ? [v] : []); } catch { /* ligne d'erreur : ignorée */ }
    }
  });
  ps.stderr.on('data', (e) => console.error(String(e)));
  ps.on('error', (e) => console.error(e.message));
  return { stop: () => ps.kill(), ask: (x, y) => { if (busy || ps.exitCode !== null || ps.killed) return false; busy = true; ps.stdin.write(`${Math.round(x)} ${Math.round(y)}\n`); return true; } };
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
