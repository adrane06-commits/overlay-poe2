// Étiquettes de prix par-dessus le jeu : une fenêtre transparente que la souris traverse, invisible pour la capture d'écran
// (sinon la lecture suivante lirait nos propres étiquettes).
import { BrowserWindow, screen } from 'electron';
import type { PriceTag } from '../engine/pricetags.ts';
import type { Pixels } from './icons.ts';

export const HTML = `<!doctype html><meta charset="utf-8"><style>
html,body{margin:0;height:100%;overflow:hidden;background:transparent}
div{position:absolute;box-sizing:border-box;white-space:nowrap;font:600 17px/1.3 'Segoe UI',sans-serif;color:#f3efe6;animation:in .12s ease-out}
@keyframes in{from{opacity:0}}
i{font-style:normal;font-weight:500;opacity:.72;font-size:.86em} small{font-weight:500;font-size:13px;color:#a9adb8;margin-left:8px}
div.item{text-align:center;font-weight:700;padding:7px 2px 1px;background:linear-gradient(transparent,rgba(9,10,14,.94) 45%);text-shadow:0 0 3px #000,0 1px 2px #000}
div.item.best{color:#ffd76a;box-shadow:inset 0 -2px #ffd76a}
div.tip,div.side{background:rgba(15,17,22,.96);border:1px solid #6d5f3f;border-radius:6px;padding:2px 11px;box-shadow:0 2px 8px rgba(0,0,0,.55)}
div.tip{font-size:19px} div.side{padding:1px 8px;border-color:#444a56} div.side.best{color:#ffd76a;border-color:#e3c27e}
</style><script>
const live=new Map();
function show(tags){
const seen={},keep=new Set(),W=innerWidth,H=innerHeight,tips=[];
for(const t of tags){
const n=seen[t.name]=(seen[t.name]||0)+1,k=t.name+'#'+n+t.side;keep.add(k);
let d=live.get(k);if(!d){d=document.createElement('div');live.set(k,d);document.body.append(d)}
const v=t.text+'|'+(t.note||'')+'|'+t.w;
if(d.v!==v){d.v=v;const s=document.createElement('span');
for(const p of t.text.split(/( ?(?:ex|div|\\?)(?= |$))/)){if(!p)continue;if(/^ ?(ex|div|\\?)$/.test(p)){const u=document.createElement('i');u.textContent=p;s.append(u)}else s.append(p)}
if(t.note){const m=document.createElement('small');m.textContent=t.note;s.append(m)}
d.replaceChildren(s);d.className=t.side;
if(t.side==='item'){d.style.width=t.w+'px';d.style.fontSize='15px';const r=s.getBoundingClientRect().width,room=t.w-4;if(r>room)d.style.fontSize=Math.max(9,15*room/r)+'px'}}
d.classList.toggle('best',!!t.best);d.style.visibility='';
const w=d.offsetWidth,h=d.offsetHeight;let x,y;
if(t.side==='item'){x=t.x;y=t.y+t.h-h}
else if(t.side==='tip'&&t.y-h-14>=0){x=t.x+t.w/2-w/2;y=t.y-h-14}
else{x=t.x-w-12;if(x<4)x=t.x+t.w+12;y=t.y+t.h/2-h/2}
if(t.side!=='item'){x=Math.max(4,Math.min(x,W-w-4));y=Math.max(4,Math.min(y,H-h-4))}
x=Math.round(x);y=Math.round(y);
if(d.px===undefined||Math.abs(x-d.px)>2||Math.abs(y-d.py)>2){d.px=x;d.py=y;d.style.left=x+'px';d.style.top=y+'px'}
if(t.side==='tip')tips.push([d.px,d.py,w,h])}
for(const [k,d] of live)if(!keep.has(k)){d.remove();live.delete(k)}
for(const d of live.values())if(d.classList.contains('item')&&tips.some(([x,y,w,h])=>d.px<x+w&&d.px+d.offsetWidth>x&&d.py<y+h&&d.py+d.offsetHeight>y))d.style.visibility='hidden'}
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
        // sur l'image ; au-dessus d'une info-bulle (son nom est en capitales) ; à côté d'un nom dans une liste
        const side = t.onItem ? 'item' : t.line.t === t.line.t.toUpperCase() ? 'tip' : 'side', full = t.text ?? text(t);
        return { name: t.name, text: t.onItem ? full.replace(' à ', '–') : full, note: t.note, best: t.best, side, x: r.x - bounds.x, y: r.y - bounds.y, w: r.width, h: r.height };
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
