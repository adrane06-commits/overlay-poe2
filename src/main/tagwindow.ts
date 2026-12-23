// Étiquettes de prix par-dessus le jeu : une fenêtre transparente que la souris traverse, invisible pour la capture d'écran
// (sinon la lecture suivante lirait nos propres étiquettes).
import { BrowserWindow, screen } from 'electron';
import type { PriceTag } from '../engine/pricetags.ts';
import type { Pixels } from './icons.ts';

const HTML = `<!doctype html><meta charset="utf-8"><style>
html,body{margin:0;overflow:hidden;background:transparent}
div{position:absolute;transform:translate(-100%,-50%);white-space:nowrap;font:600 18px 'Segoe UI',sans-serif;color:#ece7dc;background:#14161b;border:1px solid #444a56;border-radius:4px;padding:1px 7px}
div.item{transform:translate(-50%,-100%);font-size:16px;line-height:18px;padding:0 3px} div.right{transform:translate(0,-50%)} div.best{color:#ffd76a;border-color:#e3c27e}
</style><script>
function show(tags){document.body.replaceChildren(...tags.map(t=>{const d=document.createElement('div');d.textContent=t.text;d.className=(t.best?'best ':'')+t.side;d.style.left=t.x+'px';d.style.top=t.y+'px';return d}))}
async function pixels(list){
return Promise.all(list.map(async({url,w,h,cell})=>{if(!url)return null;const g=new OffscreenCanvas(w,h).getContext('2d',{willReadFrequently:true});g.imageSmoothingQuality='high';const i=new Image();i.src=url;try{await i.decode()}catch{return null}
if(cell&&(i.naturalWidth!==i.naturalHeight||i.naturalWidth>120))return null;g.drawImage(i,0,0,w,h);const d=g.getImageData(0,0,w,h).data;let s='';for(let k=0;k<d.length;k+=8192)s+=String.fromCharCode(...d.subarray(k,k+8192));return btoa(s)}))}
</script><body></body>`;

export function tagWindow(text: (tag: PriceTag) => string) {
  // backgroundThrottling : sans lui, la page réaffichée se croit encore cachée et reste figée sur les anciens prix (vu le 22/12/2026)
  const win = new BrowserWindow({ show: false, frame: false, transparent: true, resizable: false, focusable: false, skipTaskbar: true, hasShadow: false, webPreferences: { sandbox: true, backgroundThrottling: false } });
  win.setIgnoreMouseEvents(true);
  win.setAlwaysOnTop(true, 'screen-saver');
  win.setContentProtection(true);
  let last = ''; // rien à redessiner si rien n'a changé
  let turn = 0; // un affichage encore en cours ne doit pas rouvrir la fenêtre cachée entre-temps
  const loaded = win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(HTML)}`);
  return {
    async show(tags: PriceTag[]) {
      if (win.isDestroyed()) return;
      const mine = ++turn;
      if (!tags.length) return win.hide();
      await loaded;
      if (mine !== turn) return;
      const { bounds } = screen.getDisplayMatching(screen.screenToDipRect(null, { x: tags[0]!.line.x, y: tags[0]!.line.y, width: tags[0]!.line.w, height: tags[0]!.line.h }));
      const list = tags.map((t) => {
        const r = screen.screenToDipRect(null, { x: t.line.x, y: t.line.y, width: t.line.w, height: t.line.h });
        if (t.onItem) return { text: t.text ?? text(t), best: t.best, side: 'item', x: r.x + r.width / 2 - bounds.x, y: r.y + r.height - bounds.y };
        const right = r.x - bounds.x < 110; // pas de place à gauche du nom
        return { text: t.text ?? text(t), best: t.best, side: right ? 'right' : '', x: (right ? r.x + r.width + 8 : r.x - 8) - bounds.x, y: r.y + r.height / 2 - bounds.y };
      });
      const state = JSON.stringify([bounds, list]);
      if (state !== last) {
        last = state;
        win.setBounds(bounds);
        await win.webContents.executeJavaScript(`show(${JSON.stringify(list)})`).catch((e) => { last = ''; throw e; });
      }
      if (mine === turn && !win.isVisible()) { win.showInactive(); win.moveTop(); } // revenu au premier plan, le jeu peut être passé devant
    },
    /** Images à la taille demandée, en RGBA (base64) ; null si illisible, ou si cell et pas l'image d'une seule case. */
    pixels: (async (images) => { await loaded; return win.webContents.executeJavaScript(`pixels(${JSON.stringify(images)})`); }) as Pixels,
    hide: () => { turn++; if (!win.isDestroyed() && win.isVisible()) win.hide(); },
  };
}
