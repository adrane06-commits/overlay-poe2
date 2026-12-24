// Titre de la fenêtre au premier plan (Windows). Electron ne le donne pas : un PowerShell, lancé une fois,
// répond à chaque demande (une ligne envoyée = un titre renvoyé), sans module natif de plus.
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';

const SCRIPT = `
Add-Type @"
using System; using System.Runtime.InteropServices; using System.Text;
public static class Fg {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr FindWindow(string c, string title);
  [StructLayout(LayoutKind.Sequential)] public struct Rect { public int L, T, R, B; }
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out Rect r);
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
}
"@
[Console]::OutputEncoding = [Text.Encoding]::UTF8
[void][Fg]::SetProcessDPIAware(); $r = New-Object Fg+Rect
while ($null -ne ($q = [Console]::In.ReadLine())) {
  if ($q) { [Console]::Out.WriteLine([Fg]::FindWindow([NullString]::Value, $q) -ne [IntPtr]::Zero); continue } # un titre : cette fenêtre existe-t-elle ?
  $s = New-Object Text.StringBuilder 512
  $h = [Fg]::GetForegroundWindow(); [void][Fg]::GetWindowText($h, $s, 512); [void][Fg]::GetWindowRect($h, [ref]$r)
  $t = "$s" -replace '[\\r\\n]+', ' ' # titre sur deux lignes : il compterait pour deux réponses, et toutes les suivantes seraient décalées
  [Console]::Out.WriteLine("$([int](($r.L + $r.R) / 2)) $([int](($r.T + $r.B) / 2)) $t")
}
`;

const waiting: ((answer: string) => void)[] = [];
let stopped = false;
function start() {
  const p = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(SCRIPT, 'utf16le').toString('base64')], { windowsHide: true });
  p.on('error', (e) => console.error(e.message));
  p.stdin.on('error', (e) => console.error(e.message));
  createInterface({ input: p.stdout }).on('line', (line) => waiting.shift()?.(line));
  p.on('exit', () => { // PowerShell arrêté : plus de réponse, relancé (sinon la touche et les prix ne marchent plus jusqu'au prochain lancement)
    waiting.splice(0).forEach((resolve) => resolve(''));
    setTimeout(() => { if (!stopped) ps = start(); }, 5000).unref();
  });
  return p;
}
let ps = start();

/** Titre et milieu (pixels physiques) de la fenêtre au premier plan. */
export async function foregroundWindow(): Promise<{ title: string; x: number; y: number }> {
  if (!ps.pid || ps.exitCode !== null || ps.signalCode !== null) return { title: '', x: 0, y: 0 };
  const [, x, y, title] = (await new Promise<string>((resolve) => {
    waiting.push(resolve);
    ps.stdin.write('\n');
  })).match(/^(-?\d+) (-?\d+) (.*)$/) ?? [];
  return { title: title ?? '', x: Number(x) || 0, y: Number(y) || 0 };
}
/** Une fenêtre de ce titre est ouverte, même réduite ; oui dans le doute (PowerShell arrêté). */
export async function windowOpen(title: string): Promise<boolean> {
  if (!ps.pid || ps.exitCode !== null || ps.signalCode !== null) return true;
  return await new Promise<string>((resolve) => { waiting.push(resolve); ps.stdin.write(`${title}\n`); }) !== 'False';
}
export const foregroundTitle = async () => (await foregroundWindow()).title;

export const stopForeground = () => { stopped = true; ps.kill(); };
