// Titre de la fenêtre au premier plan (Windows). Electron ne le donne pas : un PowerShell, lancé une fois,
// répond à chaque demande (une ligne envoyée = un titre renvoyé), sans module natif de plus.
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';

const SCRIPT = `
Add-Type @"
using System; using System.Runtime.InteropServices; using System.Text;
public static class Fg {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
}
"@
[Console]::OutputEncoding = [Text.Encoding]::UTF8
while ($null -ne [Console]::In.ReadLine()) {
  $s = New-Object Text.StringBuilder 512
  [void][Fg]::GetWindowText([Fg]::GetForegroundWindow(), $s, 512)
  [Console]::Out.WriteLine($s.ToString())
}
`;

const ps = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(SCRIPT, 'utf16le').toString('base64')], { windowsHide: true });
const waiting: ((title: string) => void)[] = [];
createInterface({ input: ps.stdout }).on('line', (line) => waiting.shift()?.(line));
ps.on('exit', () => waiting.splice(0).forEach((resolve) => resolve(''))); // PowerShell arrêté : plus de réponse

export function foregroundTitle(): Promise<string> {
  if (ps.exitCode !== null) return Promise.resolve('');
  return new Promise((resolve) => {
    waiting.push(resolve);
    ps.stdin.write('\n');
  });
}

export const stopForeground = () => ps.kill();
