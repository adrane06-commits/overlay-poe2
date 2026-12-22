// Étiquettes de prix par-dessus le jeu : une fenêtre transparente que la souris traverse, invisible pour la capture d'écran
// (sinon la lecture suivante lirait nos propres étiquettes).
import { BrowserWindow, screen } from 'electron';
import type { PriceTag } from '../engine/pricetags.ts';

const HTML = `<!doctype html><meta charset="utf-8"><style>
html,body{margin:0;overflow:hidden;background:transparent}
div{position:absolute;transform:translate(-100%,-50%);white-space:nowrap;font:600 18px 'Segoe UI',sans-serif;color:#ece7dc;background:#14161b;border:1px solid #444a56;border-radius:4px;padding:1px 7px}
div.item{transform:translate(-50%,-100%);font-size:14px;padding:0 4px} div.right{transform:translate(0,-50%)} div.best{color:#ffd76a;border-color:#e3c27e}
</style><script>
function show(tags){document.body.replaceChildren(...tags.map(t=>{const d=document.createElement('div');d.textContent=t.text;d.className=(t.best?'best ':'')+t.side;d.style.left=t.x+'px';d.style.top=t.y+'px';return d}))}
async function pixels(urls,c){const cv=new OffscreenCanvas(c,c),g=cv.getContext('2d',{willReadFrequently:true});g.imageSmoothingQuality='high';
return Promise.all(urls.map(async u=>{if(!u)return null;const i=new Image();i.src=u;try{await i.decode()}catch{return null}
if(i.naturalWidth!==i.naturalHeight||i.naturalWidth>120)return null;g.clearRect(0,0,c,c);g.drawImage(i,0,0,c,c);const d=g.getImageData(0,0,c,c).data;let s='';for(let k=0;k<d.length;k+=8192)s+=String.fromCharCode(...d.subarray(k,k+8192));return btoa(s)}))}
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
        if (t.onItem) return { text: t.text ?? text(t), best: t.best, side: 'item', x: r.x + r.width / 2 - bounds.x, y: r.y + r.height - bounds.y };
        const right = r.x - bounds.x < 110; // pas de place à gauche du nom
        return { text: t.text ?? text(t), best: t.best, side: right ? 'right' : '', x: (right ? r.x + r.width + 8 : r.x - 8) - bounds.x, y: r.y + r.height / 2 - bounds.y };
      });
      await win.webContents.executeJavaScript(`show(${JSON.stringify(list)})`);
      if (!win.isVisible()) win.showInactive();
    },
    /** Images réduites à la taille d'une case, en RGBA (base64) ; null si illisible ou pas d'une seule case. */
    async pixels(images: string[], cell: number): Promise<(string | null)[]> { await loaded; return win.webContents.executeJavaScript(`pixels(${JSON.stringify(images)},${cell})`); },
    hide: () => { if (!win.isDestroyed() && win.isVisible()) win.hide(); },
  };
}
