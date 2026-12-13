// Pilote la fenêtre de l'overlay via le protocole de débogage Chromium (port 9222).
// node cdp.mjs shot <fichier.png>   |   node cdp.mjs eval "<expression JS>"
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const [, , mode, arg] = process.argv;
const page = (await (await fetch('http://127.0.0.1:9222/json')).json()).find((t) => t.type === 'page' && t.title === 'Overlay PoE2');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let n = 0;
const call = (method, params = {}) =>
  new Promise((resolve) => {
    const id = ++n;
    ws.addEventListener('message', function h(ev) {
      const m = JSON.parse(ev.data);
      if (m.id === id) { ws.removeEventListener('message', h); resolve(m.result ?? m); }
    });
    ws.send(JSON.stringify({ id, method, params }));
  });
if (mode === 'shot') {
  const r = await call('Page.captureScreenshot', { format: 'png' });
  writeFileSync(arg, Buffer.from(r.data, 'base64'));
  console.log('capture ok');
} else {
  const r = await call('Runtime.evaluate', { expression: existsSync(arg) ? readFileSync(arg, 'utf8') : arg, returnByValue: true, awaitPromise: true });
  console.log(JSON.stringify(r.result?.value ?? r, null, 1));
}
ws.close();
