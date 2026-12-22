// Étiquettes de prix par-dessus le jeu : une fenêtre transparente que la souris traverse, invisible pour la capture d'écran
// (sinon la lecture suivante lirait nos propres étiquettes).
import { BrowserWindow, screen } from 'electron';
import type { PriceTag } from '../engine/pricetags.ts';

const HTML = `<!doctype html><meta charset="utf-8"><style>
html,body{margin:0;overflow:hidden;background:transparent}
div{position:absolute;transform:translate(-100%,-50%);white-space:nowrap;font:600 18px 'Segoe UI',sans-serif;color:#ece7dc;background:#14161b;border:1px solid #444a56;border-radius:4px;padding:1px 7px}
div.right{transform:translate(0,-50%)} div.best{color:#ffd76a;border-color:#e3c27e}
</style><script>
function show(tags){document.body.replaceChildren(...tags.map(t=>{const d=document.createElement('div');d.textContent=t.text;d.className=(t.best?'best ':'')+(t.right?'right':'');d.style.left=t.x+'px';d.style.top=t.y+'px';return d}))}
</script><body></body>`;

export function tagWindow(text: (tag: PriceTag) => string) {
  const win = new BrowserWindow({ show: false, frame: false, transparent: true, resizable: false, focusable: false, skipTaskbar: true, hasShadow: false, webPreferences: { sandbox: true } });
  win.setIgnoreMouseEvents(true);
  win.setAlwaysOnTop(true, 'screen-saver');
  win.setContentProtection(true);
  const loaded = win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(HTML)}`);
  return {
    async show(tags: PriceTag[]) {
      if (win.isDestroyed()) return;
      if (!tags.length) return win.hide();
      await loaded;
      const { bounds } = screen.getDisplayMatching(screen.screenToDipRect(null, { x: tags[0]!.line.x, y: tags[0]!.line.y, width: tags[0]!.line.w, height: tags[0]!.line.h }));
      win.setBounds(bounds);
      const list = tags.map((t) => {
        const r = screen.screenToDipRect(null, { x: t.line.x, y: t.line.y, width: t.line.w, height: t.line.h });
        const right = r.x - bounds.x < 110; // pas de place à gauche du nom
        return { text: text(t), best: t.best, right, x: (right ? r.x + r.width + 8 : r.x - 8) - bounds.x, y: r.y + r.height / 2 - bounds.y };
      });
      await win.webContents.executeJavaScript(`show(${JSON.stringify(list)})`);
      if (!win.isVisible()) win.showInactive();
    },
    hide: () => { if (!win.isDestroyed() && win.isVisible()) win.hide(); },
  };
}
